---
name: plan
description: Show, connect, upgrade or disconnect the user's MCP Dock plan. Only runs when the user types the command.
disable-model-invocation: true
argument-hint: "[status | connect | upgrade | disconnect]"
---

# MCP Dock plan

The user asked for: $ARGUMENTS

- **status**, or nothing: call `account_status` and show the plan and the guard.
- **connect**: call `connect_account`. Show the link and the code. When the user says they approved it, call `account_status`.
- **upgrade**: call `get_upgrade_link` with the plan and billing period the user named. Show the link. After they pay, call `account_status` with `refresh: true` if an account is connected, or connect one. Paddle has to confirm the payment first, which can take a minute. If the plan is not there yet, wait for the user to ask again.
- **disconnect**: confirm first, then call `disconnect_account`. Say that this doesn't cancel a subscription, which is done at https://www.twosistech.com/mcpdock/dashboard.

Never ask for a password, card number or licence key. Sign-in and payment happen only in the user's browser.
