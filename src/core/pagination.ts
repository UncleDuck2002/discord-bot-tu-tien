import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  type EmbedBuilder,
  type Message,
} from 'discord.js';
import { vi } from '../i18n/vi.js';
import type { CommandContext } from './command.js';

export interface PaginateOptions {
  ctx: CommandContext;
  totalItems: number;
  pageSize: number;
  buildEmbed: (page: number, totalPages: number) => EmbedBuilder | Promise<EmbedBuilder>;
  timeoutMs?: number;
}

/** Send an interactive button-paginated embed restricted to the invoking user. */
export async function sendPaginatedEmbed({
  ctx,
  totalItems,
  pageSize,
  buildEmbed,
  timeoutMs = 120_000,
}: PaginateOptions): Promise<void> {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  let currentPage = 0;

  const makeRow = (page: number, disabled = false) =>
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('page:prev')
        .setLabel(vi.common.prevPage)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled || page <= 0),
      new ButtonBuilder()
        .setCustomId('page:indicator')
        .setLabel(`${page + 1}/${totalPages}`)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(true),
      new ButtonBuilder()
        .setCustomId('page:next')
        .setLabel(vi.common.nextPage)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled || page >= totalPages - 1),
    );

  const firstEmbed = await buildEmbed(currentPage, totalPages);
  const reply = await ctx.reply({
    embeds: [firstEmbed],
    components: totalPages > 1 ? [makeRow(currentPage)] : [],
  });

  if (totalPages <= 1 || !reply || typeof (reply as Message).createMessageComponentCollector !== 'function') {
    return;
  }

  const msg = reply as Message;
  const collector = msg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: timeoutMs,
  });

  collector.on('collect', async (i) => {
    if (i.user.id !== ctx.user.id) {
      await i.reply({ content: vi.common.onlyInvokerCanUseButtons, ephemeral: true });
      return;
    }
    if (i.customId === 'page:prev' && currentPage > 0) currentPage--;
    if (i.customId === 'page:next' && currentPage < totalPages - 1) currentPage++;
    const embed = await buildEmbed(currentPage, totalPages);
    await i.update({ embeds: [embed], components: [makeRow(currentPage)] });
  });

  collector.on('end', async () => {
    try {
      const embed = await buildEmbed(currentPage, totalPages);
      await msg.edit({ embeds: [embed], components: [makeRow(currentPage, true)] });
    } catch {
      // Message might have been deleted.
    }
  });
}
