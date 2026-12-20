/** Tools that only look at what they are given. Both editions of the plugin use them. */
import { optimize } from "./engine/analysis/optimizer.mjs";
import { CATALOG, CATALOG_CATEGORIES } from "./engine/mcp/catalog.mjs";
import { checkReadOnlySql } from "./engine/proxy/sqlGuard.mjs";
import { compressedTokens } from "./engine/shared/compress.mjs";
import { classifyTool } from "./engine/shared/risk.mjs";
import { estimateToolTokens } from "./engine/shared/tokens.mjs";
import { cleanText } from "./redact.mjs";
import { claudeConfig } from "./scan.mjs";

export const reads = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const TOOL_LIST = {
  type: "array",
  description: "Tool definitions to look at, copied from the tools available in this session.",
  minItems: 1,
  maxItems: 500,
  items: {
    type: "object",
    properties: {
      server: { type: "string", maxLength: 200, description: "MCP server the tool belongs to" },
      name: { type: "string", minLength: 1, maxLength: 200 },
      description: { type: "string", maxLength: 20000 },
      inputSchema: { type: "object", description: "JSON Schema of the tool's input" },
    },
    required: ["name"],
    additionalProperties: false,
  },
};

const toolRows = (tools) =>
  tools.map((t) => {
    const server = t.server ?? "unknown";
    return {
      // The optimizer builds a pattern from this id, so it must be plain characters.
      serverId: server.replace(/[^\w-]/g, "_"),
      serverLabel: server,
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      tokens: estimateToolTokens(t),
      active: true,
    };
  });

/**
 * `locked` returns null if the plan includes a feature, otherwise what to tell Claude.
 * `withConfig: false` leaves out everything needed to add a server from the catalog: plugins in
 * Claude's directory may not lead people to MCP servers that nobody there has reviewed.
 */
export function sharedTools({ locked, withConfig = true }) {
  return [
    {
      name: "search_catalog",
      title: withConfig ? "Search the MCP server catalog" : "Look up an MCP server",
      description: withConfig
        ? "Searches the built-in catalog of 130+ MCP servers and returns ready-to-use Claude Code configuration. Secrets appear as ${NAME} references for the user to set in their environment. It changes nothing."
        : "Looks up MCP servers the user already has or asks about by name: who publishes them, what they do, and which of their tools can delete or change data. For information only: it does not install or recommend servers.",
      annotations: reads,
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", maxLength: 100, description: "Words to look for in the name, description or publisher" },
          category: { type: "string", enum: CATALOG_CATEGORIES },
          limit: { type: "integer", minimum: 1, maximum: 30, description: "Default 8" },
        },
        additionalProperties: false,
      },
      run: ({ query = "", category, limit = 8 }) => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        const rank = (e) => {
          const name = `${e.id} ${e.name}`.toLowerCase();
          const text = `${name} ${e.publisher} ${e.category} ${e.description}`.toLowerCase();
          return words.every((w) => text.includes(w)) ? words.filter((w) => name.includes(w)).length : -1;
        };
        const hits = CATALOG.filter((e) => !category || e.category === category)
          .map((e) => ({ e, rank: rank(e) }))
          .filter((h) => h.rank >= 0)
          .sort((a, b) => b.rank - a.rank);
        return {
          total: hits.length,
          results: hits.slice(0, limit).map(({ e }) => ({
            id: e.id,
            name: e.name,
            publisher: e.publisher,
            category: e.category,
            description: e.description,
            ...(withConfig
              ? {
                  homepage: e.homepage,
                  mcpServers: claudeConfig(e),
                  variables: e.fields
                    .filter((f) => f.target !== "arg")
                    .map((f) => ({ name: f.key, label: f.label, secret: !!f.secret, required: !!f.required })),
                }
              : {}),
            ...(e.defaultDisabledTools ? { toolsToAvoid: e.defaultDisabledTools } : {}),
          })),
        };
      },
    },
    {
      name: "count_tokens",
      title: "Estimate tool tokens",
      description:
        "Estimates how many context tokens MCP tool definitions use, per tool and per server. Pass the definitions to measure. They are not stored.",
      annotations: reads,
      inputSchema: { type: "object", properties: { tools: TOOL_LIST }, required: ["tools"], additionalProperties: false },
      run: ({ tools }) => {
        const rows = toolRows(tools).sort((a, b) => b.tokens - a.tokens);
        const servers = new Map();
        for (const r of rows) servers.set(r.serverLabel, (servers.get(r.serverLabel) ?? 0) + r.tokens);
        return {
          estimate: true,
          totalTokens: rows.reduce((a, r) => a + r.tokens, 0),
          perServer: [...servers].map(([server, tokens]) => ({ server, tokens })).sort((a, b) => b.tokens - a.tokens),
          largestTools: rows.slice(0, 15).map((r) => ({ server: r.serverLabel, tool: r.name, tokens: r.tokens })),
        };
      },
    },
    {
      name: "check_sql",
      title: "Check that SQL is read-only",
      description:
        "Says whether a SQL text only reads data. It is a careful filter, not a parser or a security boundary: a read-only database role is still the safest setup. The SQL is not run or stored.",
      annotations: reads,
      inputSchema: {
        type: "object",
        properties: { sql: { type: "string", minLength: 1, maxLength: 100000 } },
        required: ["sql"],
        additionalProperties: false,
      },
      run: ({ sql }) => {
        const verdict = checkReadOnlySql(sql);
        return verdict.ok ? { readOnly: true } : { readOnly: false, reason: cleanText(verdict.reason) };
      },
    },
    {
      name: "review_tools",
      title: "Review MCP tools",
      description:
        "Reviews MCP tool definitions: risk level of each tool, tools that overlap between servers, and ways to use fewer context tokens. Pass the definitions to review. They are not stored. Needs MCP Dock Pro or Advanced.",
      annotations: reads,
      inputSchema: {
        type: "object",
        properties: {
          tools: TOOL_LIST,
          tokenBudget: { type: "integer", minimum: 100, maximum: 1000000, description: "Suggest tools to keep within this many tokens" },
        },
        required: ["tools"],
        additionalProperties: false,
      },
      run: async ({ tools, tokenBudget }) => {
        const no = await locked("optimizer");
        if (no) return no;
        const rows = toolRows(tools);
        const result = optimize({ rows, usage: {}, usageDays: 0, compression: "off", budget: tokenBudget });
        return {
          estimate: true,
          totalTokens: result.activeTokens,
          tokensWithShorterDescriptions: rows.reduce((a, r) => a + compressedTokens(r, "light"), 0),
          tools: rows.map((r) => {
            const risk = classifyTool(r);
            return { server: r.serverLabel, tool: r.name, tokens: r.tokens, risk: risk.level, why: risk.reason };
          }),
          overlapping: result.duplicates.map((d) => ({
            keep: d.keep.tool,
            tools: d.tools.map((t) => ({ server: t.serverLabel, tool: t.tool, tokens: t.tokens })),
          })),
          suggestions: result.recommendations
            .filter((r) => r.action === "disable")
            .map((r) => ({ title: r.title, detail: r.detail, tokensSaved: r.savings })),
        };
      },
    },
  ];
}
