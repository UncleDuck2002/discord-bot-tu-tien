import { ChannelType, EmbedBuilder } from 'discord.js';
import type { GuildConfig } from '@prisma/client';
import { defineCommand } from '../../core/command.js';
import { getGuildConfig, updateGuildConfig } from '../../db/configService.js';
import { vi } from '../../i18n/vi.js';
import { formatNumber } from '../../utils/format.js';
import {
  DOTPHA_CONFIG_KEYS,
  ECONOMY_CONFIG_KEYS,
  parseConfigValue,
  TUVI_CONFIG_KEYS,
} from './configKeys.js';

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
      name: 'thiendao',
      description: 'Đặt hoặc tắt kênh Thiên Đạo (thông báo lên cảnh giới/đột phá/thiên kiếp)',
      options: [
        {
          name: 'channel',
          description: 'Kênh Thiên Đạo (để trống để gửi tại kênh vừa chat)',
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
          description: 'Tên tiền tệ (vd: Linh thạch)',
          type: 'string',
          required: true,
        },
        {
          name: 'emoji',
          description: 'Emoji tiền tệ (vd: 💎)',
          type: 'string',
          required: true,
        },
      ],
    },
    {
      name: 'tuvi',
      description: 'Chỉnh thông số tu vi và bế quan',
      options: [
        {
          name: 'key',
          description: 'Thông số cần chỉnh',
          type: 'string',
          required: true,
          choices: TUVI_CONFIG_KEYS.map((k) => ({ name: k.label, value: String(k.key) })),
        },
        {
          name: 'value',
          description: 'Giá trị mới',
          type: 'string',
          required: true,
        },
      ],
    },
    {
      name: 'dotpha',
      description: 'Chỉnh thông số đột phá, thiên kiếp và hộ pháp',
      options: [
        {
          name: 'key',
          description: 'Thông số cần chỉnh',
          type: 'string',
          required: true,
          choices: DOTPHA_CONFIG_KEYS.map((k) => ({ name: k.label, value: String(k.key) })),
        },
        {
          name: 'value',
          description: 'Giá trị mới',
          type: 'string',
          required: true,
        },
      ],
    },
    {
      name: 'kinhte',
      description: 'Chỉnh thông số kinh tế, cướp đoạt và mini-game',
      options: [
        {
          name: 'key',
          description: 'Thông số cần chỉnh',
          type: 'string',
          required: true,
          choices: ECONOMY_CONFIG_KEYS.map((k) => ({ name: k.label, value: String(k.key) })),
        },
        {
          name: 'value',
          description: 'Giá trị mới',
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
              `Kênh Thiên Đạo: ${cfg.levelUpChannelId ? `<#${cfg.levelUpChannelId}>` : 'Kênh vừa chat'}`,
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
              `Bật tu vi: ${cfg.xpEnabled ? vi.common.yes : vi.common.no}`,
              `Chat: **${cfg.messageXpMin}–${cfg.messageXpMax}** / ${cfg.messageXpCooldown}s`,
              `Voice: **${cfg.voiceXpPerMinute}**/phút (${cfg.voiceXpEnabled ? 'bật' : 'tắt'}, tính mute: ${cfg.voiceCountMuted ? 'có' : 'không'})`,
              `Kết hợp hệ số: **${cfg.xpMultiplierMode === 'stack' ? 'Cộng dồn' : 'Cao nhất'}**`,
              `Thưởng lên tiểu cảnh: **${formatNumber(cfg.stageUpMoneyReward)}** × cấp`,
              `Bế quan: **${formatNumber(cfg.seclusionXpPerHour)}**/giờ (${cfg.seclusionMinHours}–${cfg.seclusionMaxHours}h, giữ khi thoát sớm: ${Math.round(cfg.seclusionEarlyExitRatio * 100)}%)`,
            ].join('\n'),
            inline: false,
          },
          {
            name: 'Đột phá & Thiên kiếp & Hộ pháp',
            value: [
              `Thưởng đột phá: **${formatNumber(cfg.breakthroughMoneyReward)}** × thứ tự (×${cfg.tribulationRewardMultiplier} nếu độ kiếp)`,
              `Mất tu vi khi bại: ${Math.round(cfg.breakthroughFailXpLossMin * 100)}–${Math.round(cfg.breakthroughFailXpLossMax * 100)}% • Dưỡng thương: ${cfg.injuryCooldownSec}s`,
              `Cộng tỉ lệ bại: +${Math.round(cfg.pityStep * 100)}% (trần +${Math.round(cfg.pityMax * 100)}%) • Nặng: ${Math.round(cfg.severeFailChance * 100)}%`,
              `Biến cố: ${Math.round(cfg.randomEventChance * 100)}% • Thiên kiếp ngẫu nhiên: ${Math.round(cfg.randomTribulationChance * 100)}% (cơ bản/đạo: ${Math.round(cfg.tribulationBoltBaseRate * 100)}%)`,
              `Hộ pháp: chờ ${cfg.protectorWindowSec}s, tối đa ${cfg.protectorMaxCount}, +${Math.round(cfg.protectorBonusMin * 100)}–${Math.round(cfg.protectorBonusMax * 100)}% (×${cfg.protectorHigherRealmFactor} nếu ≥ cảnh giới), thưởng ${cfg.protectorXpReward} tu vi, cooldown ${cfg.protectorCooldownSec}s`,
            ].join('\n'),
            inline: false,
          },
          {
            name: vi.config.fields.economy,
            value: [
              `Điểm danh: ${formatNumber(cfg.dailyBaseAmount)} (+${formatNumber(cfg.dailyStreakBonus)}/streak, tối đa ${cfg.dailyStreakMax})`,
              `Tuần: ${formatNumber(cfg.weeklyBaseAmount)} (+${formatNumber(cfg.weeklyStreakBonus)}/streak, tối đa ${cfg.weeklyStreakMax})`,
              `Nhiệm vụ: ${formatNumber(cfg.workMinAmount)}–${formatNumber(cfg.workMaxAmount)} (${cfg.workCooldownSec}s)`,
            ].join('\n'),
            inline: true,
          },
          {
            name: vi.config.fields.rob,
            value: [
              `Tỉ lệ: **${Math.round(cfg.robSuccessRate * 100)}%** (±${Math.round(cfg.robRealmStep * 100)}%/bậc cảnh giới)`,
              `Cướp: ${Math.round(cfg.robStealMinPct * 100)}–${Math.round(cfg.robStealMaxPct * 100)}% • Phạt: ${Math.round(cfg.robFailPenaltyMinPct * 100)}–${Math.round(cfg.robFailPenaltyMaxPct * 100)}%`,
              `Ví nạn nhân ≥ ${formatNumber(cfg.robMinTargetWallet)} • Bế quan: ×${cfg.robSecludedMultiplier}`,
              `Cooldown: ${cfg.robCooldownSec}s`,
            ].join('\n'),
            inline: true,
          },
          {
            name: vi.config.fields.games,
            value: [
              `Cược: **${formatNumber(cfg.betMin)}–${formatNumber(cfg.betMax)}**`,
              `Thưởng vấn đạo: **${formatNumber(cfg.triviaReward)}** • Đoán số: **${formatNumber(cfg.guessNumberReward)}**`,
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

    if (sub === 'thiendao') {
      const channel = ctx.options.getChannel('channel', false);
      if (!channel) {
        await updateGuildConfig({ levelUpChannelId: null });
        await ctx.reply({ content: vi.config.levelUpChannelCleared, ephemeral: true });
        return;
      }
      await updateGuildConfig({ levelUpChannelId: channel.id });
      await ctx.reply({ content: vi.config.levelUpChannelUpdated(channel.id), ephemeral: true });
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
      return;
    }

    if (sub === 'tuvi' || sub === 'dotpha' || sub === 'kinhte') {
      const keyList =
        sub === 'tuvi'
          ? TUVI_CONFIG_KEYS
          : sub === 'dotpha'
            ? DOTPHA_CONFIG_KEYS
            : ECONOMY_CONFIG_KEYS;
      const keyRaw = ctx.options.getString('key', true) ?? '';
      const valueRaw = ctx.options.getString('value', true) ?? '';
      const def = keyList.find((k) => String(k.key) === keyRaw);
      if (!def) {
        await ctx.reply({
          content: `Khóa cấu hình \`${keyRaw}\` không hợp lệ.`,
          ephemeral: true,
        });
        return;
      }

      const parsed = parseConfigValue(def, valueRaw);
      if (!parsed.ok) {
        await ctx.reply({ content: parsed.error, ephemeral: true });
        return;
      }

      await updateGuildConfig({ [def.key]: parsed.value } as Partial<
        Omit<GuildConfig, 'id' | 'updatedAt'>
      >);
      await ctx.reply({
        content: vi.config.settingUpdated(`${def.label} (${String(def.key)})`, String(parsed.value)),
        ephemeral: true,
      });
    }
  },
});
