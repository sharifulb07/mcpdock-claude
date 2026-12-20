/**
 * Reads the MCP servers configured on this machine. Read-only: nothing is
 * started, changed or sent anywhere, and secret values never leave this file
 * except as input to the local scanner, which reports names and types only.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CATALOG } from "./engine/mcp/catalog.mjs";
import { scanServer } from "./engine/analysis/scanner.mjs";
import { shadowLocations } from "./engine/services/shadow.mjs";
import { stripJsonc } from "./engine/util/jsonc.mjs";
import { cleanText, safeArgs, safeUrl } from "./redact.mjs";

const MAX_FILE_BYTES = 32 * 1024 * 1024;

function vscodeUserDir() {
  const home = os.homedir();
  if (process.platform === "win32") return path.join(process.env.APPDATA ?? path.join(home, "AppData", "Roaming"), "Code", "User");
  if (process.platform === "darwin") return path.join(home, "Library", "Application Support", "Code", "User");
  return path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "Code", "User");
}

const isClaudeCode = (loc) => /Claude Code/.test(loc.source);

/** scope "claude-code": Claude Code's own files. "other-apps": Claude Desktop, Cursor, VS Code and so on. */
function locations(projectDir, scope) {
  const user = vscodeUserDir();
  const all = shadowLocations(projectDir, user, path.join(user, "globalStorage"));
  if (scope === "other-apps") return all.filter((l) => !isClaudeCode(l));
  const list = all.filter(isClaudeCode);
  if (projectDir) {
    const forms = new Set([projectDir, projectDir.replace(/\\/g, "/")]);
    list.push({
      source: "Claude Code (this project, private)",
      file: path.join(os.homedir(), ".claude.json"),
      keys: [...forms].map((dir) => ["projects", dir, "mcpServers"]),
    });
  }
  return list;
}

function readJson(file) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return undefined;
    const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    try {
      return JSON.parse(text);
    } catch {
      return JSON.parse(stripJsonc(text));
    }
  } catch {
    return undefined;
  }
}

const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const strings = (v) => (isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x)])) : {});

/** @returns raw entries. For local use only: pass them through describeServer() before returning them. */
export function readServers(projectDir, scope) {
  const found = [];
  for (const loc of locations(projectDir, scope)) {
    const doc = readJson(loc.file);
    for (const keys of doc ? loc.keys : []) {
      const map = keys.reduce((o, k) => (isObject(o) && Object.hasOwn(o, k) ? o[k] : undefined), doc);
      for (const [name, def] of Object.entries(isObject(map) ? map : {})) {
        if (!isObject(def)) continue;
        const url = def.url ?? def.serverUrl;
        found.push({
          source: loc.source,
          name,
          command: typeof def.command === "string" ? def.command : "",
          args: Array.isArray(def.args) ? def.args.map(String) : [],
          env: strings(def.env),
          headers: strings(def.headers),
          url: typeof url === "string" ? url : undefined,
        });
      }
    }
  }
  return found;
}

const packageName = (arg) => arg.replace(/(?<=.)@[^/@]+$/, "");
const launcher = (command) => (command.replace(/\\/g, "/").split("/").pop() ?? "").toLowerCase().replace(/\.(exe|cmd)$/, "");

/** The catalog entry this server was started from: same launcher and same package. */
export function catalogMatch(server) {
  const names = new Set(server.args.filter((a) => !a.startsWith("-")).map(packageName));
  return CATALOG.find((entry) => {
    if (entry.command !== launcher(server.command)) return false;
    const pkg = entry.args.find((a) => !a.startsWith("-") && a !== "run");
    // Shared launchers (mcp-remote) say nothing about which server this is.
    return !!pkg && !pkg.includes("${") && !/^mcp-remote\b/.test(pkg) && names.has(packageName(pkg));
  });
}

/** What may be shown: names, the launch command with secrets masked, and the names of variables. */
export function describeServer(server) {
  return {
    name: cleanText(server.name, 100),
    configuredIn: server.source,
    ...(server.url ? { url: safeUrl(server.url) } : { command: cleanText(server.command, 200), args: safeArgs(server.args) }),
    variables: [...Object.keys(server.env), ...Object.keys(server.headers)].map((k) => cleanText(k, 80)),
    catalogEntry: catalogMatch(server)?.id ?? null,
  };
}

/** The folders a catalog file server was told to stay in: its arguments after the package name. */
function ownFolders(server, entry) {
  if (entry?.kind !== "filesystem") return undefined;
  const pkg = server.args.findIndex((a) => !a.startsWith("-"));
  return server.args.slice(pkg + 1).filter((a) => !a.startsWith("-"));
}

const isReference = (v) => /^(Bearer\s+)?\$\{[^}]+\}$/i.test(v.trim());

export function scan(server, { sqlReadOnly } = {}) {
  const entry = catalogMatch(server);
  const env = {};
  const secretKeys = [];
  for (const [k, v] of Object.entries(server.env)) isReference(v) ? secretKeys.push(k) : (env[k] = v);
  for (const [k, v] of Object.entries(server.headers)) {
    if (isReference(v)) secretKeys.push(k);
    else env[/^authorization$/i.test(k) ? "Authorization header TOKEN" : k] = v.replace(/^Bearer\s+/i, "");
  }
  const result = scanServer({
    label: server.name,
    // A remote server runs nothing here; "node" keeps the launcher checks quiet and the URL checks on.
    command: server.url ? "node" : server.command,
    // ${NAME} is Claude Code's form of the extension's ${env:NAME}.
    args: server.url ? [server.url] : server.args.map((a) => a.replace(/\$\{(?!env:)/g, "${env:")),
    env,
    secretKeys,
    kind: entry?.kind ?? "general",
    curated: !!entry,
    jailRoots: ownFolders(server, entry),
    sqlReadOnly,
  });
  // Findings can quote an argument, so hide the ones that describeServer() hides.
  const masked = safeArgs(server.args);
  const hidden = server.args.filter((raw, i) => raw && masked[i] !== raw);
  const tidy = (text, max) => cleanText(hidden.reduce((t, raw) => t.replaceAll(raw, "[hidden]"), text), max);
  return {
    score: result.score,
    grade: result.grade,
    findings: result.findings.map((f) => ({ severity: f.severity, title: tidy(f.title, 160), detail: tidy(f.detail, 400) })),
  };
}

/** A catalog entry as Claude Code configuration. Secrets stay as ${NAME} references, never values. */
export function claudeConfig(entry) {
  const argFields = new Map(entry.fields.filter((f) => f.target === "arg").map((f) => [f.key, f]));
  const env = {};
  for (const f of entry.fields) if (f.target !== "arg" && (f.required || f.secret)) env[f.key] = f.default && !f.secret ? f.default : `\${${f.key}}`;
  const fill = (arg) =>
    arg
      .replace(/\$\{env:([^}]+)\}/g, (_, name) => `\${${name}}`)
      .replace(/\$\{([A-Za-z]\w*)\}/g, (whole, key) => {
        const field = argFields.get(key);
        return field ? (field.default ?? `<${field.label}>`).replace("${workspaceFolder}", ".") : whole;
      });
  return { [entry.id]: { command: entry.command, args: entry.args.map(fill), ...(Object.keys(env).length ? { env } : {}) } };
}
