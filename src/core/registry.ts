import type { CommandDef } from './command.js';

export class CommandRegistry {
  private readonly commands = new Map<string, CommandDef>();
  private readonly aliases = new Map<string, string>();

  register(command: CommandDef): void {
    const key = command.name.toLowerCase();
    if (this.commands.has(key)) {
      throw new Error(`Duplicate command registered: ${command.name}`);
    }
    this.commands.set(key, command);
    for (const alias of command.aliases ?? []) {
      this.aliases.set(alias.toLowerCase(), key);
    }
  }

  registerAll(list: readonly CommandDef[]): void {
    for (const cmd of list) {
      this.register(cmd);
    }
  }

  get(nameOrAlias: string): CommandDef | undefined {
    const key = nameOrAlias.toLowerCase();
    const resolved = this.aliases.get(key) ?? key;
    return this.commands.get(resolved);
  }

  all(): CommandDef[] {
    return Array.from(this.commands.values());
  }
}

export const commandRegistry = new CommandRegistry();
