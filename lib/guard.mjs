/**
 * The optional checks on MCP tool calls. Everything here runs locally.
 * The guard can ask or block. It never approves a call, so it can't weaken
 * the permission settings in Claude Code.
 */
import { checkDenyPatterns, checkReadOnlySql, checkToolCallReadOnly, collectStrings } from "./engine/proxy/sqlGuard.mjs";
import { checkCommand, checkNetwork } from "./engine/proxy/firewall.mjs";
import { checkJail } from "./engine/proxy/pathJail.mjs";
import { findInjection, findSecrets } from "./engine/proxy/responseScan.mjs";
import { tierAllows, tierFromClaims } from "./engine/shared/plans.mjs";
import { readSaved, verifyLicence } from "./account.mjs";
import { cleanText } from "./redact.mjs";

const list = (v, separator = ",") => (v ?? "").split(separator).map((s) => s.trim()).filter(Boolean);
const on = (v) => /^(true|1)$/i.test(v ?? "");

/** Plugin options, as Claude Code passes them (CLAUDE_PLUGIN_OPTION_<NAME>). */
export function guardOptions(env = process.env) {
  const get = (name) => {
    const value = env[`CLAUDE_PLUGIN_OPTION_${name.toUpperCase()}`] ?? env[`CLAUDE_PLUGIN_OPTION_${name}`];
    return value?.includes("${user_config.") ? undefined : value; // left unfilled: not set
  };
  const mode = (get("guard_mode") ?? "off").toLowerCase();
  return {
    mode: ["ask", "block"].includes(mode) ? mode : "off",
    sqlReadOnly: on(get("guard_sql_read_only") ?? "true"),
    databaseServers: list(get("guard_database_servers")).map((s) => s.toLowerCase()),
    allowedDirectories: list(get("guard_allowed_directories")),
    denyPatterns: list(get("guard_deny_patterns"), ";;"),
    commands: on(get("guard_commands")),
    network: on(get("guard_network")),
    checkResponses: on(get("check_responses")),
  };
}

/**
 * The plan for protections that are already switched on. As in the VS Code
 * extension, an expired or cancelled plan never switches a protection off, so
 * the expiry date and status are ignored here. The signature is still checked.
 */
export function guardTier(dataDir, publicKey) {
  const saved = dataDir ? readSaved(dataDir) : null;
  const claims = saved && verifyLicence(saved.licenceToken, { device: saved.deviceId, ignoreExpiry: true, ...(publicKey ? { publicKey } : {}) });
  return claims ? tierFromClaims({ ...claims, status: "active" }) : "starter";
}

/** "mcp__github__create_issue" → { server: "github", tool: "create_issue" } */
export function parseToolName(name) {
  const m = /^mcp__(.+?)__(.+)$/s.exec(name ?? "");
  return m ? { server: m[1], tool: m[2] } : null;
}

/** This plugin's own tools are skipped: their input can quote SQL or commands only to check them. */
export const isOwnTool = (name) => /^mcp__plugin_mcpdock_dock__/.test(name ?? "");

const SQL_KEY = /^(sql|query|statement|statements|queries)$/i;
/** Text in a "query" field can also be a search phrase, so it must look like SQL first. */
const SQL_START =
  /^[\s(]*(SELECT|WITH|INSERT\s+INTO|UPDATE\s+\S+\s+(\w+\s+)?SET|DELETE\s+FROM|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|MERGE|REPLACE\s+INTO|COPY|PRAGMA|ATTACH|VACUUM|CALL|EXEC(UTE)?|BEGIN|DO\s+\$|;)/i;
const COMMENT_START = /^\s*(--|\/\*)/;

function checkSql(server, tool, input, options) {
  const name = server.toLowerCase();
  // Servers from plugins are named plugin_<plugin>_<server>, so match the end too.
  if (options.databaseServers.some((s) => name === s || name.endsWith(`_${s}`))) return checkToolCallReadOnly(tool, input);
  if (!options.sqlReadOnly) return { ok: true };
  for (const { key, value } of collectStrings(input)) {
    if (!SQL_KEY.test(key) || !(SQL_START.test(value) || COMMENT_START.test(value))) continue;
    const verdict = checkReadOnlySql(value);
    if (!verdict.ok) return verdict;
  }
  return { ok: true };
}

/** @returns the reason a rule was broken, or null. */
export function checkCall({ toolName, input, cwd, options, tier }) {
  const parsed = parseToolName(toolName);
  if (!parsed || isOwnTool(toolName) || options.mode === "off") return null;
  const base = cwd || process.cwd();
  const checks = [
    () => checkSql(parsed.server, parsed.tool, input, options),
    () => checkDenyPatterns(options.denyPatterns, input),
    () => checkJail(options.allowedDirectories.map((d) => (d === "." ? base : d)), input, base),
    () => checkCommand(parsed.tool, input, { enabled: options.commands && tierAllows(tier, "commandFirewall"), deny: [], allow: [] }),
    () => checkNetwork(input, { enabled: options.network && tierAllows(tier, "networkFirewall"), allowHosts: [], denyHosts: [], blockPrivate: true }),
  ];
  for (const check of checks) {
    const verdict = check();
    if (!verdict.ok) return cleanText(verdict.reason, 300);
  }
  return null;
}

/** @returns names of what was found in an MCP response. The matched text itself is never repeated. */
export function checkResponse({ toolName, response, options, tier }) {
  if (!parseToolName(toolName) || isOwnTool(toolName) || !options.checkResponses) return { secrets: [], injection: [] };
  return {
    secrets: tierAllows(tier, "secretScan") ? findSecrets(response).map((f) => f.detail) : [],
    injection: tierAllows(tier, "injectionScan") ? findInjection(response).map((f) => f.detail) : [],
  };
}

const compiles = (pattern) => {
  try {
    return !!new RegExp(pattern, "i");
  } catch {
    return false;
  }
};

/** What is switched on, and what is on but not working, so nobody relies on a check that isn't running. */
export function guardSummary(options, tier) {
  const NEEDS_PLAN = "NOT RUNNING, needs MCP Dock Pro or Advanced";
  const rules = [];
  const add = (active, label, feature) => {
    if (active) rules.push(!feature || tierAllows(tier, feature) ? label : `${label}: ${NEEDS_PLAN}`);
  };
  add(options.sqlReadOnly, "read-only SQL");
  add(options.databaseServers.length > 0, `strictly read-only servers: ${options.databaseServers.join(", ")}`);
  add(options.allowedDirectories.length > 0, `paths limited to: ${options.allowedDirectories.join(", ")}`);
  add(options.denyPatterns.length > 0, `${options.denyPatterns.length} deny pattern(s)`);
  add(options.commands, "dangerous commands", "commandFirewall");
  add(options.network, "internal network addresses", "networkFirewall");
  const invalid = options.denyPatterns.filter((p) => !compiles(p));
  return {
    mode: options.mode,
    rules: options.mode === "off" ? [] : rules,
    ...(invalid.length ? { invalidDenyPatterns: invalid } : {}),
    responseChecks: !options.checkResponses ? "off" : tierAllows(tier, "secretScan") ? "on" : NEEDS_PLAN,
  };
}
