// Generated from the MCP Dock VS Code extension (src/shared/tokens.ts). Do not edit by hand.
/**
 * Cheap, dependency-free token estimate for tool schemas.
 * JSON schema text averages ~3.6–4 chars/token on modern BPE tokenizers;
 * we use 3.8 and add a small per-tool framing overhead the agent adds.
 */
const CHARS_PER_TOKEN = 3.8;
const PER_TOOL_OVERHEAD = 12;

export function estimateToolTokens(tool) {
  const text = JSON.stringify({ name: tool.name, description: tool.description ?? "", input_schema: tool.inputSchema ?? {} });
  return Math.ceil(text.length / CHARS_PER_TOKEN) + PER_TOOL_OVERHEAD;
}
