import { useState } from 'react';
import {
  XP_CURVE_PRESET_LABELS,
  describeXpCurve,
  parseCustomCurve,
  resolveXpCurve,
  totalXpForLevel,
  xpForSingleLevel,
  type XpCurve,
} from '../src/modules/cultivation/xpCurve.js';

const names = ['Hằng số', 'Bậc nhất', 'Bậc hai', 'Bậc ba', 'Bậc bốn'];
const colors = ['#1baf84', '#d89125', '#a078d9', '#419adb', '#ce7498'];
const active = 'light-dark(#c33746,#ff8088)';
const fmt = (n: number) => n.toLocaleString('vi-VN');
const compact = new Intl.NumberFormat('vi-VN', {
  notation: 'compact',
  maximumSignificantDigits: 3,
});
const levels = Array.from({ length: 101 }, (_, i) => i);
const presets = Object.entries(XP_CURVE_PRESET_LABELS);

function Chart({ curve, selected }: { curve: XpCurve; selected: string }) {
  const [compare, setCompare] = useState(true),
    [total, setTotal] = useState(false),
    [level, setLevel] = useState(10);
  const xp = (c: XpCurve, n: number) =>
    total ? totalXpForLevel(c, n) : xpForSingleLevel(c, n + 1);
  const lines = [
    { name: 'Đang chọn', color: active, curve },
    ...presets
      .map(([key, name], i) => ({ name, color: colors[i], curve: resolveXpCurve(key), key }))
      .filter((l) => compare && l.key !== selected),
  ];
  const max = Math.max(...lines.flatMap((l) => levels.map((n) => xp(l.curve, n))));
  const unit = 10 ** Math.floor(Math.log10(max / 4));
  const top = 4 * unit * Math.ceil(max / (4 * unit));
  const y = (v: number) => 200 - (200 * v) / top;
  return (
    <details open>
      <summary>Biểu đồ XP</summary>
      <footer>
        <button aria-pressed={!total} onClick={() => setTotal(false)}>
          XP lên cấp tiếp theo
        </button>
        <button aria-pressed={total} onClick={() => setTotal(true)}>
          Tổng XP đạt cấp
        </button>
        <button onClick={() => setCompare(!compare)}>{compare ? 'Ẩn' : 'Hiện'} mẫu so sánh</button>
      </footer>
      <div className="curve-plot">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} style={{ bottom: i * 25 + '%' }}>
            {compact.format((top * i) / 4)}
          </span>
        ))}
        <svg
          role="img"
          aria-label={total ? 'Tổng XP theo cấp' : 'Chi phí lên cấp theo cấp hiện tại'}
          viewBox="0 0 1000 200"
          preserveAspectRatio="none"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setLevel(
              Math.max(0, Math.min(100, Math.round(((e.clientX - box.left) * 100) / box.width))),
            );
          }}
        >
          {[0, 50, 100, 150, 200].map((v) => (
            <path
              key={v}
              d={'M0 ' + v + 'h1000'}
              stroke="currentColor"
              opacity=".2"
              strokeDasharray="4 4"
            />
          ))}
          {lines.map((l, i) => (
            <polyline
              key={l.name}
              points={levels.map((n) => [10 * n, y(xp(l.curve, n))].join(',')).join(' ')}
              fill="none"
              stroke={l.color}
              strokeWidth={i ? 1.5 : 3}
              vectorEffect="non-scaling-stroke"
              strokeDasharray={i ? '6 5' : undefined}
            />
          ))}
          <path
            d={'M' + level * 10 + ' 0v200'}
            stroke="currentColor"
            opacity=".5"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div>
          {[0, 20, 40, 60, 80, 100].map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
      </div>
      <label>
        Cấp {level}
        {total ? '' : ' → ' + (level + 1)}
        <input
          type="range"
          min="0"
          max="100"
          value={level}
          onChange={(e) => setLevel(+e.target.value)}
        />
      </label>
      <div className="flow">
        {lines.map((l) => (
          <span key={l.name} style={{ borderLeft: '4px solid ' + l.color, paddingLeft: 7 }}>
            {l.name} · {fmt(xp(l.curve, level))} XP
          </span>
        ))}
      </div>
      <footer>
        {[1, 10, 50, 100].map((n) => (
          <button key={n} onClick={() => setLevel(n)}>
            Cấp {n} · {fmt(xp(curve, n))} XP
          </button>
        ))}
      </footer>
    </details>
  );
}

export function CurveEditor({
  value,
  busy,
  save,
}: {
  value: string;
  busy: boolean;
  save: (value: string) => void;
}) {
  const [selected, select] = useState(value.startsWith('custom:') ? 'custom' : value);
  const [inputs, update] = useState(() =>
    names.map((_, i) => String(resolveXpCurve(value)[i] ?? '')),
  );
  const custom = selected === 'custom';
  const values = inputs.map((x) => x || '0');
  while (values.length > 2 && values.at(-1) === '0') values.pop();
  const next = custom ? 'custom:' + values.join(',') : selected;
  const curve = custom
    ? inputs[0] && inputs[1]
      ? parseCustomCurve(next)
      : null
    : resolveXpCurve(next);
  return (
    <div className="curve-editor">
      <h2>Đường cong tu vi</h2>
      <div className="flow">
        {[...presets, ['custom', 'Tùy chỉnh']].map(([key, label]) => (
          <button
            key={key}
            aria-pressed={selected === key}
            onClick={() => {
              if (key === 'custom' && !custom)
                update(names.map((_, i) => String(resolveXpCurve(selected)[i] ?? '')));
              select(key);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {custom && (
        <>
          <p>
            Nhập 2–5 hệ số nguyên, tối đa 7 chữ số mỗi hệ số. Bỏ trống các bậc cao nếu không dùng.
          </p>
          <div className="coefficients">
            {names.map((name, i) => (
              <label key={name}>
                {name} (c{'₀₁₂₃₄'[i]})
                <input
                  type="number"
                  step="1"
                  required={i < 2}
                  placeholder="0"
                  value={inputs[i]}
                  onChange={(e) => update(inputs.map((v, j) => (i === j ? e.target.value : v)))}
                />
              </label>
            ))}
          </div>
        </>
      )}
      {curve ? (
        <>
          <p>
            Từ cấp n lên n + 1 cần <b>{describeXpCurve(curve)}</b> XP trước hệ số cảnh giới.
          </p>
          <Chart curve={curve} selected={selected} />
        </>
      ) : (
        <p role="alert">
          Kiểm tra hệ số. Chi phí phải dương ở mọi cấp và ngừng giảm muộn nhất ở cấp 1.000.
        </p>
      )}
      <small>
        Lưu công thức giữ nguyên tổng XP và cấp đã lưu. Bot dùng ngưỡng mới khi xét lên cấp.
      </small>
      <button
        className="curve-save"
        disabled={busy || !curve || next === value}
        onClick={() => save(next)}
      >
        Lưu công thức
      </button>
    </div>
  );
}
