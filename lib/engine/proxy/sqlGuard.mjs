// Generated from the MCP Dock VS Code extension (src/proxy/sqlGuard.ts). Do not edit by hand.
/**
 * Conservative read-only SQL classifier used by the sandbox.
 * It is a *deny-by-default* filter: a statement passes only when it starts
 * with a read keyword AND contains no write/DDL/session keyword or dangerous
 * function outside of string literals, quoted identifiers and comments.
 *
 * For defence in depth, also connect your DB server with a read-only role.
 */

const READ_STARTERS = new Set(["SELECT", "WITH", "SHOW", "EXPLAIN", "DESCRIBE", "DESC", "VALUES", "TABLE", "PRAGMA"]);

const WRITE_KEYWORDS =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|MERGE|UPSERT|COPY|ATTACH|DETACH|VACUUM|CALL|EXEC|EXECUTE|DO|SET|RESET|LOCK|UNLOCK|COMMENT|REINDEX|CLUSTER|REFRESH|RENAME|LOAD|IMPORT|INTO|OUTFILE|DUMPFILE|BEGIN|START|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|PREPARE|DEALLOCATE|LISTEN|NOTIFY|UNLISTEN|DISCARD|CHECKPOINT|ANALYZE|OPTIMIZE|REPAIR|FLUSH|KILL|SHUTDOWN|HANDLER|INSTALL|UNINSTALL)\b|\bREPLACE\b(?!\s*\()/i;

const DANGEROUS_FUNCTIONS =
  /\b(pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile|pg_promote|lo_import|lo_export|lo_unlink|lo_create|pg_read_file|pg_read_binary_file|pg_ls_dir|pg_stat_file|pg_file_write|dblink\w*|set_config|setval|nextval|load_extension|readfile|writefile|edit|sleep|pg_sleep\w*|benchmark|sys_exec|sys_eval|xp_cmdshell)\s*\(/i;

/** Replace literals, quoted identifiers and comments with neutral placeholders. */
export function stripSql(sql) {
  let out = "";
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    const next = sql[i + 1];
    // -- line comment
    if (c === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? n : end;
      out += " ";
      continue;
    }
    // /* block comment */ (MySQL /*! executable comments are treated as code → rejected below)
    if (c === "/" && next === "*") {
      if (sql[i + 2] === "!") return sql; // force a reject: executable comment
      const end = sql.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      out += " ";
      continue;
    }
    // 'string' with '' escape and backslash escapes
    if (c === "'") {
      i++;
      while (i < n) {
        if (sql[i] === "\\") {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          break;
        }
        i++;
      }
      i++;
      out += "''";
      continue;
    }
    // "identifier" or `identifier`
    if (c === '"' || c === "`") {
      const end = sql.indexOf(c, i + 1);
      i = end === -1 ? n : end + 1;
      out += " ident ";
      continue;
    }
    // $tag$ dollar-quoted $tag$
    if (c === "$") {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (m) {
        const tag = m[0];
        const end = sql.indexOf(tag, i + tag.length);
        i = end === -1 ? n : end + tag.length;
        out += "''";
        continue;
      }
    }
    out += c;
    i++;
  }
  return out;
}

export function checkReadOnlySql(sql) {
  if (/\/\*!/.test(sql)) return { ok: false, reason: "MySQL executable comments are not allowed in read-only mode" };
  const stripped = stripSql(sql);
  const statements = stripped
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  if (statements.length === 0) return { ok: true };
  for (const stmt of statements) {
    const first = /^[(\s]*([A-Za-z]+)/.exec(stmt)?.[1]?.toUpperCase();
    if (!first || !READ_STARTERS.has(first)) {
      return { ok: false, reason: `Statement starting with "${first ?? "?"}" is not read-only` };
    }
    if (first === "PRAGMA" && /=/.test(stmt)) {
      return { ok: false, reason: "Writing PRAGMA is not allowed in read-only mode" };
    }
    const w = WRITE_KEYWORDS.exec(stmt);
    if (w) return { ok: false, reason: `Keyword "${w[0].trim().toUpperCase()}" is not allowed in read-only mode` };
    const f = DANGEROUS_FUNCTIONS.exec(stmt);
    if (f) return { ok: false, reason: `Function "${f[1]}" is not allowed in read-only mode` };
  }
  return { ok: true };
}

const SQL_ARG_KEY = /^(sql|query|statement|statements|queries|q|command|cmd)$/i;
const SQL_LIKE =
  /^\s*[(\s]*(SELECT|WITH|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|MERGE|REPLACE|COPY|PRAGMA|ATTACH|VACUUM|CALL|EXEC|SET|BEGIN|SHOW|EXPLAIN|DESCRIBE|VALUES|TABLE)\b/i;

/** Tool names that are writes by definition, blocked in read-only mode even without SQL text. */
const WRITE_TOOL_NAME =
  /(^|[_\-.])(write|insert|update|delete|drop|create|alter|truncate|upsert|remove|execute|exec|migrate|seed)([_\-.]|$)/i;

export function collectStrings(value, key = "", out = []) {
  if (typeof value === "string") out.push({ key, value });
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, key, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) collectStrings(v, k, out);
  }
  return out;
}

export function checkToolCallReadOnly(toolName, args) {
  if (WRITE_TOOL_NAME.test(toolName)) {
    return { ok: false, reason: `Tool "${toolName}" performs writes and is blocked by the read-only sandbox` };
  }
  for (const { key, value } of collectStrings(args)) {
    if (SQL_ARG_KEY.test(key) || SQL_LIKE.test(value)) {
      const v = checkReadOnlySql(value);
      if (!v.ok) return v;
    }
  }
  return { ok: true };
}

export function checkDenyPatterns(patterns, args) {
  if (!patterns.length) return { ok: true };
  const regs = patterns.flatMap((p) => {
    try {
      return [new RegExp(p, "i")];
    } catch {
      return [];
    }
  });
  for (const { value } of collectStrings(args)) {
    const hit = regs.find((r) => r.test(value));
    if (hit) return { ok: false, reason: `Blocked by policy pattern /${hit.source}/` };
  }
  return { ok: true };
}
