# MCP Dock for Claude Code

MCP Dock helps you find, check and guard the MCP servers you use with Claude Code. It comes from the same rules as the [MCP Dock VS Code extension](https://marketplace.visualstudio.com/items?itemName=SharifulIslam.mcpdock-vscode).

This is the full edition, which runs on your computer. The edition for Claude's plugin directory is in the [main branch](https://github.com/sharifulb07/mcpdock-claude/tree/main): it runs nothing on your computer and has no guard.

## What you can ask

- "List my MCP servers and tell me which ones need secrets."
- "Find an MCP server for Postgres and add it to this project."
- "How many tokens do my MCP tools use?"
- "Is this SQL read-only? `WITH x AS (DELETE FROM users RETURNING *) SELECT * FROM x`"
- "Audit my MCP servers and show the worst problems first." (Pro)

You can also type these commands:

| Command | What it does |
| --- | --- |
| `/mcpdock:audit` | Checks your MCP servers and reports problems |
| `/mcpdock:add-server` | Finds a server in the catalog and adds it with your approval |
| `/mcpdock:guard` | Helps you set up the guard |
| `/mcpdock:plan` | Shows, connects, upgrades or disconnects your plan |

## Plans

| | Starter (free, no account) | Pro | Advanced |
| --- | --- | --- | --- |
| List servers, catalog of 130+ servers, token estimates, SQL check | ✓ | ✓ | ✓ |
| Guard: read-only SQL, allowed directories, deny patterns | ✓ | ✓ | ✓ |
| Security grades A to F, tool risk levels, overlapping tools, token suggestions | | ✓ | ✓ |
| Guard: dangerous commands, internal network addresses, response checks | | ✓ | ✓ |
| MCP servers in other apps, access report | | | ✓ |

Prices are on the [plans page](https://www.twosistech.com/mcpdock/pricing). You buy in your browser, through Paddle, our merchant of record. The plugin can give you the link, but it can't buy anything and never sees your card details.

To use a plan here:

1. Type `/mcpdock:plan connect`, open the link, sign in, and type the code that Claude shows.
2. Choose Pro or Advanced in the [Claude Code part of your dashboard](https://www.twosistech.com/mcpdock/dashboard?app=claude). You can also do this first.
3. When Paddle confirms the payment, usually within a minute, the features work the next time you use them.

## The guard

The guard is **off** when you install the plugin. If you turn it on in the plugin's options, it checks each MCP tool call before it runs. In `ask` mode, Claude Code asks you about a call that breaks a rule. In `block` mode, the call is stopped. The guard never approves a call, so your own permission settings still apply.

Its limits:

- It sees what is sent to an MCP tool. It can't see what a server does by itself.
- It doesn't cover Claude Code's built-in tools, such as Bash or Edit.
- The SQL check is a careful filter, not a full parser. Use a read-only database role as well.

If a paid plan ends, guard rules that you already turned on keep working.

## What runs, what is read and what is sent

**Runs on your computer, with Node.js 20 or later:**

- A local MCP server, `server.mjs`.
- Two hooks, for MCP tools only: `scripts/guard.mjs` before a call and `scripts/check-response.mjs` after it. Each ends at once unless you have turned it on.

There are no dependencies. The plugin starts no other programs, installs nothing and downloads no code.

**Reads, only when Claude uses a tool that needs it:**

- For Claude Code servers: the `mcpServers` parts of `~/.claude.json` and the project's `.mcp.json`.
- For servers in other apps (Advanced): the MCP settings of Claude Desktop, Cursor, Windsurf, Gemini CLI, VS Code and Cline.

These files can hold secrets. Values that look like secrets are masked, and for variables only the names are shown to Claude. The masking is careful but can't recognise every secret format.

**Sends, only to `https://www.twosistech.com`, and only if you connect an account:**

| When | What is sent |
| --- | --- |
| You connect | A one-time secret, a random device ID, the name "Claude Code plugin", and your operating system type |
| Your plan is checked: when you ask for the status, or when Claude uses a feature that your saved plan doesn't include (at most every 30 seconds) | The device ID and its device secret |
| You disconnect | The device ID and its device secret |

Your code, prompts, server list, tool calls and scan results are never sent. There is no analytics or tracking.

**Stores:** one file, `account.json`, in the plugin's own data folder, with the device ID, the device secret and a signed licence that contains your account's email address. `/mcpdock:plan disconnect` deletes it.

## Install

You need Claude Code 2.1.275 or later, and [Node.js](https://nodejs.org) 20 or later on your PATH. In Claude Code, type:

```
/plugin install mcpdock --marketplace sharifulb07/mcpdock-claude@full
```

## Help

- Documentation: https://www.twosistech.com/mcpdock/claude-plugin
- Support: https://www.twosistech.com/support#claude-plugin
- Privacy policy: https://www.twosistech.com/legal/privacy#claude-plugin
- Terms: https://www.twosistech.com/legal/terms#claude-plugin
- Security reports: see [SECURITY.md](SECURITY.md)

MCP Dock is made by TwoSisTech. It is an independent product. Claude is a trademark of Anthropic, which has not made or endorsed this plugin.
