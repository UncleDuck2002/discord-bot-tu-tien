import type {
  ChannelType,
  ChatInputCommandInteraction,
  Guild,
  GuildMember,
  InteractionReplyOptions,
  Message,
  MessageCreateOptions,
  MessageEditOptions,
  Role,
  SlashCommandOptionsOnlyBuilder,
  SlashCommandSubcommandBuilder,
  TextBasedChannel,
  User,
} from 'discord.js';
import { InteractionContextType, SlashCommandBuilder } from 'discord.js';

export type CommandCategory =
  | 'utility'
  | 'reminders'
  | 'polls'
  | 'leveling'
  | 'economy'
  | 'shop'
  | 'games'
  | 'rolePanels'
  | 'config'
  | 'admin'
  | 'adminCultivation'
  | 'adminEconomy'
  | 'adminGames';

export type CommandOptionType =
  | 'string'
  | 'integer'
  | 'number'
  | 'boolean'
  | 'user'
  | 'role'
  | 'channel';

export interface CommandChoice<T extends string | number = string | number> {
  name: string;
  value: T;
}

export interface CommandOptionDef {
  name: string;
  description: string;
  type: CommandOptionType;
  required?: boolean;
  choices?: readonly CommandChoice[];
  minValue?: number;
  maxValue?: number;
  channelTypes?: readonly ChannelType[];
}

export interface SubcommandDef {
  name: string;
  description: string;
  options?: readonly CommandOptionDef[];
  ownerOnly?: boolean;
  adminOnly?: boolean;
}

export interface CommandOptionsAccessor {
  getSubcommand(required?: boolean): string | null;
  getString(name: string, required?: boolean): string | null;
  getInteger(name: string, required?: boolean): number | null;
  getNumber(name: string, required?: boolean): number | null;
  getBoolean(name: string, required?: boolean): boolean | null;
  getUser(name: string, required?: boolean): User | null;
  getRole(name: string, required?: boolean): Role | null;
  getChannel(name: string, required?: boolean): TextBasedChannel | null;
}

export interface ReplyPayload {
  content?: string;
  embeds?: InteractionReplyOptions['embeds'];
  components?: InteractionReplyOptions['components'];
  files?: InteractionReplyOptions['files'];
  ephemeral?: boolean;
  allowedMentions?: InteractionReplyOptions['allowedMentions'];
}

export interface CommandContext {
  readonly isSlash: boolean;
  readonly user: User;
  readonly member: GuildMember | null;
  readonly guild: Guild | null;
  readonly channel: TextBasedChannel | null;
  readonly options: CommandOptionsAccessor;
  readonly interaction?: ChatInputCommandInteraction;
  readonly message?: Message;
  reply(payload: ReplyPayload | string): Promise<Message | void>;
  editReply(payload: ReplyPayload | string): Promise<Message | void>;
  followUp(payload: ReplyPayload | string): Promise<Message | void>;
  defer(ephemeral?: boolean): Promise<void>;
}

export interface CommandDef {
  name: string;
  description: string;
  category: CommandCategory;
  options?: readonly CommandOptionDef[];
  subcommands?: readonly SubcommandDef[];
  aliases?: readonly string[];
  adminOnly?: boolean;
  ownerOnly?: boolean;
  dmAllowed?: boolean;
  cooldownSec?: number;
  execute(ctx: CommandContext): Promise<void>;
}

export function defineCommand(def: CommandDef): CommandDef {
  return def;
}

export function toMessageOptions(payload: ReplyPayload | string): MessageCreateOptions {
  if (typeof payload === 'string') return { content: payload };
  const out: MessageCreateOptions = {};
  if (payload.content !== undefined) out.content = payload.content;
  if (payload.embeds !== undefined) out.embeds = payload.embeds;
  if (payload.components !== undefined) out.components = payload.components;
  if (payload.files !== undefined) out.files = payload.files;
  if (payload.allowedMentions !== undefined) out.allowedMentions = payload.allowedMentions;
  return out;
}

