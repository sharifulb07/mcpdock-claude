---
name: add-server
description: Find an MCP server in the MCP Dock catalog and add it to Claude Code safely. Use when the user wants to add or find an MCP server for something, such as a database, browser or issue tracker.
argument-hint: "<what the server should do>"
---

# Add an MCP server

1. Call `search_catalog` with the user's words. If several servers fit, show up to three with publisher and homepage, and let the user choose.
2. Show the configuration you will add. Keep secrets as `${NAME}` references. Tell the user which environment variables to set, and don't ask them to paste a secret into the chat.
3. Replace any `<placeholder>` in the arguments with a value the user confirms.
4. If the plan includes it, check the result with `scan_servers` and its `proposed` argument. Fix anything of severity medium or higher first.
5. After the user agrees, add the entry under `mcpServers` in the project's `.mcp.json`. Keep the entries that are already there. A project file is shared with everyone who has the repository, so ask first if the user wants it only for themselves.
6. Say that Claude Code must be restarted, and that it will ask the user to approve the new server.

If `toolsToAvoid` is listed, tell the user that those tools can delete or change data.
