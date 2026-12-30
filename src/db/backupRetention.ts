import fs from 'node:fs';
import path from 'node:path';

/**
 * Remove oldest `bot-*.db` backup files in `dir` so at most `retention` remain.
 * Returns the number of files kept and pruned.
 */
export function pruneOldBackups(
  dir: string,
  retention: number,
  onError?: (name: string, err: unknown) => void,
): { keptCount: number; prunedCount: number } {
  const safeRetention = Math.max(1, Math.floor(retention));
  if (!fs.existsSync(dir)) return { keptCount: 0, prunedCount: 0 };

  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.db') && name.startsWith('bot-'))
    .sort() // ISO timestamp filenames sort chronologically ascending
    .reverse(); // newest first

  const toDelete = files.slice(safeRetention);
  for (const name of toDelete) {
    try {
      fs.unlinkSync(path.join(dir, name));
    } catch (err) {
      onError?.(name, err);
    }
  }

  return {
    keptCount: Math.min(files.length, safeRetention),
    prunedCount: toDelete.length,
  };
}
