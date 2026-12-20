// Generated from the MCP Dock VS Code extension (src/shared/compress.ts). Do not edit by hand.
/**
 * Tool-schema compression: the proxy rewrites tools/list so fewer tokens reach
 * the agent; the extension uses the same functions to estimate the savings.
 * Behaviour is unchanged: names, types, required fields and enums are kept.
 */

import { estimateToolTokens } from "./tokens.mjs";

const LIGHT_MAX = 300;
const AGGRESSIVE_MAX = 140;

/** First sentences up to `max` chars, whitespace collapsed, markdown noise removed. */
export function shortenDescription(text, max) {
  if (!text) return text;
  let t = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^<>]+>/g, " ")
    .replace(/[*_#>`]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length <= max) return t;
  const sentences = t.slice(0, max + 1).match(/[^.!?]+[.!?]+(\s|$)/g) ?? [t];
  let out = "";
  for (const s of sentences) {
    if ((out + s).length > max) break;
    out += s;
  }
  t = (out || t.slice(0, max - 1) + "…").trim();
  return t;
}

const DOC_KEYS = new Set(["description", "examples", "example", "title", "$comment", "markdownDescription"]);

function stripSchema(node, depth, maxDesc) {
  if (Array.isArray(node)) return node.map((n) => stripSchema(n, depth + 1, maxDesc));
  if (!node || typeof node !== "object") return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === "properties" && v && typeof v === "object") {
      // property *names* are data here, not schema keywords
      out[k] = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, stripSchema(pv, depth + 1, maxDesc)]));
      continue;
    }
    if (DOC_KEYS.has(k)) {
      if (k === "description" && typeof v === "string" && maxDesc > 0) {
        const s = shortenDescription(v, maxDesc);
        if (s) out[k] = s;
      }
      continue;
    }
    if (k === "$schema") continue;
    out[k] = stripSchema(v, depth + 1, maxDesc);
  }
  return out;
}

export function compressTool(tool, mode) {
  if (!mode || mode === "off") return tool;
  if (mode === "light") {
    return { ...tool, description: shortenDescription(tool.description, LIGHT_MAX), inputSchema: stripSchema(tool.inputSchema, 0, 120) };
  }
  return { ...tool, description: shortenDescription(tool.description, AGGRESSIVE_MAX), inputSchema: stripSchema(tool.inputSchema, 0, 0) };
}

/** Token cost of a tool after compression. */
export function compressedTokens(tool, mode) {
  if (!mode || mode === "off") return tool.tokens ?? estimateToolTokens(tool);
  return estimateToolTokens(compressTool(tool, mode));
}
