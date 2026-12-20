// Generated from the MCP Dock VS Code extension (src/shared/risk.ts). Do not edit by hand.
/**
 * Tool risk classification: Safe / Moderate / High / Critical.
 * Uses MCP annotations when the server provides them, then name/description
 * heuristics. Overrides (policy) always win. No vscode imports (used by the proxy).
 */
import { RISK_ORDER } from "./types.mjs";
import { globMatch } from "./glob.mjs";

const words = (s) => s.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();

const CRITICAL =
  /(^|[_\-.\s])(delete|drop|destroy|truncate|purge|wipe|erase|terminate|kill|rm|rmdir|format|shutdown|reboot|revoke|exec|execute|run_command|run_shell|shell|bash|powershell|terminal|eval|evaluate_script|force_push|reset_hard|uninstall|remove_(repo|repository|database|project|cluster|bucket))([_\-.\s]|$)/;
const HIGH =
  /(^|[_\-.\s])(write|update|edit|create|insert|upsert|push|merge|send|post|publish|deploy|release|transfer|pay|payment|refund|charge|move|rename|upload|invoke|apply|commit|install|start|stop|restart|scale|set|put|patch|cancel|close|archive|approve|remove|modify|replace|migrate|grant|assign|reply|comment|fork|import)([_\-.\s]|$)/;
const MODERATE =
  /(^|[_\-.\s])(fetch|navigate|browse|click|fill|type|press|hover|request|http|download|screenshot|query|sql|run|call|crawl|scrape|search_web|generate|connect|open)([_\-.\s]|$)/;
const SAFE =
  /(^|[_\-.\s])(read|get|list|search|find|describe|show|view|info|status|resolve|snapshot|explain|count|lookup|inspect|stat|stats|head|tail|diff|log|logs|history|schema|tables|preview|summary|summarize|check|validate|ping|whoami)([_\-.\s]|$)/;

export function maxRisk(a, b) {
  return RISK_ORDER.indexOf(a) >= RISK_ORDER.indexOf(b) ? a : b;
}

export function riskAtLeast(level, min) {
  return RISK_ORDER.indexOf(level) >= RISK_ORDER.indexOf(min);
}

export function overrideFor(overrides, serverId, label, tool) {
  if (!overrides) return undefined;
  for (const [pattern, level] of Object.entries(overrides)) {
    if (matchesTool(pattern, serverId, label, tool)) return level;
  }
  return undefined;
}

/** Patterns are `tool-glob` or `server-glob:tool-glob` (server = id or label, case-insensitive). */
export function matchesTool(pattern, serverId, label, tool) {
  const i = pattern.indexOf(":");
  if (i < 0) return globMatch(pattern, tool);
  const sp = pattern.slice(0, i);
  const tp = pattern.slice(i + 1);
  return (globMatch(sp, serverId) || globMatch(sp, label)) && globMatch(tp, tool);
}

export function classifyTool(tool, override) {
  if (override) return { level: override, reason: "policy override" };
  const name = words(tool.name);
  const a = tool.annotations ?? {};
  if (CRITICAL.test(name)) return { level: "critical", reason: "destructive or code-execution verb in name" };
  if (a.destructiveHint === true && a.readOnlyHint !== true) return { level: "high", reason: "server marks tool as destructive" };
  if (a.readOnlyHint === true)
    return {
      level: a.openWorldHint ? "moderate" : "safe",
      reason: a.openWorldHint ? "read-only, reaches external systems" : "server marks tool as read-only",
    };
  if (HIGH.test(name)) return { level: "high", reason: "modifies data or external state" };
  if (SAFE.test(name)) return { level: "safe", reason: "read-only verb in name" };
  if (MODERATE.test(name)) return { level: "moderate", reason: "interacts with network, browser or queries" };
  const desc = words(tool.description ?? "").slice(0, 300);
  if (/\b(delete|drop|destroy|execute (arbitrary|shell)|run (a )?(shell|terminal) command)\b/.test(desc))
    return { level: "critical", reason: "description mentions destructive/exec action" };
  if (/\b(creates?|updates?|writes?|modif(y|ies)|sends?|deploys?|pushes)\b/.test(desc))
    return { level: "high", reason: "description mentions writes" };
  if (/\b(reads?|returns?|lists?|gets?|retrieves?|searches)\b/.test(desc))
    return { level: "safe", reason: "description mentions reads only" };
  return { level: "moderate", reason: "unknown behaviour" };
}

export const RISK_LABEL = { safe: "Safe", moderate: "Moderate", high: "High risk", critical: "Critical" };
