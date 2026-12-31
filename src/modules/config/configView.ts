import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type AnySelectMenuInteraction,
} from 'discord.js';
import type { CommandContext } from '../../core/command.js';
import { componentRouter } from '../../core/componentRouter.js';
import { getAdminRoleIds, isBotAdmin } from '../../core/permissions.js';
import { getGuildConfig } from '../../db/configService.js';
import { prisma, usingD1 } from '../../db/prisma.js';
import { vi } from '../../i18n/vi.js';
import { formatNumber as num, truncate } from '../../utils/format.js';

const groups = [
  ['general', '⚙️', 'Cài đặt chung và phân quyền'],
  ['notifications', '📢', 'Kênh và thông báo'],
  ['xp', '✨', 'Tu vi, XP và bế quan'],
  ['breakthrough', '⚡', 'Đột phá, thiên kiếp và hộ pháp'],
  ['economy', '💰', 'Kinh tế và cướp đoạt'],
  ['games', '🎮', 'Mini-game'],
] as const;

const on = (enabled: boolean) => (enabled ? 'Bật' : 'Tắt');
const pct = (rate: number) => num(rate * 100) + '%';
const range = (min: number, max: number) => num(min) + '–' + num(max);
const target = ({ type, targetId }: { type: string; targetId: string }) =>
  type === 'ROLE' ? `<@&${targetId}>` : `<#${targetId}>`;
function list(items: string[]) {
  if (!items.length) return 'Chưa có';
  const visible = items.slice(0, 20);
  return (
    visible.join(' · ') +
    (visible.length < items.length ? `\n… và ${items.length - visible.length} mục khác` : '')
  );
}