export function toMessageEditOptions(payload: ReplyPayload | string): MessageEditOptions {
  if (typeof payload === 'string') return { content: payload };
  const out: MessageEditOptions = {};
  if (payload.content !== undefined) out.content = payload.content;
  if (payload.embeds !== undefined) out.embeds = payload.embeds;
  if (payload.components !== undefined) out.components = payload.components;
  if (payload.files !== undefined) out.files = payload.files;
  if (payload.allowedMentions !== undefined) out.allowedMentions = payload.allowedMentions;
  return out;
}

function applyOptionToBuilder(
  builder: SlashCommandBuilder | SlashCommandOptionsOnlyBuilder | SlashCommandSubcommandBuilder,
  opt: CommandOptionDef,
): void {
  const required = Boolean(opt.required);
  switch (opt.type) {
    case 'string':
      builder.addStringOption((o) => {
        o.setName(opt.name).setDescription(opt.description).setRequired(required);
        if (opt.choices) {
          o.addChoices(
            ...(opt.choices as readonly CommandChoice<string>[]).map((c) => ({
              name: c.name,
              value: String(c.value),
            })),
          );
        }
        return o;
      });
      break;
    case 'integer':
      builder.addIntegerOption((o) => {
        o.setName(opt.name).setDescription(opt.description).setRequired(required);
        if (opt.minValue !== undefined) o.setMinValue(opt.minValue);
        if (opt.maxValue !== undefined) o.setMaxValue(opt.maxValue);
        if (opt.choices) {
          o.addChoices(
            ...(opt.choices as readonly CommandChoice<number>[]).map((c) => ({
              name: c.name,
              value: Number(c.value),
            })),
          );
        }
        return o;
      });
      break;
    case 'number':
      builder.addNumberOption((o) => {
        o.setName(opt.name).setDescription(opt.description).setRequired(required);
        if (opt.minValue !== undefined) o.setMinValue(opt.minValue);
        if (opt.maxValue !== undefined) o.setMaxValue(opt.maxValue);
        return o;
      });
      break;
    case 'boolean':
      builder.addBooleanOption((o) =>
        o.setName(opt.name).setDescription(opt.description).setRequired(required),
      );
      break;
    case 'user':
      builder.addUserOption((o) =>
        o.setName(opt.name).setDescription(opt.description).setRequired(required),
      );
      break;
    case 'role':
      builder.addRoleOption((o) =>
        o.setName(opt.name).setDescription(opt.description).setRequired(required),
      );
      break;
    case 'channel':
      builder.addChannelOption((o) => {
        o.setName(opt.name).setDescription(opt.description).setRequired(required);
        if (opt.channelTypes && opt.channelTypes.length > 0) {
          o.addChannelTypes(
            ...(opt.channelTypes as readonly (
              | ChannelType.GuildText
              | ChannelType.GuildVoice
              | ChannelType.GuildAnnouncement
              | ChannelType.PublicThread
              | ChannelType.PrivateThread
              | ChannelType.AnnouncementThread
              | ChannelType.GuildStageVoice
              | ChannelType.GuildCategory
              | ChannelType.GuildForum
              | ChannelType.GuildMedia
            )[]),
          );
        }
        return o;
      });
      break;
  }
}

/**
 * Convert a unified CommandDef into a Discord SlashCommandBuilder JSON payload.
 * Intentionally does NOT set default_member_permissions so custom OWNER_ID + AdminRole
 * rules stay authoritative.
 */
export function buildSlashCommandJSON(
  cmd: CommandDef,
  options?: { dmOnly?: boolean },
): ReturnType<SlashCommandBuilder['toJSON']> {
  const builder = new SlashCommandBuilder().setName(cmd.name).setDescription(cmd.description);

  if (options?.dmOnly) {
    builder.setContexts(InteractionContextType.BotDM);
  }

  if (cmd.subcommands && cmd.subcommands.length > 0) {
    for (const sub of cmd.subcommands) {
      builder.addSubcommand((subBuilder) => {
        subBuilder.setName(sub.name).setDescription(sub.description);
        for (const opt of sub.options ?? []) {
          applyOptionToBuilder(subBuilder, opt);
        }
        return subBuilder;
      });
    }
  } else if (cmd.options) {
    for (const opt of cmd.options) {
      applyOptionToBuilder(builder, opt);
    }
  }

  return builder.toJSON();
}
