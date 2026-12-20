// Generated from the MCP Dock VS Code extension (src/analysis/permissions.ts). Do not edit by hand.
/**
 * Permission Simulator: what could an agent touch if this profile were active?
 * Pure function over the same data the proxy policy is built from.
 */
import { classifyTool, overrideFor } from "../shared/risk.mjs";

import { extractHosts } from "../proxy/firewall.mjs";

export function simulatePermissions(servers, sec, killAll = false) {
  const totals = { safe: 0, moderate: 0, high: 0, critical: 0, tools: 0, approval: 0, secrets: 0, unrestrictedFs: 0, dbWrite: 0, shell: 0 };
  const out = [];
  const warnings = [];
  if (killAll) warnings.push("Emergency kill switch is ON: every tool call is blocked right now.");
  for (const s of servers) {
    if (!s.enabled || s.blockedByPolicy) continue;
    const disabled = new Set(s.disabledTools);
    const tools = s.tools
      .filter((t) => !disabled.has(t.name))
      .map((t) => {
        const risk = classifyTool(t, overrideFor(sec.riskOverrides, s.id, s.label, t.name)).level;
        const needsApproval =
          sec.approval.enabled &&
          ["safe", "moderate", "high", "critical"].indexOf(risk) >= ["safe", "moderate", "high", "critical"].indexOf(sec.approval.minRisk);
        totals[risk]++;
        totals.tools++;
        if (needsApproval) totals.approval++;
        return { name: t.name, risk, needsApproval };
      });
    const shell = tools.some((t) => /(^|[_\-.])(exec|execute|run_command|shell|bash|terminal|powershell)([_\-.]|$)/i.test(t.name));
    const fsLike = s.kind === "filesystem" || tools.some((t) => /(file|directory|path|fs_|read_text|write_text)/i.test(t.name));
    const filesystem = !fsLike ? "none" : s.jailRoots.length ? `limited to ${s.jailRoots.join(", ")}` : "UNRESTRICTED (no directory jail)";
    const dbLike = s.kind === "database";
    const database = !dbLike ? "none" : s.sqlReadOnly ? "read-only (SQL sandbox)" : "READ + WRITE";
    const hosts = extractHosts(s.args);
    const network = sec.network.enabled
      ? `firewalled${sec.network.allowHosts.length ? ` (allow: ${sec.network.allowHosts.join(", ")})` : ""}`
      : hosts.length
        ? `remote: ${hosts.join(", ")}`
        : "server's own network access";
    const notes = [];
    if (shell)
      notes.push(sec.commandFirewall.enabled ? "can run shell commands (command firewall on)" : "can run ANY shell command (firewall off)");
    if (fsLike && !s.jailRoots.length) {
      totals.unrestrictedFs++;
      warnings.push(`${s.label}: filesystem access is not jailed.`);
    }
    if (dbLike && !s.sqlReadOnly) {
      totals.dbWrite++;
      warnings.push(`${s.label}: can write to the database.`);
    }
    if (shell) totals.shell++;
    totals.secrets += s.secretKeys.length;
    out.push({ id: s.id, label: s.label, tools, filesystem, database, shell, network, secrets: s.secretKeys, notes });
  }
  if (totals.critical && !sec.approval.enabled) warnings.push(`${totals.critical} critical tool(s) can run without human approval.`);
  if (sec.secretScan === "off") warnings.push("Secret leakage detection is off.");
  return { servers: out, totals, warnings };
}
