import { ChannelType, EmbedBuilder } from 'discord.js';
import { defineCommand } from '../../core/command.js';
import { getGuildConfig, updateGuildConfig } from '../../db/configService.js';
import { vi } from '../../i18n/vi.js';
import { formatNumber } from '../../utils/format.js';

export const configCommand = defineCommand({
  name: 'config',
  description: 'Xem và thay đổi cấu hình runtime của bot',
  category: 'config',
  adminOnly: true,
  subcommands: [
    {
      name: 'view',
      description: 'Xem toàn bộ cấu hình hiện tại',
    },
    {
      name: 'prefix',
      description: 'Đổi prefix cho lệnh văn bản',
      options: [
        {
          name: 'value',
          description: 'Prefix mới (1-5 ký tự, không có khoảng trắng)',
          type: 'string',
          required: true,
        },
      ],
    },
    {
      name: 'logchannel',
      description: 'Đặt hoặc tắt kênh log lỗi nghiêm trọng',
      options: [
        {
          name: 'channel',
          description: 'Kênh log (để trống để tắt)',
          type: 'channel',
          channelTypes: [ChannelType.GuildText, ChannelType.GuildAnnouncement],
        },
      ],
    },
    {
      name: 'currency',
      description: 'Đổi tên và emoji đơn vị tiền tệ',
      options: [
        {
          name: 'name',
          description: 'Tên tiền tệ (vd: xu)',
          type: 'string',
          required: true,
        },
        {
          name: 'emoji',
          description: 'Emoji tiền tệ (vd: 🪙)',
          type: 'string',
          required: true,
        },
      ],
    },
  ],
  async execute(ctx) {
    const sub = ctx.options.getSubcommand(true);

    if (sub === 'view') {
      const cfg = await getGuildConfig();
      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(vi.config.title)
        .addFields(
          {
            name: vi.config.fields.general,
            value: [
              `Prefix: \`${cfg.prefix}\``,
              `Kênh log lỗi: ${cfg.logChannelId ? `<#${cfg.logChannelId}>` : vi.common.none}`,
              `Múi giờ: \`${cfg.timezone}\``,
            ].join('\n'),
            inline: true,
          },
          {
            name: vi.config.fields.currency,
            value: `${cfg.currencyEmoji} **${cfg.currencyName}**`,
            inline: true,
          },
          {
            name: vi.config.fields.leveling,
            value: [
              `Bật XP: ${cfg.xpEnabled ? vi.common.yes : vi.common.no}`,
              `Chat: **${cfg.messageXpMin}–${cfg.messageXpMax}** XP / ${cfg.messageXpCooldown}s`,
              `Voice: **${cfg.voiceXpPerMinute}** XP/phút (${cfg.voiceXpEnabled ? 'bật' : 'tắt'})`,
              `Kết hợp hệ số: **${cfg.xpMultiplierMode === 'stack' ? 'Cộng dồn' : 'Cao nhất'}**`,
              `Kênh lên cấp: ${cfg.levelUpChannelId ? `<#${cfg.levelUpChannelId}>` : 'Kênh vừa chat'}`,
              `Thưởng lên cấp: **${formatNumber(cfg.levelUpMoneyReward)}** × level`,
            ].join('\n'),
            inline: false,
          },
          {
            name: vi.config.fields.economy,
            value: [
              `Daily: ${formatNumber(cfg.dailyBaseAmount)} (+${formatNumber(cfg.dailyStreakBonus)}/streak, tối đa ${cfg.dailyStreakMax})`,
              `Weekly: ${formatNumber(cfg.weeklyBaseAmount)} (+${formatNumber(cfg.weeklyStreakBonus)}/streak, tối đa ${cfg.weeklyStreakMax})`,
              `Work: ${formatNumber(cfg.workMinAmount)}–${formatNumber(cfg.workMaxAmount)} (cooldown ${cfg.workCooldownSec}s)`,
            ].join('\n'),
            inline: true,
          },
          {
            name: vi.config.fields.rob,
            value: [
              `Tỉ lệ: **${Math.round(cfg.robSuccessRate * 100)}%**`,
              `Cướp: ${Math.round(cfg.robStealMinPct * 100)}–${Math.round(cfg.robStealMaxPct * 100)}%`,
              `Phạt: ${Math.round(cfg.robFailPenaltyMinPct * 100)}–${Math.round(cfg.robFailPenaltyMaxPct * 100)}%`,
              `Ví nạn nhân ≥ ${formatNumber(cfg.robMinTargetWallet)}`,
              `Cooldown: ${cfg.robCooldownSec}s`,
            ].join('\n'),
            inline: true,
          },
          {
            name: vi.config.fields.games,
            value: [
              `Cược: **${formatNumber(cfg.betMin)}–${formatNumber(cfg.betMax)}**`,
              `Thưởng đố vui: **${formatNumber(cfg.triviaReward)}**`,
              `Thưởng đoán số: **${formatNumber(cfg.guessNumberReward)}**`,
            ].join('\n'),
            inline: false,
          },
        )
        .setTimestamp();

      await ctx.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    if (sub === 'prefix') {
      const value = ctx.options.getString('value', true)?.trim() ?? '';
      if (value.length < 1 || value.length > 5 || /\s/.test(value)) {
        await ctx.reply({ content: vi.config.prefixInvalid, ephemeral: true });
        return;
      }
      await updateGuildConfig({ prefix: value });
      await ctx.reply({ content: vi.config.prefixUpdated(value), ephemeral: true });
      return;
    }

    if (sub === 'logchannel') {
      const channel = ctx.options.getChannel('channel', false);
      if (!channel) {
        await updateGuildConfig({ logChannelId: null });
        await ctx.reply({ content: vi.config.logChannelCleared, ephemeral: true });
        return;
      }
      await updateGuildConfig({ logChannelId: channel.id });
      await ctx.reply({ content: vi.config.logChannelUpdated(channel.id), ephemeral: true });
      return;
    }

    if (sub === 'currency') {
      const name = ctx.options.getString('name', true)?.trim() ?? '';
      const emoji = ctx.options.getString('emoji', true)?.trim() ?? '';
      if (!name || name.length > 20 || !emoji || emoji.length > 64) {
        await ctx.reply({ content: vi.config.invalidRange, ephemeral: true });
        return;
      }
      await updateGuildConfig({ currencyName: name, currencyEmoji: emoji });
      await ctx.reply({ content: vi.config.currencyUpdated(emoji, name), ephemeral: true });
    }
  },
});
