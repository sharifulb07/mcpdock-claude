/** PreToolUse hook for MCP tools. Does nothing while "Guard mode" is off, which is the default. */
import { checkCall, guardOptions, guardTier } from "../lib/guard.mjs";
import { readEvent, reply } from "../lib/hook-io.mjs";

const options = guardOptions();
if (options.mode !== "off") {
  const decide = (permissionDecision, reason) =>
    reply({ hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason: `MCP Dock guard: ${reason}` });
  try {
    const event = await readEvent();
    const reason = checkCall({ toolName: event.tool_name, input: event.tool_input, cwd: event.cwd, options, tier: guardTier(process.env.CLAUDE_PLUGIN_DATA) });
    if (reason) decide(options.mode === "block" ? "deny" : "ask", reason);
  } catch {
    // The guard is on but couldn't check this call: let the person decide.
    decide("ask", "this call could not be checked.");
  }
}
