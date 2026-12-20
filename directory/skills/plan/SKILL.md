---
name: plan
description: Show or upgrade the user's MCP Dock plan. Only runs when the user types the command.
disable-model-invocation: true
argument-hint: "[status | upgrade]"
---

# MCP Dock plan

The user may have typed `status`, `upgrade` or nothing after the command.

- **status**, or nothing: call `account_status` and show the plan and the state of the access key.
- **upgrade**: call `get_upgrade_link` with the plan and billing period the user named, and show the link. After they pay, call `account_status` again. Paddle has to confirm the payment first, which can take a minute.
- **The key is missing or wrong**: tell the user to open https://www.twosistech.com/mcpdock/dashboard?app=claude, create an access key, and paste it into this plugin's options.

Never ask for an access key, password or card number in the chat. If the user pastes a key there, tell them to remove it in the dashboard and create a new one.
