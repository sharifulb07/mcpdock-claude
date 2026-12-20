---
name: guard
description: Explain and set up MCP Dock's optional guard, which checks MCP tool calls for writes to databases, paths outside allowed folders, dangerous commands and more. Use when the user asks to block, limit or get asked about what MCP servers may do.
---

# Set up the guard

The guard is off until the user turns it on in this plugin's options (`/plugin`, then MCP Dock, then configure).

1. Call `account_status` and read `guard`: the mode, the rules that are on, and any rule marked NOT RUNNING.
2. Ask what the user wants to prevent, then name the exact options to set:
   - Guard mode: `ask` shows a permission prompt, `block` stops the call. Suggest `ask` first.
   - Read-only SQL, and database servers that must stay strictly read-only.
   - Allowed directories: `.` is the current project.
   - Deny patterns: regular expressions separated by `;;`.
   - Dangerous commands, internal network addresses and response checks need MCP Dock Pro or Advanced.
3. The user changes the options, not you. Afterwards, call `account_status` again in a new session to confirm.

Be clear about the limits: the guard sees what is sent to an MCP tool, not what the server does by itself. It doesn't cover Claude Code's built-in tools, such as Bash. A read-only database role and a container are stronger.
