export function formatNumber(n: number): string {
  return new Intl.NumberFormat('vi-VN').format(n);
}

export function renderProgressBar(percent: number, length: number = 10): string {
  const clamped = Math.max(0, Math.min(100, percent));
  const filled = Math.round((clamped / 100) * length);
  return '█'.repeat(filled) + '░'.repeat(length - filled);
}

export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 3))}...`;
}

export function formatMoney(amount: number, emoji: string, name: string): string {
  return `${emoji} **${formatNumber(amount)}** ${name}`;
}
