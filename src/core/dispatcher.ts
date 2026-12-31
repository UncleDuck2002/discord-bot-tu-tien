import type { CommandContext, CommandDef } from './command.js';
import { CooldownManager } from './cooldowns.js';
import { disabledMessage } from './commandState.js';
import { isUserError } from './errors.js';
import { reportCriticalError } from './errorReporter.js';
import { isBotAdmin, isBotOwner } from './permissions.js';
import { vi } from '../i18n/vi.js';

export const commandCooldowns = new CooldownManager();

export async function dispatchCommand(cmd: CommandDef, ctx: CommandContext): Promise<void> {
  try {
    // Enforce server-only restriction unless command explicitly allows DM.
    if (!ctx.guild && !cmd.dmAllowed) {
      await ctx.reply({ content: vi.common.serverOnly, ephemeral: true });
      return;
    }

    const subName = cmd.subcommands ? ctx.options.getSubcommand(false) : null;
    const subDef = subName ? cmd.subcommands?.find((s) => s.name === subName) : undefined;

    // Owner-only check (strictly OWNER_ID).
    if (cmd.ownerOnly || subDef?.ownerOnly) {
      if (!isBotOwner(ctx.user.id)) {
        await ctx.reply({ content: vi.common.ownerOnly, ephemeral: true });
        return;
      }
    }

    // Admin-only check (strictly OWNER_ID or configured AdminRole).
    if (cmd.adminOnly || subDef?.adminOnly) {
      const allowed = await isBotAdmin(ctx.user.id, ctx.member);
      if (!allowed) {
        await ctx.reply({ content: vi.common.adminOnly, ephemeral: true });
        return;
      }
    }

    const disabled = await disabledMessage(cmd);
    if (disabled) {
      await ctx.reply({ content: disabled, ephemeral: true });
      return;
    }

    // Per-command per-user cooldown (admins/owners still respect game cooldowns, but skip utility ones).
    if (cmd.cooldownSec && cmd.cooldownSec > 0) {
      const key = `${cmd.name}:${ctx.user.id}`;
      const remainingMs = commandCooldowns.checkAndSet(key, cmd.cooldownSec);
      if (remainingMs > 0) {
        const seconds = (remainingMs / 1000).toFixed(1);
        await ctx.reply({ content: vi.common.cooldown(`${seconds}s`), ephemeral: true });
        return;
      }
    }

    await cmd.execute(ctx);
  } catch (err) {
    if (isUserError(err)) {
      await ctx.reply({ content: err.message, ephemeral: err.ephemeral });
      return;
    }
    await reportCriticalError(`command:${cmd.name}`, err);
    try {
      await ctx.reply({ content: vi.common.errorGeneric, ephemeral: true });
    } catch {
      // Ignore if interaction already expired.
    }
  }
}
