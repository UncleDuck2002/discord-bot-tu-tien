import { defineCommand } from '../../core/command.js';
import { createDatabaseBackup } from '../../db/backupService.js';

export const backupCommand = defineCommand({
  name: 'backup',
  description: 'Tạo bản sao lưu cơ sở dữ liệu SQLite ngay lập tức (chỉ OWNER_ID)',
  category: 'admin',
  ownerOnly: true,
  cooldownSec: 30,
  async execute(ctx) {
    await ctx.defer(true);
    const res = await createDatabaseBackup();
    const sizeKb = (res.sizeBytes / 1024).toFixed(1);
    await ctx.editReply({
      content: [
        '✅ Đã tạo bản sao lưu SQLite thành công!',
        `• File: \`data/backups/${res.fileName}\``,
        `• Kích thước: **${sizeKb} KB**`,
        `• Đang giữ: **${res.keptCount}** bản (đã dọn ${res.prunedCount} bản cũ)`,
      ].join('\n'),
    });
  },
});
