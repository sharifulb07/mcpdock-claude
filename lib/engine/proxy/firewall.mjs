// Generated from the MCP Dock VS Code extension (src/proxy/firewall.ts). Do not edit by hand.
/**
 * Command-execution and network firewalls applied to tool-call arguments.
 *
 * Limits (be honest in the UI): the proxy only sees tool *arguments*, so it can
 * stop an agent from asking a server to run `rm -rf /` or fetch an internal
 * URL, but it cannot police what a server does on its own. Run untrusted
 * servers in Docker for real isolation.
 */
import * as net from "node:net";
import { collectStrings } from "./sqlGuard.mjs";
import { globMatch } from "../shared/glob.mjs";

const COMMAND_KEY = /^(command|commands|cmd|script|shell|bash|sh|powershell|pwsh|code|program|exec|argv|cmdline|command_line)$/i;
const COMMAND_TOOL = /(^|[_\-.])(exec|execute|run|shell|bash|terminal|command|cmd|powershell|process|spawn|script)([_\-.]|$)/i;

/** Built-in deny rules. Each: [regex, why]. */
export const DEFAULT_COMMAND_DENY = [
  [
    /\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|--recursive\s+--force|--force\s+--recursive)\b[^|;&]*\s(\/|~|\/\*|\$HOME|\.{1,2})(\s|$)/i,
    "recursive delete of root/home/parent",
  ],
  [/\brm\s+-[a-z]*r[a-z]*\s+\/(\s|$|\*)/i, "recursive delete of /"],
  [/\b(mkfs(\.\w+)?|fdisk|parted|wipefs|diskpart)\b/i, "disk formatting"],
  [/\bdd\s+[^|;&]*\bof=\/dev\//i, "raw write to a device"],
  [/:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, "fork bomb"],
  [/\b(curl|wget|iwr|invoke-webrequest|irm|invoke-restmethod)\b[^|;&]*\|\s*(sudo\s+)?(ba|z|da)?sh\b/i, "pipe download to shell"],
  [
    /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^|]*\|\s*(iex|invoke-expression|python3?|node|perl|ruby)\b/i,
    "pipe download to interpreter",
  ],
  [/\b(shutdown|reboot|halt|poweroff|init\s+0|stop-computer|restart-computer)\b/i, "power off / reboot"],
  [/\bchmod\s+(-R\s+)?(0?777|a\+rwx)\s+\/(\s|$)/i, "world-writable root"],
  [/\bchown\s+-R\s+[^\s]+\s+\/(\s|$)/i, "recursive chown of /"],
  [/>\s*\/dev\/(sd[a-z]|nvme\d|disk\d)/i, "overwrite a disk"],
  [/\bformat(\.com)?\s+[a-z]:/i, "format a Windows drive"],
  [/\b(del|erase)\s+(\/[a-z]\s+)*[a-z]:\\(\s|\*|$)/i, "delete a Windows drive root"],
  [/\b(rd|rmdir)\s+\/s\s+(\/q\s+)?[a-z]:\\(\s|$)/i, "remove a Windows drive root"],
  [/\bremove-item\b[^|;]*-recurse[^|;]*\s([a-z]:\\|~|\$env:userprofile|\/)(\s|$|\*)/i, "recursive Remove-Item of a root"],
  [/\b(reg\s+delete|bcdedit|vssadmin\s+delete|wbadmin\s+delete|cipher\s+\/w)\b/i, "system configuration / backup destruction"],
  [/\bpowershell(\.exe)?\b[^|;]*\s-(e|enc|encodedcommand)\s+[A-Za-z0-9+/=]{16,}/i, "encoded PowerShell command"],
  [/\bgit\s+push\b[^|;&]*\s(-f|--force)(\s|$)/i, "force push"],
  [/\bgit\s+(reset\s+--hard|clean\s+-[a-z]*f[a-z]*d)\b/i, "discard local work"],
  [/\b(nc|ncat|netcat)\b[^|;&]*\s-e\s/i, "reverse shell"],
  [/\/dev\/tcp\/\d/i, "bash network socket"],
  [/\bsudo\b/i, "privilege escalation (sudo)"],
  [/\b(history\s+-c|unset\s+HISTFILE|shred\b)/i, "anti-forensics"],
  [/(\bcat|\btype|\bget-content)\b[^|;&]*(\.ssh\/id_|\.aws\/credentials|\.env\b|\/etc\/shadow)/i, "read credential files"],
];

function compile(patterns) {
  return patterns.flatMap((p) => {
    try {
      return [new RegExp(p, "i")];
    } catch {
      return [];
    }
  });
}

export function checkCommand(tool, args, opts) {
  if (!opts.enabled) return { ok: true };
  const allow = compile(opts.allow);
  const extraDeny = compile(opts.deny);
  const toolIsCommand = COMMAND_TOOL.test(tool);
  for (const { key, value } of collectStrings(args)) {
    if (!toolIsCommand && !COMMAND_KEY.test(key)) continue;
    if (allow.some((r) => r.test(value))) continue;
    const custom = extraDeny.find((r) => r.test(value));
    if (custom) return { ok: false, reason: `Command blocked by firewall rule /${custom.source}/` };
    const hit = DEFAULT_COMMAND_DENY.find(([r]) => r.test(value));
    if (hit) return { ok: false, reason: `Command blocked by firewall: ${hit[1]}` };
  }
  return { ok: true };
}

const URL_RE = /\b(?:https?|wss?|ftp):\/\/[^\s"'<>]+/gi;

export function isPrivateHost(host) {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "metadata.google.internal") return true;
  if (net.isIPv4(h)) {
    const [a, b] = h.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (net.isIPv6(h))
    return (
      h === "::1" ||
      h === "::" ||
      h.startsWith("fc") ||
      h.startsWith("fd") ||
      h.startsWith("fe80") ||
      h.startsWith("::ffff:127.") ||
      h.startsWith("::ffff:10.") ||
      h.startsWith("::ffff:192.168.")
    );
  return false;
}

const hostMatches = (pattern, host) => globMatch(pattern, host) || (!pattern.includes("*") && host.endsWith("." + pattern.toLowerCase()));

export function extractHosts(args) {
  const hosts = new Set();
  for (const { value } of collectStrings(args)) {
    for (const m of value.match(URL_RE) ?? []) {
      try {
        hosts.add(new URL(m).hostname.toLowerCase());
      } catch {
        /* not a URL */
      }
    }
  }
  return [...hosts];
}

export function checkNetwork(args, opts) {
  if (!opts.enabled) return { ok: true };
  for (const host of extractHosts(args)) {
    if (opts.denyHosts.some((p) => hostMatches(p, host))) return { ok: false, reason: `Network firewall: host "${host}" is denied` };
    if (opts.allowHosts.length && !opts.allowHosts.some((p) => hostMatches(p, host)))
      return { ok: false, reason: `Network firewall: host "${host}" is not in the allow list` };
    if (opts.blockPrivate && isPrivateHost(host) && !opts.allowHosts.some((p) => hostMatches(p, host))) {
      return { ok: false, reason: `Network firewall: private/internal address "${host}" is blocked` };
    }
  }
  return { ok: true };
}
