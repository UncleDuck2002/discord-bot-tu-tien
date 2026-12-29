import { createCanvas, loadImage } from '@napi-rs/canvas';
import { formatNumber } from '../../utils/format.js';

export interface RankCardData {
  displayName: string;
  username: string;
  avatarUrl: string;
  realmLabel: string;
  level: number;
  rank: number;
  currentStageXp: number;
  neededStageXp: number;
  totalXp: number;
  progressPct: number;
  bottlenecked: boolean;
  isMaxRealm: boolean;
  statusText: string | null;
}

function drawRoundedRect(
  ctx: ReturnType<ReturnType<typeof createCanvas>['getContext']>,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Render a cultivation rank card PNG buffer using @napi-rs/canvas.
 */
export async function renderRankCard(data: RankCardData): Promise<Buffer> {
  const width = 934;
  const height = 282;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // Background gradient (mystical ink & jade night sky theme)
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(0.55, '#1b2640');
  bg.addColorStop(1, '#13313d');
  drawRoundedRect(ctx, 0, 0, width, height, 22);
  ctx.fillStyle = bg;
  ctx.fill();

  // Subtle decorative border
  drawRoundedRect(ctx, 6, 6, width - 12, height - 12, 18);
  ctx.strokeStyle = data.bottlenecked ? 'rgba(245, 158, 11, 0.75)' : 'rgba(94, 234, 212, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Ambient aura glow behind avatar
  const glow = ctx.createRadialGradient(130, 141, 20, 130, 141, 130);
  glow.addColorStop(0, 'rgba(94, 234, 212, 0.25)');
  glow.addColorStop(1, 'rgba(94, 234, 212, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 300, height);

  // Inner card panel
  drawRoundedRect(ctx, 28, 26, width - 56, height - 52, 16);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.fill();

  // Circular avatar
  const avatarX = 128;
  const avatarY = 141;
  const avatarR = 76;
  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarX, avatarY, avatarR + 4, 0, Math.PI * 2);
  ctx.fillStyle = data.bottlenecked ? '#f59e0b' : '#5eead4';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(avatarX, avatarY, avatarR, 0, Math.PI * 2);
  ctx.clip();
  try {
    const img = await loadImage(data.avatarUrl);
    ctx.drawImage(img, avatarX - avatarR, avatarY - avatarR, avatarR * 2, avatarR * 2);
  } catch {
    ctx.fillStyle = '#334155';
    ctx.fillRect(avatarX - avatarR, avatarY - avatarR, avatarR * 2, avatarR * 2);
  }
  ctx.restore();

  // Rank & Level badge (top-right)
  ctx.textAlign = 'right';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`HẠNG #${data.rank}   •   CẤP ${data.level}`, width - 56, 72);

  // Display Name
  ctx.textAlign = 'left';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillStyle = '#f8fafc';
  const safeName =
    data.displayName.length > 22 ? `${data.displayName.slice(0, 21)}…` : data.displayName;
  ctx.fillText(safeName, 236, 98);

  // Realm label
  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = '#5eead4';
  ctx.fillText(data.realmLabel, 236, 138);

  // Status badge (bottleneck / injured / secluded)
  if (data.bottlenecked) {
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('BÌNH CẢNH — hãy dùng /dotpha', 236, 170);
  } else if (data.statusText) {
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = '#fda4af';
    ctx.fillText(data.statusText, 236, 170);
  }

  // XP numbers
  ctx.textAlign = 'right';
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#cbd5e1';
  const xpText = data.isMaxRealm
    ? `Tổng tu vi: ${formatNumber(data.totalXp)} (Cảnh giới tối đa)`
    : `${formatNumber(data.currentStageXp)} / ${formatNumber(data.neededStageXp)} tu vi (Tổng: ${formatNumber(data.totalXp)})`;
  ctx.fillText(xpText, width - 56, 186);

  // Progress bar
  const barX = 236;
  const barY = 200;
  const barW = width - 56 - barX;
  const barH = 30;
  drawRoundedRect(ctx, barX, barY, barW, barH, 15);
  ctx.fillStyle = '#1e293b';
  ctx.fill();

  const pct = data.isMaxRealm || data.bottlenecked ? 100 : Math.max(0, Math.min(100, data.progressPct));
  const fillW = Math.max(pct > 0 ? 18 : 0, (barW * pct) / 100);
  if (fillW > 0) {
    const barGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    if (data.bottlenecked) {
      barGrad.addColorStop(0, '#f59e0b');
      barGrad.addColorStop(1, '#fbbf24');
    } else {
      barGrad.addColorStop(0, '#14b8a6');
      barGrad.addColorStop(1, '#5eead4');
    }
    drawRoundedRect(ctx, barX, barY, fillW, barH, 15);
    ctx.fillStyle = barGrad;
    ctx.fill();
  }

  // Percentage label centered on bar
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = '#0f172a';
  if (pct > 18) {
    ctx.fillText(`${Math.round(pct)}%`, barX + fillW / 2, barY + 20);
  } else {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`${Math.round(pct)}%`, barX + barW / 2, barY + 20);
  }

  return canvas.toBuffer('image/png');
}
