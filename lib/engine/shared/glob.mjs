// Generated from the MCP Dock VS Code extension (src/shared/glob.ts). Do not edit by hand.
/** Tiny case-insensitive glob: `*` = any run of characters, `?` = one character. */
const cache = new Map();

export function globToRegExp(glob) {
  let re = cache.get(glob);
  if (!re) {
    const body = glob
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*")
      .replace(/\?/g, ".");
    re = new RegExp(`^${body}$`, "i");
    cache.set(glob, re);
  }
  return re;
}

export function globMatch(glob, value) {
  return globToRegExp(glob).test(value);
}
