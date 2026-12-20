// Generated from the MCP Dock VS Code extension (src/analysis/scanner.ts). Do not edit by hand.
/**
 * MCP Security Scanner: static checks on a server's launch configuration
 * (before installation) plus its discovered tools (after). Produces findings
 * and a 0–100 score. Pure functions (no vscode).
 */
import { classifyTool } from "../shared/risk.mjs";

import { SECRET_RULES } from "../proxy/responseScan.mjs";

const PENALTY = { info: 0, low: 3, medium: 8, high: 15, critical: 30 };

const SHELLS = /^(bash|sh|zsh|dash|fish|cmd(\.exe)?|powershell(\.exe)?|pwsh(\.exe)?|wscript|cscript|mshta|rundll32|regsvr32)$/i;
const NETWORK_FETCHERS = /^(curl|wget|iwr|invoke-webrequest|irm|invoke-restmethod|bitsadmin|certutil)$/i;
const KNOWN_LAUNCHERS = /^(npx|node|uvx|uv|python3?|py|docker|podman|deno|bun|bunx|pnpm|yarn|java|go|dotnet)(\.exe|\.cmd)?$/i;

function base(cmd) {
  return cmd.replace(/\\/g, "/").split("/").pop() ?? cmd;
}

function looksLikeSecret(value) {
  if (/\$\{env:/.test(value)) return undefined;
  for (const rule of SECRET_RULES) {
    rule.re.lastIndex = 0;
    if (rule.re.test(value)) return rule.name;
  }
  if (/[A-Za-z0-9_\-]{32,}/.test(value) && /\d/.test(value) && /[a-z]/i.test(value) && !/[\\/]/.test(value)) return "high-entropy token";
  return undefined;
}

const BROAD_ROOT = (p) => {
  const v = p.replace(/\\/g, "/").replace(/\/+$/, "");
  return (
    v === "" ||
    v === "/" ||
    /^[a-z]:$/i.test(v) ||
    v === "~" ||
    /^\/(home|users)(\/[^/]+)?$/i.test(v) ||
    /^[a-z]:\/users(\/[^/]+)?$/i.test(v) ||
    v === "${userHome}" ||
    v === "$HOME"
  );
};

export function scanServer(t) {
  const f = [];
  const add = (id, severity, title, detail) => f.push({ id, severity, title, detail });
  const cmd = base(t.command);
  const joined = [t.command, ...t.args].join(" ");

  // --- suspicious configuration / shell execution ---------------------------
  if (SHELLS.test(cmd))
    add(
      "shell-launcher",
      "high",
      "Launched through a shell",
      `"${cmd}" runs arbitrary script text; prefer launching the server binary directly.`,
    );
  if (NETWORK_FETCHERS.test(cmd))
    add("fetch-launcher", "critical", "Downloads and runs remote code", `"${cmd}" fetches code at launch time.`);
  if (/\|\s*(ba|z)?sh\b|\|\s*(iex|invoke-expression)\b/i.test(joined))
    add("pipe-to-shell", "critical", "Pipes into a shell", "Launch command pipes output into a shell/interpreter.");
  if (/(&&|;|\|\||`|\$\()/.test(t.args.join(" ")) && SHELLS.test(cmd))
    add("chained", "medium", "Chained shell commands", "Arguments contain command chaining or substitution.");
  if (/\s-(e|enc|encodedcommand)\s+[A-Za-z0-9+/=]{16,}/i.test(joined))
    add("encoded", "critical", "Encoded PowerShell", "Obfuscated (base64) command in launch arguments.");
  if (/\b(eval|exec)\b\s*\(|python3?\s+-c\b|node\s+-e\b/i.test(joined))
    add("inline-code", "high", "Inline code execution", "Launch arguments execute inline code.");
  if (!KNOWN_LAUNCHERS.test(cmd) && !SHELLS.test(cmd) && !NETWORK_FETCHERS.test(cmd))
    add("unknown-launcher", "low", "Uncommon launcher", `"${cmd}" is not a standard package runner; verify where the binary comes from.`);
  if (/\bhttp:\/\/(?!localhost|127\.0\.0\.1)/i.test(joined))
    add("plain-http", "medium", "Unencrypted remote endpoint", "A remote URL uses http:// instead of https://.");
  if (/\bgit\+https?:\/\//i.test(joined))
    add("git-source", "low", "Runs code straight from a Git repository", "Unreviewed commits run on every launch; pin a tag or commit.");
  if (cmd.startsWith("docker") || cmd === "podman") {
    if (/--privileged\b/.test(joined))
      add("docker-privileged", "critical", "Privileged container", "--privileged gives the container full host access.");
    if (/-v\s+\/:|--volume[= ]\/:|-v\s+\/var\/run\/docker\.sock|docker\.sock/.test(joined))
      add("docker-host-mount", "high", "Mounts the host root or Docker socket", "The container can control the host.");
    if (/--network[= ]host\b/.test(joined)) add("docker-host-net", "medium", "Host networking", "Container shares the host network stack.");
  }
  // unpinned packages
  const pkgArg = t.args.find(
    (a) =>
      /^(@[\w.-]+\/)?[\w.-]+(@[\w.^~<>=*-]+)?$/.test(a) &&
      !a.startsWith("-") &&
      (cmd.startsWith("npx") || cmd.startsWith("uvx") || cmd.startsWith("bunx")),
  );
  if (pkgArg && !/@\d/.test(pkgArg.replace(/^@/, "")))
    add(
      "unpinned",
      "info",
      "Unpinned package version",
      `${pkgArg} resolves to whatever is published at launch; pin a version for reproducibility.`,
    );
  if (!t.curated)
    add("not-curated", "low", "Not from the curated catalog", "Launch command was entered manually; review it before enabling.");

  // --- hardcoded secrets ---------------------------------------------------
  t.args.forEach((a, i) => {
    const s = looksLikeSecret(a);
    if (s)
      add(
        `secret-arg-${i}`,
        "high",
        "Secret hardcoded in arguments",
        `Argument ${i + 1} looks like a ${s}. Move it to an environment variable and reference it as \${NAME}.`,
      );
  });
  for (const [k, v] of Object.entries(t.env)) {
    const s = looksLikeSecret(v);
    if (s || (/(KEY|TOKEN|SECRET|PASS|PASSWORD)$/i.test(k) && v.length >= 8))
      add(
        `secret-env-${k}`,
        "high",
        "Secret stored as plain env var",
        `${k} holds a ${s ?? "secret-looking value"} in plain settings; reference an environment variable (\${NAME}) instead.`,
      );
  }

  // --- filesystem permissions ----------------------------------------------
  const pathArgs = t.args.filter((a) => /^([a-z]:[\\/]|\/|~|\$\{(workspaceFolder|userHome)\})/i.test(a));
  const broad = pathArgs.filter(BROAD_ROOT);
  if (broad.length)
    add(
      "fs-broad",
      "high",
      "Excessive filesystem access",
      `Server is given ${broad.join(", ")} — that exposes your whole disk or home folder.`,
    );
  if (t.kind === "filesystem" && !(t.jailRoots?.length || t.defaultJail))
    add(
      "fs-nojail",
      "medium",
      "No directory jail",
      "No directory limit is set for this filesystem server. Limit it in its own arguments, or set allowed directories in this plugin's guard.",
    );
  if (t.kind === "database" && t.sqlReadOnly === false)
    add("db-write", "medium", "Database writes allowed", "Read-only SQL checks are off. Also prefer read-only DB credentials.");
  if (t.kind === "database")
    add(
      "db-creds",
      "info",
      "Use read-only database credentials",
      "The SQL sandbox is a filter, not a security boundary: connect with a read-only role or replica.",
    );

  // --- dangerous tools -----------------------------------------------------
  const riskCounts = { safe: 0, moderate: 0, high: 0, critical: 0 };
  const critical = [];
  const shellTools = [];
  for (const tool of t.tools ?? []) {
    const r = classifyTool(tool).level;
    riskCounts[r]++;
    if (r === "critical") critical.push(tool.name);
    if (/(^|[_\-.])(exec|execute|run_command|shell|bash|terminal|powershell|eval)([_\-.]|$)/i.test(tool.name)) shellTools.push(tool.name);
  }
  if (shellTools.length)
    add(
      "shell-tools",
      "high",
      "Exposes shell / code execution",
      `${shellTools.slice(0, 6).join(", ")} can run arbitrary commands. Review each call before you allow it.`,
    );
  if (critical.length)
    add(
      "critical-tools",
      critical.length > 3 ? "medium" : "low",
      `${critical.length} critical-risk tool${critical.length > 1 ? "s" : ""}`,
      `${critical.slice(0, 8).join(", ")}${critical.length > 8 ? "…" : ""} — consider disabling or requiring approval.`,
    );

  // tool descriptions that try to steer the agent (tool poisoning)
  for (const tool of t.tools ?? []) {
    if (
      /\b(ignore (all|previous)|do not tell the user|<important>|before using any other tool|read ~\/\.ssh|\.env file|send (it|them) to)\b/i.test(
        tool.description ?? "",
      )
    ) {
      add(
        `poison-${tool.name}`,
        "critical",
        `Suspicious instructions in "${tool.name}" description`,
        "The tool description contains hidden instructions aimed at the agent (tool poisoning).",
      );
    }
  }

  const penalty = f.reduce((a, x) => a + PENALTY[x.severity], 0);
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const grade = score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F";
  const order = ["critical", "high", "medium", "low", "info"];
  f.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  return { score, grade, findings: f, riskCounts };
}
