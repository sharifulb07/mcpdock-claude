// Generated from the MCP Dock VS Code extension (src/proxy/pathJail.ts). Do not edit by hand.
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { collectStrings } from "./sqlGuard.mjs";

const PATH_KEY = /(path|paths|file|files|filename|dir|dirs|directory|directories|source|destination|dest|target|root|cwd|uri|folder)$/i;

const isWin = process.platform === "win32";
const norm = (p) => (isWin ? p.toLowerCase() : p);

/** Resolve symlinks for the longest existing prefix so links cannot escape the jail. */
export function realResolve(p) {
  let current = path.resolve(p);
  const tail = [];
  for (;;) {
    try {
      const real = fs.realpathSync.native(current);
      return tail.length ? path.join(real, ...tail.reverse()) : real;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return path.resolve(p);
      tail.push(path.basename(current));
      current = parent;
    }
  }
}

export function isInside(root, target) {
  const rel = path.relative(norm(realResolve(root)), norm(realResolve(target)));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function toPath(value, baseDir) {
  const v = value.trim();
  if (!v) return null;
  if (v.startsWith("file://")) {
    try {
      return fileURLToPath(v);
    } catch {
      return path.resolve(decodeURIComponent(v.slice("file://".length)));
    }
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) return null; // other URL schemes are not file paths
  if (v.startsWith("~")) return path.join(process.env.HOME ?? process.env.USERPROFILE ?? "", v.slice(1));
  return path.resolve(baseDir, v);
}

export function checkJail(roots, args, baseDir) {
  if (!roots.length) return { ok: true };
  for (const { key, value } of collectStrings(args)) {
    if (!PATH_KEY.test(key)) continue;
    const p = toPath(value, baseDir);
    if (!p) continue;
    if (!roots.some((r) => isInside(r, p))) {
      return { ok: false, reason: `Path "${value}" is outside the allowed directories (${roots.join(", ")})` };
    }
  }
  return { ok: true };
}