async function panel(key = 'general') {
  const [page, icon, label] = groups.find(([id]) => id === key) ?? groups[0];
  const c = await getGuildConfig();
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`${icon} ${label}`)
    .setFooter({ text: 'Cài đặt server • Chỉ xem • Chọn nhóm bên dưới' });
  function field(name: string, ...lines: string[]) {
    embed.addFields({ name, value: truncate(lines.join('\n'), 1024) });
  }
  switch (page) {
    case 'general': {
      const roles = await getAdminRoleIds();
      field(
        'Bot',
        `Tiền tố lệnh · \`${c.prefix}\``,
        `Múi giờ · ${c.timezone}`,
        `Tiền tệ · ${truncate(c.currencyEmoji, 100)} ${truncate(c.currencyName, 200)}`,
      );
      field(
        'Quyền quản trị bot',
        'Chủ bot luôn có quyền.',
        'Role được cấp quyền · ' + list([...roles].map((id) => `<@&${id}>`)),
      );
      field(
        'Lưu trữ',
        usingD1
          ? 'Cloudflare D1 • Sao lưu qua Cloudflare'
          : `SQLite • Giữ ${c.backupRetention} bản sao lưu`,
        ...(!usingD1 && c.lastBackupAt
          ? [`Sao lưu gần nhất · <t:${Math.floor(c.lastBackupAt.getTime() / 1000)}:R>`]
          : []),
      );
      break;
    }
    case 'notifications':
      field(
        'Kênh nhận tin',
        'Log lỗi · ' + (c.logChannelId ? `<#${c.logChannelId}>` : 'Chưa đặt'),
        'Thiên Đạo · ' +
          (c.levelUpChannelId ? `<#${c.levelUpChannelId}>` : 'Kênh phát sinh nếu có'),
        'Đột phá và thiên kiếp · ' +
          (c.breakthroughChannelId ? `<#${c.breakthroughChannelId}>` : 'Theo Thiên Đạo'),
      );
      field(
        'Thông báo tu luyện',
        `Lên tiểu cảnh · ${on(c.notifyStageUp)} (từ cấp ${c.notifyStageUpMinLevel})`,
        'Bình cảnh · ' + on(c.notifyBottleneck),
        'Đột phá thành công · ' + on(c.notifyBreakthroughSuccess),
        'Đột phá thất bại · ' + on(c.notifyBreakthroughFail),
        'Thiên kiếp · ' + on(c.notifyTribulation),
        'Nhắn riêng khi kết thúc bế quan · ' + on(c.notifySeclusionDm),
        'Nhắc tên thành viên · ' + on(c.notifyMentionUser),
      );
      break;
    case 'xp': {
      const [excluded, multipliers] = await Promise.all([
        prisma.xpExclusion.findMany(),
        prisma.xpMultiplier.findMany(),
      ]);
      field(
        'Tu vi · ' + on(c.xpEnabled),
        `Công thức · ${c.xpCurvePreset.toUpperCase()} • Bình cảnh nhận ${pct(c.bottleneckXpRate)} XP`,
        `Tin nhắn · ${range(c.messageXpMin, c.messageXpMax)} XP mỗi ${c.messageXpCooldown} giây`,
        `Voice · ${on(c.voiceXpEnabled)} • ${c.voiceXpPerMinute} XP/phút • ${c.voiceCountMuted ? 'Tính' : 'Bỏ qua'} khi tắt mic`,
        `Thưởng lên tiểu cảnh · ${num(c.stageUpMoneyReward)} × cấp mới`,
      );
      field(
        'Bế quan',
        `${num(c.seclusionXpPerHour)} XP/giờ • ${range(c.seclusionMinHours, c.seclusionMaxHours)} giờ`,
        'Thoát sớm giữ lại ' + pct(c.seclusionEarlyExitRatio),
      );
      field('Không nhận XP', list(excluded.map(target)));
      field(
        'Hệ số XP · ' + (c.xpMultiplierMode === 'stack' ? 'Cộng dồn' : 'Cao nhất'),
        list(multipliers.map((m) => target(m) + ' ×' + num(m.multiplier))),
      );
      break;
    }
    case 'breakthrough':
      field(
        'Đột phá',
        `Thưởng · ${num(c.breakthroughMoneyReward)} × thứ tự cảnh giới`,
        `Thất bại · Mất ${pct(c.breakthroughFailXpLossMin)}–${pct(c.breakthroughFailXpLossMax)} XP • Dưỡng thương ${num(c.injuryCooldownSec)} giây`,
        `Mỗi lần thất bại cộng ${pct(c.pityStep)} tỉ lệ thành công, tối đa ${pct(c.pityMax)}`,
        `Thất bại nặng · ${pct(c.severeFailChance)} • Tụt ${range(c.severeFailLevelLossMin, c.severeFailLevelLossMax)} cấp`,
      );
      field(
        'Thiên kiếp',
        `Biến cố · ${pct(c.randomEventChance)} • Thiên kiếp ngẫu nhiên · ${pct(c.randomTribulationChance)}`,
        `Tỉ lệ cơ bản mỗi đạo lôi · ${pct(c.tribulationBoltBaseRate)} • Thưởng ×${num(c.tribulationRewardMultiplier)}`,
      );
      field(
        'Hộ pháp',
        `Chờ ${c.protectorWindowSec} giây • Tối đa ${c.protectorMaxCount} người`,
        `Tăng ${pct(c.protectorBonusMin)}–${pct(c.protectorBonusMax)} • Hệ số cảnh giới ×${num(c.protectorHigherRealmFactor)}`,
        `Thưởng ${num(c.protectorXpReward)} XP • Hồi ${num(c.protectorCooldownSec)} giây`,
      );
      break;
    case 'economy':
      field(
        'Thu nhập · ' + truncate(c.currencyName, 100),
        `Điểm danh ngày · ${num(c.dailyBaseAmount)} (+${num(c.dailyStreakBonus)}/ngày, tối đa ${c.dailyStreakMax} ngày)`,
        `Điểm danh tuần · ${num(c.weeklyBaseAmount)} (+${num(c.weeklyStreakBonus)}/tuần, tối đa ${c.weeklyStreakMax} tuần)`,
        `Nhiệm vụ · ${range(c.workMinAmount, c.workMaxAmount)} • Hồi ${num(c.workCooldownSec)} giây`,
      );
      field(
        'Cướp đoạt',
        `Thành công · ${pct(c.robSuccessRate)} (±${pct(c.robRealmStep)}/bậc cảnh giới)`,
        `Cướp ${pct(c.robStealMinPct)}–${pct(c.robStealMaxPct)} • Phạt ${pct(c.robFailPenaltyMinPct)}–${pct(c.robFailPenaltyMaxPct)}`,
        `Ví mục tiêu tối thiểu · ${num(c.robMinTargetWallet)} • Bế quan ×${num(c.robSecludedMultiplier)}`,
        `Hồi ${num(c.robCooldownSec)} giây`,
      );
      break;
    case 'games':
      field('Giới hạn cược', range(c.betMin, c.betMax) + ' ' + truncate(c.currencyName, 100));
      field(
        'Phần thưởng',
        'Vấn đạo · ' + num(c.triviaReward),
        'Đoán số · ' + num(c.guessNumberReward),
      );
      break;
  }
  const menu = new StringSelectMenuBuilder()
    .setCustomId('configview:group')
    .setPlaceholder('Chọn nhóm cài đặt')
    .addOptions(
      groups.map(([value, emoji, label]) => ({ value, emoji, label, default: value === page })),
    );
  return {
    embeds: [embed],
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
    allowedMentions: { parse: [] },
  };
}

export async function showConfig(ctx: CommandContext) {
  if (ctx.isSlash) {
    await ctx.defer(true);
    await ctx.editReply(await panel());
    return;
  }
  const button = new ButtonBuilder()
    .setCustomId('configview:open')
    .setStyle(ButtonStyle.Secondary)
    .setLabel('Xem cài đặt');
  await ctx.reply({ components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)] });
}

async function allowed(i: ButtonInteraction | AnySelectMenuInteraction) {
  if (i.inCachedGuild() && (await isBotAdmin(i.user.id, i.member))) return true;
  await i.reply({ content: vi.common.adminOnly, flags: MessageFlags.Ephemeral });
  return false;
}

export function registerConfigViewComponents() {
  componentRouter.registerButton('configview', async (i) => {
    if (!(await allowed(i))) return;
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    await i.editReply(await panel());
  });
  componentRouter.registerSelect('configview', async (i) => {
    if (!i.isStringSelectMenu() || !(await allowed(i))) return;
    await i.deferUpdate();
    await i.editReply(await panel(i.values[0]));
  });
}
