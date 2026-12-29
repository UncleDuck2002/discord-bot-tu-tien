import type { CommandOptionDef, SubcommandDef } from './command.js';

export type ParsedOptionValue = string | number | boolean;

export interface ParsedPrefixArgs {
  subcommand: string | null;
  rawValues: Map<string, ParsedOptionValue>;
  errors: string[];
}

/**
 * Split a raw argument string into tokens, respecting single/double quotes and backslash escapes.
 */
export function tokenizeArgs(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let inQuote: '"' | "'" | null = null;
  let tokenStarted = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;

    if (ch === '\\' && i + 1 < input.length) {
      const next = input[i + 1]!;
      if (next === '"' || next === "'" || next === '\\') {
        current += next;
        tokenStarted = true;
        i++;
        continue;
      }
    }

    if (inQuote) {
      if (ch === inQuote) {
        inQuote = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      inQuote = ch;
      tokenStarted = true;
      continue;
    }

    if (/\s/.test(ch)) {
      if (tokenStarted) {
        tokens.push(current);
        current = '';
        tokenStarted = false;
      }
      continue;
    }

    current += ch;
    tokenStarted = true;
  }

  if (tokenStarted) {
    tokens.push(current);
  }

  return tokens;
}

const SNOWFLAKE_REGEX = /^\d{17,20}$/;

export function extractMentionId(
  token: string,
  kind: 'user' | 'role' | 'channel',
): string | null {
  const trimmed = token.trim();
  if (SNOWFLAKE_REGEX.test(trimmed)) return trimmed;

  if (kind === 'user') {
    const match = /^<@!?(\d{17,20})>$/.exec(trimmed);
    return match?.[1] ?? null;
  }
  if (kind === 'role') {
    const match = /^<@&(\d{17,20})>$/.exec(trimmed);
    return match?.[1] ?? null;
  }
  const match = /^<#(\d{17,20})>$/.exec(trimmed);
  return match?.[1] ?? null;
}

const TRUE_VALUES = new Set(['true', '1', 'yes', 'y', 'có', 'co', 'bật', 'bat', 'on']);
const FALSE_VALUES = new Set(['false', '0', 'no', 'n', 'không', 'khong', 'tắt', 'tat', 'off']);

export function parseBooleanToken(token: string): boolean | null {
  const lower = token.trim().toLowerCase();
  if (TRUE_VALUES.has(lower)) return true;
  if (FALSE_VALUES.has(lower)) return false;
  return null;
}

/**
 * Map raw tokens to option definitions. If the final option is a free-form string
 * (without choices), it consumes all remaining tokens joined by spaces.
 */
export function parseOptionTokens(
  tokens: readonly string[],
  options: readonly CommandOptionDef[],
): { rawValues: Map<string, ParsedOptionValue>; errors: string[] } {
  const rawValues = new Map<string, ParsedOptionValue>();
  const errors: string[] = [];

  for (let i = 0; i < options.length; i++) {
    const opt = options[i]!;
    const isLast = i === options.length - 1;
    const isGreedyString = isLast && opt.type === 'string' && !opt.choices;

    if (i >= tokens.length) {
      if (opt.required) {
        errors.push(`missing:${opt.name}`);
      }
      continue;
    }

    const token = isGreedyString ? tokens.slice(i).join(' ') : tokens[i]!;

    switch (opt.type) {
      case 'string': {
        if (opt.choices && opt.choices.length > 0) {
          const matched = opt.choices.find(
            (c) =>
              String(c.value).toLowerCase() === token.toLowerCase() ||
              c.name.toLowerCase() === token.toLowerCase(),
          );
          if (!matched) {
            errors.push(`invalid:${opt.name}:${opt.choices.map((c) => c.value).join('|')}`);
            break;
          }
          rawValues.set(opt.name, String(matched.value));
        } else {
          rawValues.set(opt.name, token);
        }
        break;
      }
      case 'integer': {
        if (!/^-?\d+$/.test(token)) {
          errors.push(`invalid:${opt.name}:integer`);
          break;
        }
        const value = Number.parseInt(token, 10);
        if (
          !Number.isSafeInteger(value) ||
          (opt.minValue !== undefined && value < opt.minValue) ||
          (opt.maxValue !== undefined && value > opt.maxValue)
        ) {
          errors.push(`invalid:${opt.name}:range`);
          break;
        }
        rawValues.set(opt.name, value);
        break;
      }
      case 'number': {
        const value = Number(token);
        if (
          !Number.isFinite(value) ||
          (opt.minValue !== undefined && value < opt.minValue) ||
          (opt.maxValue !== undefined && value > opt.maxValue)
        ) {
          errors.push(`invalid:${opt.name}:number`);
          break;
        }
        rawValues.set(opt.name, value);
        break;
      }
      case 'boolean': {
        const value = parseBooleanToken(token);
        if (value === null) {
          errors.push(`invalid:${opt.name}:boolean`);
          break;
        }
        rawValues.set(opt.name, value);
        break;
      }
      case 'user':
      case 'role':
      case 'channel': {
        const id = extractMentionId(token, opt.type);
        if (!id) {
          errors.push(`invalid:${opt.name}:${opt.type}`);
          break;
        }
        rawValues.set(opt.name, id);
        break;
      }
    }

    if (isGreedyString) break;
  }

  return { rawValues, errors };
}

export function parsePrefixCommandArgs(
  rawArgs: string,
  options?: readonly CommandOptionDef[],
  subcommands?: readonly SubcommandDef[],
): ParsedPrefixArgs {
  const tokens = tokenizeArgs(rawArgs);

  if (subcommands && subcommands.length > 0) {
    const subName = tokens[0]?.toLowerCase() ?? null;
    if (!subName) {
      return { subcommand: null, rawValues: new Map(), errors: ['missing_subcommand'] };
    }
    const subDef = subcommands.find((s) => s.name.toLowerCase() === subName);
    if (!subDef) {
      return {
        subcommand: subName,
        rawValues: new Map(),
        errors: [`unknown_subcommand:${subName}`],
      };
    }
    const { rawValues, errors } = parseOptionTokens(tokens.slice(1), subDef.options ?? []);
    return { subcommand: subDef.name, rawValues, errors };
  }

  const { rawValues, errors } = parseOptionTokens(tokens, options ?? []);
  return { subcommand: null, rawValues, errors };
}
