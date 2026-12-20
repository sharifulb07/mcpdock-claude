/** A small MCP server over standard input and output (JSON-RPC 2.0, one message per line). */

const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_LINE_CHARS = 8 * 1024 * 1024;
const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** Checks a value against the JSON Schema keywords used in tools.mjs. Returns a problem, or null. */
export function validate(schema, value, at = "arguments") {
  if (schema.enum && !schema.enum.includes(value)) return `${at} must be one of: ${schema.enum.join(", ")}`;
  switch (schema.type) {
    case "object": {
      if (!isObject(value)) return `${at} must be an object`;
      for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) return `${at}.${key} is required`;
      for (const [key, v] of Object.entries(value)) {
        const child = schema.properties && Object.hasOwn(schema.properties, key) ? schema.properties[key] : undefined;
        if (!child && schema.additionalProperties === false) return `${at} has an unknown field`;
        const problem = child && validate(child, v, `${at}.${key}`);
        if (problem) return problem;
      }
      return null;
    }
    case "array": {
      if (!Array.isArray(value)) return `${at} must be a list`;
      if (value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? Infinity)) return `${at} has the wrong number of items`;
      for (const [i, v] of value.entries()) {
        const problem = validate(schema.items, v, `${at}[${i}]`);
        if (problem) return problem;
      }
      return null;
    }
    case "string":
      if (typeof value !== "string") return `${at} must be text`;
      return value.length < (schema.minLength ?? 0) || value.length > (schema.maxLength ?? Infinity) ? `${at} has the wrong length` : null;
    case "integer":
      if (!Number.isInteger(value)) return `${at} must be a whole number`;
      return value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity) ? `${at} is out of range` : null;
    case "boolean":
      return typeof value === "boolean" ? null : `${at} must be true or false`;
    default:
      return null;
  }
}

/** @returns a function that answers one JSON-RPC message (null when no answer is due). */
export function createHandler({ name, title, version, instructions, tools }) {
  const byName = new Map(tools.map((t) => [t.name, t]));
  const asText = (text, isError) => ({ ...(isError ? { isError } : {}), content: [{ type: "text", text }] });
  const methods = {
    initialize: (params) => ({
      protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
      capabilities: { tools: {} },
      serverInfo: { name, title, version },
      instructions,
    }),
    ping: () => ({}),
    "tools/list": () => ({
      tools: tools.map((t) => ({
        name: t.name,
        title: t.title,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: { title: t.title, ...t.annotations },
      })),
    }),
    "tools/call": async (params) => {
      const tool = byName.get(params.name);
      if (!tool) throw Object.assign(new Error("Unknown tool"), { code: -32602 });
      const args = params.arguments ?? {};
      const problem = validate(tool.inputSchema, args);
      if (problem) return asText(problem, true);
      try {
        return asText(JSON.stringify(await tool.run(args), null, 2));
      } catch {
        // Error texts can contain local paths or file contents, so they are not passed on.
        return asText("This tool failed on the user's computer.", true);
      }
    },
  };
  return async (message) => {
    const fail = (id, code, text) => ({ jsonrpc: "2.0", id, error: { code, message: text } });
    if (!isObject(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      const isReply = isObject(message) && ("result" in message || "error" in message);
      return isReply ? null : fail(null, -32600, "Invalid request");
    }
    if (message.id === undefined || message.id === null) return null; // a notification
    const method = Object.hasOwn(methods, message.method) ? methods[message.method] : undefined;
    if (!method) return fail(message.id, -32601, "Method not found");
    try {
      return { jsonrpc: "2.0", id: message.id, result: await method(isObject(message.params) ? message.params : {}) };
    } catch (e) {
      return e.code === -32602 ? fail(message.id, e.code, e.message) : fail(message.id, -32603, "Internal error");
    }
  };
}

/** Connects a handler to a pair of streams. */
export function serve(handler, input = process.stdin, output = process.stdout) {
  let buffer = "";
  const send = (message) => message && output.write(`${JSON.stringify(message)}\n`);
  const problem = (code, message) => send({ jsonrpc: "2.0", id: null, error: { code, message } });
  input.setEncoding("utf8");
  input.on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    if (buffer.length > MAX_LINE_CHARS) {
      problem(-32600, "Message too large");
      input.destroy();
      return;
    }
    for (const line of lines) {
      if (!line.trim()) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        problem(-32700, "Parse error");
        continue;
      }
      handler(message).then(send);
    }
  });
}
