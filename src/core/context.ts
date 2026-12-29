import {
  MessageFlags,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildMember,
  type InteractionEditReplyOptions,
  type InteractionReplyOptions,
  type Message,
  type Role,
  type TextBasedChannel,
  type User,
} from 'discord.js';
import {
  toMessageEditOptions,
  toMessageOptions,
  type CommandContext,
  type CommandOptionsAccessor,
  type ReplyPayload,
} from './command.js';
import type { ParsedOptionValue } from './prefixParser.js';

function toInteractionReplyOptions(payload: ReplyPayload | string): InteractionReplyOptions {
  if (typeof payload === 'string') return { content: payload };
  const out: InteractionReplyOptions = {};
  if (payload.content !== undefined) out.content = payload.content;
  if (payload.embeds !== undefined) out.embeds = payload.embeds;
  if (payload.components !== undefined) out.components = payload.components;
  if (payload.files !== undefined) out.files = payload.files;
  if (payload.allowedMentions !== undefined) out.allowedMentions = payload.allowedMentions;
  if (payload.ephemeral) out.flags = MessageFlags.Ephemeral;
  return out;
}

function toInteractionEditOptions(payload: ReplyPayload | string): InteractionEditReplyOptions {
  if (typeof payload === 'string') return { content: payload };
  const out: InteractionEditReplyOptions = {};
  if (payload.content !== undefined) out.content = payload.content;
  if (payload.embeds !== undefined) out.embeds = payload.embeds;
  if (payload.components !== undefined) out.components = payload.components;
  if (payload.files !== undefined) out.files = payload.files;
  if (payload.allowedMentions !== undefined) out.allowedMentions = payload.allowedMentions;
  return out;
}

export function createSlashContext(interaction: ChatInputCommandInteraction): CommandContext {
  const options: CommandOptionsAccessor = {
    getSubcommand: (required = false) => interaction.options.getSubcommand(required),
    getString: (name, required = false) => interaction.options.getString(name, required),
    getInteger: (name, required = false) => interaction.options.getInteger(name, required),
    getNumber: (name, required = false) => interaction.options.getNumber(name, required),
    getBoolean: (name, required = false) => interaction.options.getBoolean(name, required),
    getUser: (name, required = false) => interaction.options.getUser(name, required),
    getRole: (name, required = false) => {
      const role = interaction.options.getRole(name, required);
      if (!role || !interaction.guild) return null;
      return interaction.guild.roles.cache.get(role.id) ?? (role as Role);
    },
    getChannel: (name, required = false) => {
      const ch = interaction.options.getChannel(name, required);
      if (!ch || !interaction.guild) return null;
      const full = interaction.guild.channels.cache.get(ch.id);
      return full && full.isTextBased() ? full : (ch as TextBasedChannel);
    },
  };

  return {
    isSlash: true,
    user: interaction.user,
    member: (interaction.member as GuildMember | null) ?? null,
    guild: interaction.guild,
    channel: interaction.channel,
    options,
    interaction,
    async reply(payload) {
      const opts = toInteractionReplyOptions(payload);
      if (interaction.replied || interaction.deferred) {
        return await interaction.editReply(toInteractionEditOptions(payload));
      }
      const response = await interaction.reply({ ...opts, withResponse: true });
      return response.resource?.message ?? undefined;
    },
    async editReply(payload) {
      return await interaction.editReply(toInteractionEditOptions(payload));
    },
    async followUp(payload) {
      return await interaction.followUp(toInteractionReplyOptions(payload));
    },
    async defer(ephemeral = false) {
      if (!interaction.deferred && !interaction.replied) {
        await interaction.deferReply(ephemeral ? { flags: MessageFlags.Ephemeral } : undefined);
      }
    },
  };
}

export interface PrefixResolvedEntities {
  users: Map<string, User>;
  roles: Map<string, Role>;
  channels: Map<string, TextBasedChannel>;
}

export function createPrefixContext(
  message: Message,
  subcommand: string | null,
  rawValues: Map<string, ParsedOptionValue>,
  entities: PrefixResolvedEntities,
  guild: Guild | null,
  member: GuildMember | null,
): CommandContext {
  let lastReply: Message | null = null;

  const options: CommandOptionsAccessor = {
    getSubcommand: () => subcommand,
    getString: (name) => {
      const v = rawValues.get(name);
      return typeof v === 'string' ? v : null;
    },
    getInteger: (name) => {
      const v = rawValues.get(name);
      return typeof v === 'number' && Number.isInteger(v) ? v : null;
    },
    getNumber: (name) => {
      const v = rawValues.get(name);
      return typeof v === 'number' ? v : null;
    },
    getBoolean: (name) => {
      const v = rawValues.get(name);
      return typeof v === 'boolean' ? v : null;
    },
    getUser: (name) => {
      const v = rawValues.get(name);
      if (typeof v !== 'string') return null;
      return entities.users.get(v) ?? null;
    },
    getRole: (name) => {
      const v = rawValues.get(name);
      if (typeof v !== 'string') return null;
      return entities.roles.get(v) ?? null;
    },
    getChannel: (name) => {
      const v = rawValues.get(name);
      if (typeof v !== 'string') return null;
      return entities.channels.get(v) ?? null;
    },
  };

  return {
    isSlash: false,
    user: message.author,
    member,
    guild,
    channel: message.channel,
    options,
    message,
    async reply(payload) {
      const sent = await message.reply(toMessageOptions(payload));
      lastReply = sent;
      return sent;
    },
    async editReply(payload) {
      if (lastReply) {
        return await lastReply.edit(toMessageEditOptions(payload));
      }
      const sent = await message.reply(toMessageOptions(payload));
      lastReply = sent;
      return sent;
    },
    async followUp(payload) {
      return await message.reply(toMessageOptions(payload));
    },
    async defer() {
      if ('sendTyping' in message.channel && typeof message.channel.sendTyping === 'function') {
        await message.channel.sendTyping();
      }
    },
  };
}
