---
name: discord-bot-architect
description: >-
  Use this skill when building, debugging, or extending Discord bot features in
  this repository: slash and prefix commands, gateway intents, interactive
  components (buttons, select menus, modals), interaction timeouts, command
  deployment, rate limits, embed limits, permissions, or sharding. Combines the
  upstream AAS guide with the conventions actually used by this cultivation bot.
---

# Discord Bot Architect

Specialized skill for building production-ready Discord bots. Covers Discord.js
(JavaScript/TypeScript) and Pycord (Python), gateway intents, slash commands,
interactive components, rate limiting, and sharding.

## Detailed Guide

Read [the detailed guide](./references/detailed-guide.md) before executing this
skill. It retains the complete procedure and reference material: foundation
patterns, interactive components, deferred responses, embed builders, rate limit
queues, sharding, and a catalog of sharp edges with severity levels. Treat its
safety, prerequisites, and validation requirements as mandatory. For focused
work, load the relevant sections; for end-to-end work, read the guide
completely.

> [!IMPORTANT]
> The upstream guide shows CommonJS Discord.js v14 and Pycord sketches. This
> repository uses **TypeScript with ESM** (`"type": "module"`, `.js` extensions
> in imports) and a unified command layer. Translate upstream patterns into the
> conventions below instead of copying them verbatim.

## Project Conventions (this repository)

### Unified command layer — never write raw interaction handlers

Every command is defined once with `defineCommand` and works as **both** a slash
command and a prefix command. Do not add bespoke `interactionCreate` branches for
new commands.

- Definition contract: [command.ts](../../../src/core/command.ts)
- Slash/prefix abstraction: [context.ts](../../../src/core/context.ts)
- Permission and cooldown gate: [dispatcher.ts](../../../src/core/dispatcher.ts)
- Registration list: [registerAll.ts](../../../src/registerAll.ts)

A new command must be appended to `registerCommands()` in `registerAll.ts`, or it
will never be deployed.

### Component interactions persist across restarts

Buttons and select menus that must survive a bot restart are routed by custom-ID
prefix through [componentRouter.ts](../../../src/core/componentRouter.ts), and
their state lives in SQLite — not in memory. Encode the entity ID in the custom
ID (for example `poll:<pollId>:<optionId>`, `rpbtn:<panelId>:<roleId>`).

Short-lived, single-session interactions (blackjack, duel, guess) may use a
message collector instead, but must release their session lock in the collector's
`end` handler.

### Discord limits enforced in this codebase

| Limit | Where it is handled |
|---|---|
| Embed field ≤ 1024 chars | `addChunkedField` in [utilityCommands.ts](../../../src/modules/utility/utilityCommands.ts) |
| Embed total ≤ 6000 chars | Verified in [helpAndDeploy.test.ts](../../../tests/helpAndDeploy.test.ts) |
| 5 buttons per row, 5 rows | Row-splitting in poll and role-panel builders |
| 25 options per select menu | Role panel option slicing |
| 25 choices per option | `configKeys.ts` groups are kept under 25 |
| Command name `^[a-z0-9_-]{1,32}$` | Serialization check in the deploy verification script |

### Permissions are custom, not Discord-native

`default_member_permissions` is intentionally **not** set. Authorization is
decided solely by `OWNER_ID` and bot-admin roles stored in the database. See
[permissions.ts](../../../src/core/permissions.ts). Never assume a Discord
permission bit grants access to an admin command.

### Deployment

Commands are registered per guild (instant) plus a `BotDM`-scoped global set for
`dmAllowed` commands. See [deployCommands.ts](../../../src/deployCommands.ts).
Run `npm.cmd run deploy` after changing any command signature.

## Procedure for adding or changing a command

1. Read the relevant section of the detailed guide for the Discord-side
   constraints (interaction timing, component limits, intents).
2. Define or edit the command with `defineCommand`, setting `category`,
   `adminOnly`/`ownerOnly`, `dmAllowed`, and `cooldownSec` deliberately.
3. Register it in `registerCommands()`; register any new component prefix in
   `registerComponents()`.
4. Defer within 3 seconds for anything slow (`ctx.defer()`), and never defer
   before `showModal`.
5. Put pure logic in a separate module and unit-test it (see `tests/`).
6. Validate, then deploy.

## Validation

Run all of these; every one must pass before deploying.

```powershell
node node_modules/typescript/bin/tsc -p tsconfig.json
node node_modules/eslint/bin/eslint.js .
node node_modules/vitest/vitest.mjs run
```

Then verify the serialized payload against Discord's constraints (names,
description lengths, option and choice counts) and deploy:

```powershell
npm.cmd run deploy
```

Confirm the deploy log reports the expected command count and `hasHelp: true`.

## Limitations

- Use this skill only when the task clearly matches Discord bot development.
- Do not treat the output as a substitute for environment-specific validation,
  testing, or expert review.
- Pin library versions and verify APIs; Pycord and discord.py differ, and the
  upstream examples are sketches with missing helpers.
- Component custom IDs are not authorization — always re-check permissions
  server-side when an interaction fires.
- Stop and ask for clarification if required inputs, permissions, safety
  boundaries, or success criteria are missing.

## Attribution

Sourced from the AAS catalog entry
[discord-bot-architect](https://aaskills.tech/skill/discord-bot-architect/),
adapted from `vibeforge1111/vibeship-spawner-skills` (Apache-2.0). The upstream
license text is kept verbatim in [LICENSE](./LICENSE). Project-specific
conventions above were written for this repository and are not part of the
upstream skill.
