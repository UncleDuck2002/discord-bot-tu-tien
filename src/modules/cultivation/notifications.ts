import type { GuildConfig } from '@prisma/client';
import type { EmbedBuilder, Guild, TextBasedChannel } from 'discord.js';
import { getGuildConfig } from '../../db/configService.js';
import { logger } from '../../logger.js';

/**
 * Cultivation announcement routing and per-event toggles.
 *
 * Each announcement kind can be switched off independently and routed to either
 * the Heavenly Dao channel, a dedicated breakthrough channel, or the channel
 * where the action happened.
 */
export type CultivationNotificationKind =
  | 'stageUp'
  | 'bottleneck'
  | 'breakthroughSuccess'
  | 'breakthroughFail'
  | 'tribulation';

export interface NotificationDecisionInput {
  kind: CultivationNotificationKind;
  /** Global level reached, used by the stage-up minimum level filter. */
  level?: number;
  config: Pick<
    GuildConfig,
    | 'notifyStageUp'
    | 'notifyStageUpMinLevel'
    | 'notifyBottleneck'
    | 'notifyBreakthroughSuccess'
    | 'notifyBreakthroughFail'
    | 'notifyTribulation'
  >;
}

/**
 * Decide whether a cultivation announcement should be published.
 * Pure function so it can be unit tested without Discord or the database.
 */
export function shouldAnnounce(input: NotificationDecisionInput): boolean {
  const { kind, config } = input;

  switch (kind) {
    case 'stageUp': {
      if (!config.notifyStageUp) return false;
      const minLevel = Math.max(0, config.notifyStageUpMinLevel);
      if (minLevel > 0 && (input.level ?? 0) < minLevel) return false;
      return true;
    }
    case 'bottleneck':
      return config.notifyBottleneck;
    case 'breakthroughSuccess':
      return config.notifyBreakthroughSuccess;
    case 'breakthroughFail':
      return config.notifyBreakthroughFail;
    case 'tribulation':
      return config.notifyTribulation;
  }
}

/** Which configured channel a given announcement kind prefers. */
export function resolveTargetChannelId(
  kind: CultivationNotificationKind,
  config: Pick<GuildConfig, 'levelUpChannelId' | 'breakthroughChannelId'>,
): string | null {
  const prefersBreakthroughChannel =
    kind === 'breakthroughSuccess' || kind === 'breakthroughFail' || kind === 'tribulation';

  if (prefersBreakthroughChannel && config.breakthroughChannelId) {
    return config.breakthroughChannelId;
  }
  return config.levelUpChannelId;
}

export interface AnnounceOptions {
  kind: CultivationNotificationKind;
  guild: Guild | null | undefined;
  /** Channel where the triggering action happened; used only when allowed. */
  fallbackChannel?: TextBasedChannel | null;
  /** When true, never fall back to the action channel (used by voice/seclusion sources). */
  requireConfiguredChannel?: boolean;
  embed: EmbedBuilder;
  /** Mention string prepended when `notifyMentionUser` is enabled. */
  mentionUserId?: string;
  level?: number;
}

/**
 * Publish a cultivation announcement honouring every notification setting.
 * Returns true when a message was actually sent.
 */
export async function announceCultivationEvent(options: AnnounceOptions): Promise<boolean> {
  const cfg = await getGuildConfig();

  if (!shouldAnnounce({ kind: options.kind, level: options.level, config: cfg })) {
    return false;
  }

  let target: TextBasedChannel | null = null;
  const targetChannelId = resolveTargetChannelId(options.kind, cfg);

  if (targetChannelId && options.guild) {
    const fetched = await options.guild.channels.fetch(targetChannelId).catch(() => null);
    if (fetched && fetched.isTextBased()) {
      target = fetched;
    }
  }

  if (!target && !options.requireConfiguredChannel && options.fallbackChannel) {
    target = options.fallbackChannel;
  }

  if (!target || !('send' in target)) return false;

  try {
    await target.send({
      content:
        cfg.notifyMentionUser && options.mentionUserId
          ? `<@${options.mentionUserId}>`
          : undefined,
      embeds: [options.embed],
      allowedMentions: cfg.notifyMentionUser
        ? { users: options.mentionUserId ? [options.mentionUserId] : [] }
        : { parse: [] },
    });
    return true;
  } catch (err) {
    logger.warn(
      { err, channelId: target.id, kind: options.kind },
      'Failed to send cultivation announcement',
    );
    return false;
  }
}
