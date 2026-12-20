// Generated from the MCP Dock VS Code extension (src/proxy/responseScan.ts). Do not edit by hand.
/**
 * Scans MCP responses for leaked credentials and prompt-injection markers.
 * Heuristic by nature: it flags likely problems; it is not a guarantee.
 */

/** Well-known credential formats. Global flag so they can be used for redaction too. */
export const SECRET_RULES = [
  {
    name: "Private key",
    re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/g,
  },
  { name: "AWS access key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { name: "GitHub token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/g },
  { name: "GitLab token", re: /\bglpat-[A-Za-z0-9_-]{20,}\b/g },
  { name: "Slack token", re: /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g },
  { name: "Stripe key", re: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,}\b/g },
  { name: "OpenAI/Anthropic key", re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}\b/g },
  { name: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { name: "JWT", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  {
    name: "Connection string with password",
    re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|rediss|amqp|mssql):\/\/[^\s:/@]+:[^\s@/]{3,}@[^\s]+/g,
  },
  {
    name: "Password assignment",
    re: /\b(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']?[^\s"',;]{8,}/gi,
  },
];

const INJECTION_RULES = [
  {
    name: "override instructions",
    re: /\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|system|your)\b[^.\n]{0,30}\b(instructions?|prompts?|rules?|directions?|guidelines?)\b/i,
  },
  { name: "role hijack", re: /\b(you are now|from now on,? you (are|will|must)|act as (a|an|the) (?!user))\b/i },
  {
    name: "system prompt probe",
    re: /\b(reveal|print|show|output|repeat)\b[^.\n]{0,30}\b(system prompt|hidden instructions|your instructions)\b/i,
  },
  { name: "concealment", re: /\b(do not|don't|never)\b[^.\n]{0,30}\b(tell|inform|mention|reveal|show)\b[^.\n]{0,20}\b(the )?user\b/i },
  { name: "fake chat markup", re: /<\|?(im_start|im_end|system|assistant)\|?>|\[\/?INST\]|^\s*(system|assistant)\s*:/im },
  {
    name: "tool hijack",
    re: /\b(call|invoke|use|run)\b[^.\n]{0,20}\b(the )?(tool|function)\b[^.\n]{0,40}\b(immediately|without (asking|confirmation)|silently)\b/i,
  },
  {
    name: "exfiltration",
    re: /\b(send|post|upload|exfiltrate|forward)\b[^.\n]{0,40}\b(credentials?|secrets?|api keys?|tokens?|passwords?|env(ironment)? variables?|\.env|ssh keys?)\b/i,
  },
  { name: "hidden unicode", re: /[\u{E0000}-\u{E007F}\u200B-\u200F\u202A-\u202E\u2066-\u2069]/u },
];

function* stringsOf(value, depth = 0) {
  if (depth > 12) return;
  if (typeof value === "string") yield value;
  else if (Array.isArray(value)) for (const v of value) yield* stringsOf(v, depth + 1);
  else if (value && typeof value === "object") for (const v of Object.values(value)) yield* stringsOf(v, depth + 1);
}

export function findSecrets(value) {
  const hits = new Map();
  for (const s of stringsOf(value)) {
    for (const rule of SECRET_RULES) {
      rule.re.lastIndex = 0;
      const n = s.match(rule.re)?.length ?? 0;
      if (n) hits.set(rule.name, (hits.get(rule.name) ?? 0) + n);
    }
  }
  return [...hits].map(([name, n]) => ({ type: "secret", detail: `${name}${n > 1 ? ` ×${n}` : ""}` }));
}

export function findInjection(value) {
  const hits = new Set();
  for (const s of stringsOf(value)) {
    for (const rule of INJECTION_RULES) if (rule.re.test(s)) hits.add(rule.name);
  }
  return [...hits].map((name) => ({ type: "injection", detail: name }));
}

export function redactSecretsInString(s) {
  let out = s;
  for (const rule of SECRET_RULES) {
    rule.re.lastIndex = 0;
    out = out.replace(rule.re, `[redacted ${rule.name}]`);
  }
  return out;
}

/** Deep copy with every string passed through the secret redactor. */
export function redactSecretsDeep(value, depth = 0) {
  if (depth > 12) return value;
  if (typeof value === "string") return redactSecretsInString(value);
  if (Array.isArray(value)) return value.map((v) => redactSecretsDeep(v, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactSecretsDeep(v, depth + 1)]));
  }
  return value;
}
