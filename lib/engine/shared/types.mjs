// Generated from the MCP Dock VS Code extension (src/shared/types.ts). Do not edit by hand.
/**
 * Types shared by the extension host and the standalone proxy process.
 * Keep this file free of `vscode` imports: the proxy runs in plain Node.
 */

export const RISK_ORDER = ["safe", "moderate", "high", "critical"];

/** MCP tool annotations (spec 2025-03-26+). All optional hints. */

/** "off": pass schemas as-is. "light": trim long descriptions. "aggressive": also strip nested schema docs. */

/** Written by the extension, read (and hot-reloaded) by the proxy. */

/** One recorded MCP exchange (sanitized). Written by the proxy, read by the inspector/profiler. */
