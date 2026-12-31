import { Events, type Client, type GuildMember, type Message } from 'discord.js';
import {
  createPrefixContext,
  type PrefixResolvedEntities,
} from '../core/context.js';
import { dispatchCommand } from '../core/dispatcher.js';
import { fetchAllowedGuildMember, isAllowedGuild } from '../core/guildGuard.js';
import { parsePrefixCommandArgs } from '../core/prefixParser.js';
import { commandRegistry } from '../core/registry.js';
import { disabledMessage } from '../core/commandState.js';
import { getGuildConfig } from '../db/configService.js';
import { vi } from '../i18n/vi.js';
import { logger } from '../logger.js';
import { handleMessageXp } from '../modules/cultivation/sources/messageXpSource.js';

async function resolveEntities(
  client: Client,
  message: Message,
  rawValues: Map<string, string | number | boolean>,
  optionDefs: ReadonlyArray<{ name: string; type: string }>,
): Promise<{ entities: PrefixResolvedEntities; failedOption: string | null }> {
  const entities: PrefixResolvedEntities = {
    users: new Map(),
    roles: new Map(),
    channels: new Map(),
  };

  for (const opt of optionDefs) {
    const val = rawValues.get(opt.name);
    if (typeof val !== 'string') continue;

    if (opt.type === 'user') {
      const user = await client.users.fetch(val).catch(() => null);
      if (!user) return { entities, failedOption: opt.name };
      entities.users.set(val, user);
    } else if (opt.type === 'role') {
      const role = message.guild?.roles.cache.get(val) ?? null;
      if (!role) return { entities, failedOption: opt.name };
      entities.roles.set(val, role);
    } else if (opt.type === 'channel') {
      const ch = message.guild?.channels.cache.get(val) ?? null;
      if (!ch || !ch.isTextBased()) return { entities, failedOption: opt.name };
      entities.channels.set(val, ch);
    }
  }

  return { entities, failedOption: null };
}

export function registerMessageCreateEvent(client: Client): void {
  client.on(Events.MessageCreate, async (message) => {
    if (message.author.bot) return;

    const isDm = !message.guildId;
    if (!isDm && !isAllowedGuild(message.guildId)) {
      return;
    }

    const cfg = await getGuildConfig();
    if (!message.content.startsWith(cfg.prefix)) {
      if (!isDm) {
        handleMessageXp(message).catch((err) => {
          logger.error({ err, userId: message.author.id }, 'Failed to grant message cultivation XP');
        });
      }
      return;
    }

    const withoutPrefix = message.content.slice(cfg.prefix.length).trim();
    if (!withoutPrefix) return;

    const firstSpace = withoutPrefix.search(/\s/);
    const commandName = (firstSpace === -1 ? withoutPrefix : withoutPrefix.slice(0, firstSpace))
      .toLowerCase();
    const rawArgs = firstSpace === -1 ? '' : withoutPrefix.slice(firstSpace + 1).trim();

    const cmd = commandRegistry.get(commandName);
    if (!cmd) return;

    let member: GuildMember | null = message.member;
    if (isDm) {
      if (!cmd.dmAllowed) {
        await message.reply(vi.common.serverOnly);
        return;
      }
      member = await fetchAllowedGuildMember(client, message.author.id);
      if (!member) {
        await message.reply(vi.common.notMember);
        return;
      }
    }

    // Check before parsing so disabled aliases don't return usage or resolve users.
    const disabled = await disabledMessage(cmd);
    if (disabled) {
      await message.reply(disabled);
      return;
    }
    const parsed = parsePrefixCommandArgs(rawArgs, cmd.options, cmd.subcommands);
    if (parsed.errors.length > 0) {
      const err = parsed.errors[0]!;
      if (err === 'missing_subcommand' || err.startsWith('unknown_subcommand:')) {
        const available = (cmd.subcommands ?? []).map((s) => `\`${s.name}\``).join(', ');
        await message.reply(vi.common.unknownSubcommand(available));
        return;
      }
      if (err.startsWith('missing:')) {
        const name = err.slice('missing:'.length);
        await message.reply(vi.common.missingRequiredArg(name));
        return;
      }
      if (err.startsWith('invalid:')) {
        const [, name, expected] = err.split(':');
        await message.reply(vi.common.invalidArg(name ?? '', expected ?? ''));
        return;
      }
    }

    const activeOptions = parsed.subcommand
      ? cmd.subcommands?.find((s) => s.name === parsed.subcommand)?.options ?? []
      : cmd.options ?? [];

    const { entities, failedOption } = await resolveEntities(
      client,
      message,
      parsed.rawValues,
      activeOptions,
    );
    if (failedOption) {
      await message.reply(vi.common.invalidArg(failedOption, 'ID/mention hợp lệ'));
      return;
    }

    const ctx = createPrefixContext(
      message,
      parsed.subcommand,
      parsed.rawValues,
      entities,
      message.guild,
      member,
    );
    await dispatchCommand(cmd, ctx);
  });
}
