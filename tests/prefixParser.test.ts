import { describe, expect, it } from 'vitest';
import {
  extractMentionId,
  parseBooleanToken,
  parsePrefixCommandArgs,
  tokenizeArgs,
} from '../src/core/prefixParser.js';
import type { CommandOptionDef, SubcommandDef } from '../src/core/command.js';

describe('tokenizeArgs', () => {
  it('splits whitespace and respects quotes and escapes', () => {
    expect(tokenizeArgs('hello world')).toEqual(['hello', 'world']);
    expect(tokenizeArgs('"xin chào" \'cả nhà\' ok')).toEqual(['xin chào', 'cả nhà', 'ok']);
    expect(tokenizeArgs('a "b \\"c\\" d" e')).toEqual(['a', 'b "c" d', 'e']);
    expect(tokenizeArgs('   ')).toEqual([]);
  });
});

describe('extractMentionId', () => {
  const id = '123456789012345678';

  it('extracts IDs from mentions and raw snowflakes', () => {
    expect(extractMentionId(`<@${id}>`, 'user')).toBe(id);
    expect(extractMentionId(`<@!${id}>`, 'user')).toBe(id);
    expect(extractMentionId(id, 'user')).toBe(id);
    expect(extractMentionId(`<@&${id}>`, 'role')).toBe(id);
    expect(extractMentionId(`<#${id}>`, 'channel')).toBe(id);
    expect(extractMentionId(`<@&${id}>`, 'user')).toBeNull();
    expect(extractMentionId('not-an-id', 'role')).toBeNull();
  });
});

describe('parseBooleanToken', () => {
  it('supports English and Vietnamese booleans', () => {
    expect(parseBooleanToken('true')).toBe(true);
    expect(parseBooleanToken('có')).toBe(true);
    expect(parseBooleanToken('bật')).toBe(true);
    expect(parseBooleanToken('false')).toBe(false);
    expect(parseBooleanToken('không')).toBe(false);
    expect(parseBooleanToken('tắt')).toBe(false);
    expect(parseBooleanToken('maybe')).toBeNull();
  });
});

describe('parsePrefixCommandArgs', () => {
  it('consumes remaining tokens for the final free-form string option', () => {
    const options: CommandOptionDef[] = [
      { name: 'time', description: 'time', type: 'string', required: true },
      { name: 'content', description: 'content', type: 'string', required: true },
    ];
    const parsed = parsePrefixCommandArgs('10m uống nước nhớ mang bình', options);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rawValues.get('time')).toBe('10m');
    expect(parsed.rawValues.get('content')).toBe('uống nước nhớ mang bình');
  });

  it('parses subcommands and typed options', () => {
    const subs: SubcommandDef[] = [
      {
        name: 'give',
        description: 'give',
        options: [
          { name: 'user', description: 'u', type: 'user', required: true },
          { name: 'amount', description: 'a', type: 'integer', required: true, minValue: 1 },
          {
            name: 'mode',
            description: 'm',
            type: 'string',
            choices: [
              { name: 'Ví', value: 'wallet' },
              { name: 'Ngân hàng', value: 'bank' },
            ],
          },
        ],
      },
    ];
    const id = '123456789012345678';
    const parsed = parsePrefixCommandArgs(`give <@${id}> 500 bank`, undefined, subs);
    expect(parsed.errors).toEqual([]);
    expect(parsed.subcommand).toBe('give');
    expect(parsed.rawValues.get('user')).toBe(id);
    expect(parsed.rawValues.get('amount')).toBe(500);
    expect(parsed.rawValues.get('mode')).toBe('bank');
  });

  it('reports missing and unknown subcommands', () => {
    const subs: SubcommandDef[] = [{ name: 'view', description: 'view' }];
    expect(parsePrefixCommandArgs('', undefined, subs).errors).toEqual(['missing_subcommand']);
    expect(parsePrefixCommandArgs('nope', undefined, subs).errors).toEqual([
      'unknown_subcommand:nope',
    ]);
  });
});
