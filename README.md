# MCP Dock by TwoSisTech

MCP Dock helps you find and check the MCP servers you use with Claude. It uses the same rules as the MCP Dock extension for VS Code.

## What you can ask

- "Find an MCP server for Postgres and add it to this project."
- "How many tokens do my MCP tools use?"
- "Does this SQL only read data?"
- "Audit the MCP servers in this project and show the worst problems first." (Pro)

You can also type these commands:

| Command | What it does |
| --- | --- |
| `/twosistech-mcpdock:audit` | Checks your MCP servers and reports problems |
| `/twosistech-mcpdock:add-server` | Finds a server in the catalog and adds it with your approval |
| `/twosistech-mcpdock:plan` | Shows or upgrades your plan |

## Plans

| | Starter (free, no account) | Pro | Advanced |
| --- | --- | --- | --- |
| Catalog of 130+ servers, token estimates, SQL check | ✓ | ✓ | ✓ |
| Security grades A to F, tool risk levels, overlapping tools, token suggestions | | ✓ | ✓ |
| Report on what each server can reach | | | ✓ |

To use a paid plan:

1. Choose Pro or Advanced in the [Claude Code part of your dashboard](https://www.twosistech.com/mcpdock/dashboard?app=claude). You pay in your browser through Paddle, our merchant of record. The plugin can give you the link, but it can't buy anything and never sees your card details.
2. Create an access key on the same page and paste it into this plugin's options. Don't paste it into a chat.
3. The features work as soon as Paddle confirms the payment, usually within a minute.

## What is sent, and where

This plugin contains only instructions for Claude and the address of one MCP server, `https://www.twosistech.com/mcpdock/api/mcp`. Nothing runs on your computer.

When Claude uses a tool, this is sent to that server:

- what the tool needs: search words, tool definitions, SQL text to check, or a description of your MCP servers (name, command, arguments, address, and the names of variables)
- your access key, if you set one
- your IP address, as with any web request

Claude is told to replace every secret with the word HIDDEN before it sends a description. Our server also hides values that look like secrets in its answers. Neither can recognise every secret, so don't keep secrets in your MCP configuration: refer to environment variables instead.

We don't store or log what the tools receive. We store your access key only as a hash, with the time it was last used. Our hosting provider keeps technical request logs for a short time. There is no analytics or tracking.

## The full edition

There is also an edition that runs on your computer and can guard tool calls. Its code is in the [full branch](https://github.com/sharifulb07/mcpdock-claude/tree/full) of this repository, and [our guide](https://www.twosistech.com/mcpdock/claude-plugin) explains how to get it.

## Limits

The checks look at configuration. They can't see what a server does when it runs, and they can't find every problem.

## Help

- [Documentation](https://www.twosistech.com/mcpdock/claude-plugin)
- [Support](https://www.twosistech.com/support#claude-plugin)
- [Privacy policy](https://www.twosistech.com/legal/privacy#claude-plugin)
- [Terms](https://www.twosistech.com/legal/terms#claude-plugin)

To report a security problem, use the support form and start the subject with "Security". Please don't include secrets.

MCP Dock is made by TwoSisTech. It is an independent product. Claude is a trademark of Anthropic, which has not made or endorsed this plugin.
