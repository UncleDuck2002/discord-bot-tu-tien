import type { Client } from 'discord.js';
import { commandCooldowns } from './core/dispatcher.js';
import { commandRegistry } from './core/registry.js';
import { scheduler } from './core/scheduler.js';
import { runScheduledBackupIfDue } from './db/backupService.js';
import { adminCommand } from './modules/admin/adminCommand.js';
import { commandPanelCommand, registerCommandPanel } from './modules/admin/commandPanel.js';
import { backupCommand } from './modules/admin/backupCommand.js';
import { registerConfigViewComponents } from './modules/config/configView.js';
import { configCommand } from './modules/config/configCommand.js';
import {
  dotPhaCommand,
  registerBreakthroughComponents,
} from './modules/cultivation/commands/breakthroughCommand.js';
import {
  bangXepHangCommand,
  betQuanCommand,
  tuviCommand,
} from './modules/cultivation/commands/cultivationCommands.js';
import {
  canhGioiCommand,
  quanLyTuViCommand,
} from './modules/cultivation/commands/realmAdminCommands.js';
import { registerRealmPanelComponents } from './modules/cultivation/commands/realmPanel.js';
import { registerNotificationPanelComponents } from './modules/cultivation/commands/notificationPanel.js';
import { processDueSeclusions } from './modules/cultivation/sources/seclusionXpSource.js';
import { processVoiceXpTick } from './modules/cultivation/sources/voiceXpSource.js';
import { economyAdminCommands } from './modules/economy/commands/economyAdminCommands.js';
import { economyCommands } from './modules/economy/commands/economyCommands.js';
import { shopCommands } from './modules/economy/commands/shopCommands.js';
import { processExpiredShopEffects } from './modules/economy/shopService.js';
import { blackjackCommand } from './modules/games/commands/blackjackCommand.js';
import {
  amDuongCommand,
  bauCuaCommand,
  coQuanCommand,
  taiXiuCommand,
} from './modules/games/commands/casinoCommands.js';
import { tyThiCommand } from './modules/games/commands/duelCommand.js';
import { doanSoCommand } from './modules/games/commands/guessCommand.js';
import { quanLyVanDaoCommand, vanDaoCommand } from './modules/games/commands/triviaCommands.js';
import {
  pollCommand,
  processDuePolls,
  registerPollComponents,
} from './modules/polls/pollCommand.js';
import { processDueReminders, remindCommand } from './modules/reminders/remindCommand.js';
import {
  bangRoleCommand,
  registerRolePanelComponents,
} from './modules/rolePanels/rolePanelCommand.js';
import { utilityCommands } from './modules/utility/utilityCommands.js';

export function registerCommands(): void {
  commandRegistry.registerAll([
    ...utilityCommands,
    remindCommand,
    pollCommand,
    tuviCommand,
    bangXepHangCommand,
    dotPhaCommand,
    betQuanCommand,
    canhGioiCommand,
    quanLyTuViCommand,
    ...economyCommands,
    ...shopCommands,
    ...economyAdminCommands,
    amDuongCommand,
    coQuanCommand,
    taiXiuCommand,
    bauCuaCommand,
    blackjackCommand,
    vanDaoCommand,
    quanLyVanDaoCommand,
    doanSoCommand,
    tyThiCommand,
    bangRoleCommand,
    configCommand,
    commandPanelCommand,
    adminCommand,
    backupCommand,
  ]);
}

export function registerComponents(): void {
  registerCommandPanel();
  registerConfigViewComponents();
  registerPollComponents();
  registerBreakthroughComponents();
  registerRealmPanelComponents();
  registerNotificationPanelComponents();
  registerRolePanelComponents();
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
    name: 'seclusions',
    intervalMs: 15_000,
    run: () => processDueSeclusions(client),
  });
  scheduler.register({
    name: 'voice-xp',
    intervalMs: 60_000,
    run: () => processVoiceXpTick(client),
  });
  scheduler.register({
    name: 'shop-effects',
    intervalMs: 30_000,
    run: () => processExpiredShopEffects(client),
  });
  scheduler.register({
    name: 'db-backup',
    intervalMs: 60 * 60_000,
    run: () => runScheduledBackupIfDue(),
  });
  scheduler.register({
    name: 'cooldown-cleanup',
    intervalMs: 5 * 60_000,
    run: async () => {
      commandCooldowns.cleanup();
    },
  });
}
