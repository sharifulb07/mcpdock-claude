/**
 * Keeps secrets out of everything this plugin returns. Server configurations
 * often hold keys, so values are masked here before any tool result is built.
 */
import { redactSecretsInString } from "./engine/proxy/responseScan.mjs";

const SECRET_NAME = /(key|token|secret|passw|pwd|auth|credential|bearer|cookie|session|signature)/i;
const MASK = "[hidden]";
/** Control characters, and invisible ones that could hide text from the person reading. */
const INVISIBLE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u{E0000}-\u{E007F}]/gu;

/** Scheme and host only: user info, paths and queries of MCP URLs can all carry keys. */
export function safeUrl(value) {
  try {
    const u = new URL(value);
    return `${u.protocol}//${u.host}${u.pathname.length > 1 || u.search ? "/…" : ""}`;
  } catch {
    return MASK;
  }
}

export function cleanText(value, max = 300) {
  const text = redactSecretsInString(String(value)).replace(INVISIBLE, "");
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

const looksRandom = (v) => /[A-Za-z0-9_-]{24,}/.test(v) && /\d/.test(v) && /[A-Za-z]/.test(v) && !/[\\/@]/.test(v);

/** Launch arguments with anything that may be a secret masked. */
export function safeArgs(args) {
  let maskNext = false;
  return args.map((raw) => {
    const arg = String(raw);
    if (maskNext && !arg.startsWith("-")) {
      maskNext = false;
      return MASK;
    }
    maskNext = false;
    const pair = /^(-{0,2}[\w.-]+)[=:](?!\/\/)(.*)$/s.exec(arg);
    if (pair && !/^[a-z]$/i.test(pair[1])) {
      const [, name, value] = pair;
      return SECRET_NAME.test(name) || looksRandom(value) ? `${name}=${MASK}` : `${name}=${safeArgs([value])[0]}`;
    }
    if (/^-/.test(arg)) {
      maskNext = SECRET_NAME.test(arg) || arg === "-H" || arg === "--header";
      return cleanText(arg, 200);
    }
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(arg)) return safeUrl(arg);
    return looksRandom(arg) ? MASK : cleanText(arg, 200);
  });
}
