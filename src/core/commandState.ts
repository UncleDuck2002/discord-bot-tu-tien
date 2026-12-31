import type { CommandDef } from './command.js';
import { recordConfig, getGuildConfig, invalidateConfigCache } from '../db/configService.js';
import { prisma } from '../db/prisma.js';
import { UserError } from './errors.js';

export function manageable(cmd: CommandDef) {
  return (
    !cmd.adminOnly && !cmd.ownerOnly && !cmd.subcommands?.some((s) => s.adminOnly || s.ownerOnly)
  );
}

function parseDisabled(raw: string | undefined): Set<string> {
  // An older D1 deployment returns the original GuildConfig columns.
  const names: unknown = JSON.parse(raw ?? '[]');
  if (!Array.isArray(names) || names.some((n) => typeof n !== 'string'))
    throw Error('Invalid disabledCommands');
  return new Set(names);
}

export async function disabledCommands() {
  return parseDisabled((await getGuildConfig()).disabledCommands);
}

export async function disabledMessage(cmd: CommandDef) {
  if (manageable(cmd) && (await disabledCommands()).has(cmd.name))
    return `Lệnh \`/${cmd.name}\` đang được quản trị viên tắt.`;
  return null;
}

export async function setCommandsEnabled(
  commands: readonly CommandDef[],
  enabled: boolean,
  actor?: string,
) {
  if (!commands.length || !commands.every(manageable))
    throw new UserError('Không thể thay đổi lệnh quản trị.');
  try {
    await prisma.$transaction(async (tx) => {
      const cfg = await tx.guildConfig.findUniqueOrThrow({ where: { id: 1 } });
      if (cfg.disabledCommands === undefined)
        throw new UserError('Cần cập nhật D1 và Worker trước khi quản lý lệnh.');
      const names = parseDisabled(cfg.disabledCommands);
      for (const cmd of commands) {
        if (enabled) names.delete(cmd.name);
        else names.add(cmd.name);
      }
      const next = JSON.stringify([...names].sort());
      if (next !== cfg.disabledCommands) {
        const updated = await tx.guildConfig.update({
          where: { id: 1 },
          data: { disabledCommands: next },
        });
        if (actor) await recordConfig(tx, actor, cfg, updated);
      }
    });
  } finally {
    invalidateConfigCache();
  }
}
