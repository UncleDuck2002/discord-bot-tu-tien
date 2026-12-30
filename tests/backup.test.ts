import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { pruneOldBackups } from '../src/db/backupRetention.js';

describe('backup retention pruning', () => {
  it('keeps only the newest N bot-*.db files and ignores unrelated files', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-backup-test-'));
    try {
      const names = [
        'bot-20261201-000000.db',
        'bot-20261202-000000.db',
        'bot-20261203-000000.db',
        'bot-20261204-000000.db',
        'notes.txt',
      ];
      for (const n of names) {
        fs.writeFileSync(path.join(tmpDir, n), 'dummy');
      }

      const result = pruneOldBackups(tmpDir, 2);
      expect(result).toEqual({ keptCount: 2, prunedCount: 2 });

      const remaining = fs.readdirSync(tmpDir).sort();
      expect(remaining).toEqual([
        'bot-20261203-000000.db',
        'bot-20261204-000000.db',
        'notes.txt',
      ]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
