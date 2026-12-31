import { ChannelType } from 'discord.js';
import type { GuildConfig } from '@prisma/client';
import { defineCommand } from '../../core/command.js';
import { updateGuildConfig } from '../../db/configService.js';
import { vi } from '../../i18n/vi.js';
import { showConfig } from './configView.js';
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
      description: 'Xem riêng cài đặt server theo nhóm',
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
      await showConfig(ctx);
      return;
    }

    if (sub === 'prefix') {
      const value = ctx.options.getString('value', true)?.trim() ?? '';
      if (value.length < 1 || value.length > 5 || /\s/.test(value)) {
        await ctx.reply({ content: vi.config.prefixInvalid, ephemeral: true });
        return;
      }
      await updateGuildConfig({ prefix: value }, ctx.user.id);
      await ctx.reply({ content: vi.config.prefixUpdated(value), ephemeral: true });
      return;
    }

    if (sub === 'logchannel') {
      const channel = ctx.options.getChannel('channel', false);
      if (!channel) {
        await updateGuildConfig({ logChannelId: null }, ctx.user.id);
        await ctx.reply({ content: vi.config.logChannelCleared, ephemeral: true });
        return;
      }
      await updateGuildConfig({ logChannelId: channel.id }, ctx.user.id);
      await ctx.reply({ content: vi.config.logChannelUpdated(channel.id), ephemeral: true });
      return;
    }

    if (sub === 'thiendao') {
      const channel = ctx.options.getChannel('channel', false);
      if (!channel) {
        await updateGuildConfig({ levelUpChannelId: null }, ctx.user.id);
        await ctx.reply({ content: vi.config.levelUpChannelCleared, ephemeral: true });
        return;
      }
      await updateGuildConfig({ levelUpChannelId: channel.id }, ctx.user.id);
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
      await updateGuildConfig({ currencyName: name, currencyEmoji: emoji }, ctx.user.id);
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

      await updateGuildConfig(
        { [def.key]: parsed.value } as Partial<Omit<GuildConfig, 'id' | 'updatedAt'>>,
        ctx.user.id,
      );
      await ctx.reply({
        content: vi.config.settingUpdated(
          `${def.label} (${String(def.key)})`,
          String(parsed.value),
        ),
        ephemeral: true,
      });
    }
  },
});
