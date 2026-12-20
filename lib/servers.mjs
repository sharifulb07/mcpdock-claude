/**
 * Reads the MCP servers configured on this machine. Read-only: nothing is
 * started, changed or sent anywhere, and secret values never leave this file
 * except as input to the local scanner, which reports names and types only.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { shadowLocations } from "./engine/services/shadow.mjs";
import { stripJsonc } from "./engine/util/jsonc.mjs";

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

/** @returns raw entries. For local use only: pass them through describeServer() in scan.mjs before returning them. */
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
