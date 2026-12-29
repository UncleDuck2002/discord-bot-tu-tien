import type {
  AnySelectMenuInteraction,
  ButtonInteraction,
  ModalSubmitInteraction,
} from 'discord.js';
import { isUserError } from './errors.js';
import { reportCriticalError } from './errorReporter.js';
import { vi } from '../i18n/vi.js';
import { MessageFlags } from 'discord.js';

export type ButtonHandler = (interaction: ButtonInteraction) => Promise<void>;
export type SelectMenuHandler = (interaction: AnySelectMenuInteraction) => Promise<void>;
export type ModalHandler = (interaction: ModalSubmitInteraction) => Promise<void>;

class ComponentRouter {
  private readonly buttons = new Map<string, ButtonHandler>();
  private readonly selects = new Map<string, SelectMenuHandler>();
  private readonly modals = new Map<string, ModalHandler>();

  registerButton(prefix: string, handler: ButtonHandler): void {
    this.buttons.set(prefix, handler);
  }

  registerSelect(prefix: string, handler: SelectMenuHandler): void {
    this.selects.set(prefix, handler);
  }

  registerModal(prefix: string, handler: ModalHandler): void {
    this.modals.set(prefix, handler);
  }

  async handleButton(interaction: ButtonInteraction): Promise<boolean> {
    const prefix = interaction.customId.split(':')[0] ?? '';
    const handler = this.buttons.get(prefix);
    if (!handler) return false;
    await this.runSafe(interaction, `button:${interaction.customId}`, () => handler(interaction));
    return true;
  }

  async handleSelect(interaction: AnySelectMenuInteraction): Promise<boolean> {
    const prefix = interaction.customId.split(':')[0] ?? '';
    const handler = this.selects.get(prefix);
    if (!handler) return false;
    await this.runSafe(interaction, `select:${interaction.customId}`, () => handler(interaction));
    return true;
  }

  async handleModal(interaction: ModalSubmitInteraction): Promise<boolean> {
    const prefix = interaction.customId.split(':')[0] ?? '';
    const handler = this.modals.get(prefix);
    if (!handler) return false;
    await this.runSafe(interaction, `modal:${interaction.customId}`, () => handler(interaction));
    return true;
  }

  private async runSafe(
    interaction: ButtonInteraction | AnySelectMenuInteraction | ModalSubmitInteraction,
    context: string,
    fn: () => Promise<void>,
  ): Promise<void> {
    try {
      await fn();
    } catch (err) {
      const content = isUserError(err) ? err.message : vi.common.errorGeneric;
      if (!isUserError(err)) {
        await reportCriticalError(context, err);
      }
      try {
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
        } else {
          await interaction.reply({ content, flags: MessageFlags.Ephemeral });
        }
      } catch {
        // Ignore follow-up errors for expired interactions.
      }
    }
  }
}

export const componentRouter = new ComponentRouter();
