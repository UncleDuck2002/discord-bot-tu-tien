import { ChannelType, type Client } from 'discord.js';
import { getGuildConfig } from '../../../db/configService.js';
import { loadEnv } from '../../../env.js';
import { grantXp, type XpSource } from '../cultivationService.js';

export const voiceXpSource: XpSource = {
  id: 'voice',
  applyModifiers: true,
};

/**
 * Periodic task (every 60s) awarding voice cultivation XP to eligible members.
 * Skips AFK channel, bots, lone non-bot users, and muted/deafened users (unless configured).
 */
export async function processVoiceXpTick(client: Client): Promise<void> {
  const cfg = await getGuildConfig();
  if (!cfg.xpEnabled || !cfg.voiceXpEnabled || cfg.voiceXpPerMinute <= 0) return;

  const guild = client.guilds.cache.get(loadEnv().GUILD_ID);
  if (!guild) return;

  const afkId = guild.afkChannelId;

  for (const channel of guild.channels.cache.values()) {
    if (
      channel.type !== ChannelType.GuildVoice &&
      channel.type !== ChannelType.GuildStageVoice
    ) {
      continue;
    }
    if (afkId && channel.id === afkId) continue;

    const realMembers = Array.from(channel.members.values()).filter((m) => !m.user.bot);
    if (realMembers.length < 2) continue;

    for (const member of realMembers) {
      const vs = member.voice;
      const isMutedOrDeaf = Boolean(
        vs.selfMute || vs.selfDeaf || vs.serverMute || vs.serverDeaf,
      );
      if (!cfg.voiceCountMuted && isMutedOrDeaf) continue;

      await grantXp(member.id, cfg.voiceXpPerMinute, voiceXpSource, {
        guild,
        member,
        channelId: channel.id,
        parentChannelId: channel.parentId ?? null,
        incrementVoiceMinutes: 1,
      });
    }
  }
}
