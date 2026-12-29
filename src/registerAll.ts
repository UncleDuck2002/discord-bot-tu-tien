import { commandRegistry } from './core/registry.js';
import { scheduler } from './core/scheduler.js';
import { adminCommand } from './modules/admin/adminCommand.js';
import { configCommand } from './modules/config/configCommand.js';
import {
  pollCommand,
  processDuePolls,
  registerPollComponents,
} from './modules/polls/pollCommand.js';
import { processDueReminders, remindCommand } from './modules/reminders/remindCommand.js';
import { utilityCommands } from './modules/utility/utilityCommands.js';
import { commandCooldowns } from './core/dispatcher.js';
import type { Client } from 'discord.js';

export function registerCommands(): void {
  commandRegistry.registerAll([
    ...utilityCommands,
    remindCommand,
    pollCommand,
    configCommand,
    adminCommand,
  ]);
}

export function registerComponents(): void {
  registerPollComponents();
}

export function registerScheduledTasks(client: Client): void {
  scheduler.register({
    name: 'reminders',
    intervalMs: 15_000,
    run: () => processDueReminders(client),
  });
  scheduler.register({
    name: 'polls',
    intervalMs: 15_000,
    run: () => processDuePolls(client),
  });
  scheduler.register({
    name: 'cooldown-cleanup',
    intervalMs: 5 * 60_000,
    run: async () => {
      commandCooldowns.cleanup();
    },
  });
}
