import { useEffect, useState } from 'react';
import { XP_CURVE_PRESET_LABELS } from '../src/modules/cultivation/xpCurve.js';
import { fold } from '../src/core/memberEdit.js';
import { FileUp, Undo2 } from 'lucide-react';
import { request } from './request.js';
import {
  defaults,
  validate,
  type Settings,
  type Planned,
  type Preview,
  type Run,
  type Source,
} from './levelPlan.js';
import { readFile, detect, projectFile, keys, columns, type DataFile } from './sourceFile.js';
import './imports.css';
const methods = {
  raw: 'Giữ XP gốc',
  percent: 'Giảm % XP',
  level: 'Giảm % cấp',
  tiers: 'Giảm XP lũy tiến',
};
const merges = { higher: 'Chỉ lấy cao hơn', replace: 'Ghi đè', add: 'Cộng dồn' };
const phases = {
  apply: 'Đang nhập',
  done: 'Đã nhập',
  undo: 'Đang hoàn tác',
  undone: 'Đã hoàn tác',
};
const status: Record<string, string> = {
  ready: 'Sẽ nhập',
  same: 'Không đổi',
  left: 'Đã rời',
  zero: '0 XP',
  applied: 'Đã nhập',
  restored: 'Đã hoàn tác',
  conflict: 'Dữ liệu đã đổi',
  undoConflict: 'Giữ thay đổi mới',
};
const fmt = (n: number) => n.toLocaleString('vi-VN');
const errorRow = (r: Planned) =>
  r.state.startsWith('error:') || ['conflict', 'undoConflict'].includes(r.state);
type Report = { run: Run; rows: Planned[]; failedRoles: { target: string; result: string }[] };
function Comparison({ rows }: { rows: Planned[] }) {
  const [filter, select] = useState('all'),
    [q, search] = useState(''),
    [page, go] = useState(0);
  const groups = {
    all: 'Tất cả',
    ready: 'Sẽ nhập',
    errors: 'Lỗi / xung đột',
    down: 'Giảm cấp',
    left: 'Ngoài server',
    skip: 'Bỏ qua',
  };
  const matches = (r: Planned, k: string) =>
    k === 'all' ||
    (k === 'errors'
      ? errorRow(r)
      : k === 'down'
        ? r.after.level < r.before.level
        : k === 'left'
          ? !r.present
          : k === 'skip'
            ? ['same', 'zero', 'left'].includes(r.state)
            : r.state === k);
  const visible = rows.filter(
    (r) => matches(r, filter) && fold(r.id + ' ' + (r.name ?? '')).includes(fold(q.trim())),
  );
  const levels = [0, 1, 5, 10, 20, 50, 100];
  return (
    <>
      <div className="facts">
        {(['before', 'after'] as const).map((side) => (
          <div key={side}>
            <small>{side === 'before' ? 'Trước nhập' : 'Sau chuyển đổi'}</small>
            <strong>{fmt(rows.reduce((n, r) => n + r[side].xp, 0))} XP</strong>
            <small>Tổng cấp {fmt(rows.reduce((n, r) => n + r[side].level, 0))}</small>
          </div>
        ))}
        <div>
          <small>Giảm cấp</small>
          <strong>{rows.filter((r) => matches(r, 'down')).length} dòng</strong>
        </div>
      </div>
      <details open>
        <summary>Phân bố cấp · trước / sau chuyển đổi</summary>
        {levels.map((level, i) => {
          const counts = (['before', 'after'] as const).map(
            (side) =>
              rows.filter(
                (r) => r[side].level >= level && r[side].level < (levels[i + 1] ?? Infinity),
              ).length,
          );
          return (
            <div className="distribution" key={level}>
              <span>
                {i === 0 ? '0' : levels[i + 1] ? level + '–' + (levels[i + 1] - 1) : '100+'}
              </span>
              <div>
                {counts.map((n, k) => (
                  <progress key={k} value={n} max={rows.length} />
                ))}
              </div>
              <span>{counts.join(' / ')}</span>
            </div>
          );
        })}
      </details>
      <small>
        Thống kê theo các dòng trong tệp, gồm cả dòng bỏ qua. Số liệu sau chuyển đổi là dự kiến.
      </small>
      <footer>
        <input
          placeholder="Tìm tên hoặc Discord ID"
          value={q}
          onChange={(e) => {
            search(e.target.value);
            go(0);
          }}
        />
        <select
          aria-label="Lọc kết quả"
          value={filter}
          onChange={(e) => {
            select(e.target.value);
            go(0);
          }}
        >
          {Object.entries(groups).map(([k, v]) => (
            <option value={k} key={k}>
              {v} ({rows.filter((r) => matches(r, k)).length})
            </option>
          ))}
        </select>
      </footer>
      <div className="review">
        <table>
          <thead>
            <tr>
              {['Discord ID', 'XP nguồn', 'XP', 'Cấp', 'Tin nhắn', 'Phút voice', 'Kết quả'].map(
                (h) => (
                  <th key={h}>{h}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {visible.slice(page * 25, page * 25 + 25).map((r, i) => (
              <tr key={i}>
                <td>
                  {r.name && <strong>{r.name}</strong>}
                  <small>{r.id || 'Thiếu ID'}</small>
                  {!r.present && <small>Ngoài server</small>}
                </td>
                <td>
                  {r.sourceXp ?? '—'}
                  {r.sourceLevel != null && <small>Cấp nguồn {r.sourceLevel}</small>}
                </td>
                {(['xp', 'level', 'messages', 'voice'] as const).map((k) => (
                  <td key={k} className={r.after[k] < r.before[k] ? 'lower' : ''}>
                    {fmt(r.before[k])}
                    {r.before[k] !== r.after[k] && ' → ' + fmt(r.after[k])}
                  </td>
                ))}
                <td>{status[r.state] || r.state}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <footer>
        <button disabled={!page} onClick={() => go(page - 1)}>
          Trước
        </button>
        {page + 1} / {Math.max(1, Math.ceil(visible.length / 25))}
        <button disabled={(page + 1) * 25 >= visible.length} onClick={() => go(page + 1)}>
          Sau
        </button>
      </footer>
    </>
  );
}
function Summary({ run: r }: { run: Run }) {
  const o = JSON.parse(r.options) as Settings;
  return (
    <div>
      <h3>
        {o.source} · {phases[r.phase]}
      </h3>
      <small>
        {new Date(r.stamp).toLocaleString('vi-VN')} · {r.actor}
      </small>
      <p>
        {merges[o.merge]} · {o.xp ? methods[o.method] : 'Không nhập XP'}{' '}
        {o.xp && ['percent', 'level'].includes(o.method) && o.percent + '%'} · {r.total} dòng
      </p>
      <p>
        {r.applied} đã nhập · {r.skipped} bỏ qua · {r.errors} lỗi / xung đột · {r.restored} đã hoàn
        tác
      </p>
      {(r.pendingRoles > 0 || r.failedRoles > 0) && (
        <small>
          Role đang chờ {r.pendingRoles} · Lỗi role {r.failedRoles}
        </small>
      )}
      <details>
        <summary>Cấu hình đợt nhập</summary>
        <p>
          {[
            o.xp && 'XP và cấp',
            o.messages && 'Tin nhắn',
            o.voice && 'Phút voice',
            o.departed && 'Gồm thành viên đã rời',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {o.xp &&
          o.method === 'tiers' &&
          o.tiers.map((t) => (
            <small key={t.from}>
              Từ {fmt(t.from)} XP · giảm {t.rate}%
            </small>
          ))}
      </details>
    </div>
  );
}
export function Imports() {
  const [o, set] = useState(defaults),
    [file, load] = useState<DataFile>(),
    [mapping, map] = useState(detect([])),
    [preview, show] = useState<Preview>(),
    [nonce, identify] = useState(''),
    [error, warn] = useState(''),
    [busy, lock] = useState(false),
    [history, view] = useState(false),
    [runs, list] = useState<Run[]>([]),
    [report, inspect] = useState<Report>(),
    [active, track] = useState<Run>(),
    [page, go] = useState(0);
  const change = (v: Partial<Settings>) => {
    set({ ...o, ...v });
    show(undefined);
    warn('');
  };
  async function perform(fn: () => Promise<void>) {
    if (busy) return;
    lock(true);
    warn('');
    try {
      await fn();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function pick(f?: File) {
    if (!f) return;
    await perform(async () => {
      show(undefined);
      load(undefined);
      const data = await readFile(f, o.source);
      load(data);
      map(detect(data.columns));
      identify(crypto.randomUUID());
    });
  }
  useEffect(() => {
    if (!history || report) return;
    let current = true;
    request('imports?page=' + page)
      .then((v) => {
        if (current) list(v);
      })
      .catch((e) => {
        if (current) warn(e.message);
      });
    return () => {
      current = false;
    };
  }, [history, report, page]);
  async function execute(run: Run) {
    view(true);
    show(undefined);
    load(undefined);
    inspect(undefined);
    track(run);
    while (['apply', 'undo'].includes(run.phase)) {
      if (run.cursor) await new Promise((resolve) => setTimeout(resolve, 600));
      run = await request('imports', {
        action: 'step',
        id: run.id,
        phase: run.phase,
        cursor: run.cursor,
      });
      track(run);
    }
    inspect(await request('imports?id=' + run.id));
    track(undefined);
  }
  const input = (): Source[] => projectFile(file!, mapping, o);
  const ready = preview?.rows.filter((r) => r.state === 'ready').length ?? 0;
  const tiers = (i: number, v: { from?: number; rate?: number }) =>
    change({ tiers: o.tiers.map((t, j) => (i === j ? { ...t, ...v } : t)) });
  return (
    <div className="imports">
      <footer>
        <button
          disabled={busy}
          aria-current={!history ? 'page' : undefined}
          onClick={() => {
            view(false);
            track(undefined);
            warn('');
          }}
        >
          Nhập từ tệp
        </button>
        <button
          disabled={busy}
          aria-current={history ? 'page' : undefined}
          onClick={() => {
            view(true);
            inspect(undefined);
            track(undefined);
            go(0);
            warn('');
            void perform(async () => list(await request('imports?page=0')));
          }}
        >
          Lịch sử nhập
        </button>
      </footer>
      {error && <p role="alert">{error}</p>}
      {active && (
        <section>
          <h2>
            {phases[active.phase]} · {Math.floor((active.cursor * 100) / active.total)}%
          </h2>
          <progress max={active.total} value={active.cursor} />
          <p>
            {active.cursor} / {active.total} dòng · Nếu gián đoạn, mở lịch sử để tiếp tục.
          </p>
        </section>
      )}
      {history ? (
        report ? (
          <section>
            <Summary run={report.run} />
            <button
              disabled={busy}
              onClick={() =>
                perform(async () => inspect(await request('imports?id=' + report.run.id)))
              }
            >
              Cập nhật kết quả
            </button>
            {report.failedRoles.map((j, i) => (
              <p key={i}>
                {j.target} · {j.result}
              </p>
            ))}
            {report.run.phase === 'done' && report.run.applied > 0 && (
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      'Khôi phục các hồ sơ chưa thay đổi từ lần nhập này? Hồ sơ tạo mới sẽ bị xóa nếu vẫn nguyên trạng.',
                    )
                  )
                    void perform(async () =>
                      execute(await request('imports', { action: 'undo', id: report.run.id })),
                    );
                }}
              >
                <Undo2 size={16} />
                Hoàn tác
              </button>
            )}
            <Comparison rows={report.rows} />
          </section>
        ) : (
          !active && (
            <>
              {runs.length === 0 && <p>Chưa có đợt nhập.</p>}
              {runs.map((r) => (
                <section key={r.id}>
                  <Summary run={r} />
                  <footer>
                    <button
                      disabled={busy}
                      onClick={() =>
                        perform(async () => inspect(await request('imports?id=' + r.id)))
                      }
                    >
                      Chi tiết
                    </button>
                    {['apply', 'undo'].includes(r.phase) && (
                      <button disabled={busy} onClick={() => perform(() => execute(r))}>
                        Tiếp tục
                      </button>
                    )}
                  </footer>
                </section>
              ))}
              <footer>
                <button disabled={busy || !page} onClick={() => go(page - 1)}>
                  Trước
                </button>
                {page + 1}
                <button disabled={busy || runs.length < 30} onClick={() => go(page + 1)}>
                  Sau
                </button>
              </footer>
            </>
          )
        )
      ) : (
        <fieldset disabled={busy}>
          {!preview ? (
            <>
              <section>
                <h2>1 · Chọn nguồn dữ liệu</h2>
                <select
                  aria-label="Nguồn dữ liệu"
                  value={o.source}
                  onChange={(e) => {
                    change({ source: e.target.value as Settings['source'] });
                    load(undefined);
                  }}
                >
                  <option value="Cakey">Cakey Bot · CSV</option>
                  <option value="CSV">CSV tùy chỉnh</option>
                  <option value="JSON">JSON tùy chỉnh</option>
                </select>
                <label
                  className="drop"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void pick(e.dataTransfer.files[0]);
                  }}
                >
                  <FileUp />
                  <strong>
                    {file
                      ? file.name + ' · ' + file.rows.length + ' dòng'
                      : 'Kéo tệp vào đây hoặc chọn tệp'}
                  </strong>
                  <small>Tối đa 5 MB · 5.000 dòng</small>
                  <input
                    type="file"
                    accept={o.source === 'JSON' ? '.json' : '.csv'}
                    onChange={(e) => {
                      void pick(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {file && (
                  <div className="fields">
                    {keys
                      .filter((k) => k !== 'level' || o.source !== 'Cakey')
                      .map((k) => (
                        <label key={k}>
                          {columns[k]}
                          <select
                            disabled={o.source === 'Cakey'}
                            value={mapping[k]}
                            onChange={(e) => map({ ...mapping, [k]: e.target.value })}
                          >
                            <option value="">Bỏ qua</option>
                            {file.columns.map((c) => (
                              <option key={c}>{c}</option>
                            ))}
                          </select>
                        </label>
                      ))}
                  </div>
                )}
              </section>
              {file && (
                <section>
                  <h2>2 · Cấu hình chuyển đổi</h2>
                  <footer>
                    {(['xp', 'messages', 'voice', 'departed'] as const).map((k) => (
                      <label key={k}>
                        <input
                          type="checkbox"
                          checked={o[k]}
                          onChange={(e) => change({ [k]: e.target.checked })}
                        />
                        {
                          {
                            xp: 'XP và cấp',
                            messages: 'Tin nhắn',
                            voice: 'Phút voice',
                            departed: 'Gồm thành viên đã rời',
                          }[k]
                        }
                      </label>
                    ))}
                  </footer>
                  <div className="fields">
                    <label>
                      Dữ liệu hiện có
                      <select
                        value={o.merge}
                        onChange={(e) => change({ merge: e.target.value as Settings['merge'] })}
                      >
                        {Object.entries(merges).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                    {o.xp && (
                      <label>
                        Chuyển đổi
                        <select
                          value={o.method}
                          onChange={(e) => change({ method: e.target.value as Settings['method'] })}
                        >
                          {Object.entries(methods).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                  {o.xp && ['percent', 'level'].includes(o.method) && (
                    <>
                      <footer>
                        <label>
                          Giảm (%){' '}
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={o.percent}
                            onChange={(e) => change({ percent: Number(e.target.value) })}
                          />
                        </label>
                        <input
                          aria-label="Tỷ lệ giảm"
                          type="range"
                          min={0}
                          max={100}
                          value={o.percent}
                          onChange={(e) => change({ percent: Number(e.target.value) })}
                        />
                      </footer>
                      {o.method === 'level' && (
                        <p>
                          {o.source === 'Cakey' && (
                            <label>
                              Công thức nguồn Cakey{' '}
                              <select
                                value={o.sourcePreset ?? 'mee6'}
                                onChange={(e) =>
                                  change({
                                    sourcePreset: e.target.value as Settings['sourcePreset'],
                                  })
                                }
                              >
                                {Object.entries(XP_CURVE_PRESET_LABELS).map(([key, label]) => (
                                  <option key={key} value={key}>
                                    {label}
                                  </option>
                                ))}
                              </select>{' '}
                            </label>
                          )}
                          Làm tròn cấp xuống, dùng XP tối thiểu của cấp mới, bỏ tiến độ lẻ.
                        </p>
                      )}
                    </>
                  )}
                  {o.xp && o.method === 'tiers' && (
                    <>
                      <p>
                        Mỗi tỷ lệ chỉ áp dụng cho phần XP từ mốc đó đến mốc tiếp theo. Mốc cuối
                        không giới hạn.
                      </p>
                      {o.tiers.map((t, i) => (
                        <footer key={i}>
                          <label>
                            Từ XP{' '}
                            <input
                              type="number"
                              min={0}
                              disabled={!i}
                              value={t.from}
                              onChange={(e) => tiers(i, { from: Number(e.target.value) })}
                            />
                          </label>
                          <label>
                            Giảm %{' '}
                            <input
                              type="number"
                              value={t.rate}
                              min={0}
                              max={100}
                              onChange={(e) => tiers(i, { rate: Number(e.target.value) })}
                            />
                          </label>
                          {i > 0 && (
                            <button
                              onClick={() => change({ tiers: o.tiers.filter((_, j) => i !== j) })}
                            >
                              Xóa mốc
                            </button>
                          )}
                        </footer>
                      ))}
                      <button
                        disabled={o.tiers.length >= 30}
                        onClick={() =>
                          change({
                            tiers: [
                              ...o.tiers,
                              { from: o.tiers[o.tiers.length - 1].from + 10000, rate: 0 },
                            ],
                          })
                        }
                      >
                        Thêm mốc
                      </button>
                    </>
                  )}
                  <p>
                    Luôn bỏ qua dòng có 0 XP. Mỗi chỉ số được xử lý riêng. Cộng dồn cộng XP đã
                    chuyển đổi vào XP hiện có. Không phát thưởng khi vượt bình cảnh.
                  </p>
                  <button
                    className="primary"
                    onClick={() =>
                      perform(async () => {
                        validate(o);
                        show(
                          await request('imports', {
                            action: 'preview',
                            id: nonce,
                            options: o,
                            input: input(),
                          }),
                        );
                      })
                    }
                  >
                    Xem trước
                  </button>
                </section>
              )}
            </>
          ) : (
            <section>
              <h2>
                3 · Xem trước · {ready} / {preview.rows.length} dòng sẽ nhập
              </h2>
              <p>
                {o.source} · {merges[o.merge]} · Công thức {preview.preset} ·{' '}
                {preview.rows.filter(errorRow).length} lỗi ·{' '}
                {preview.rows.filter((r) => !r.present).length} ngoài server
              </p>
              <p>
                {preview.rows.filter((r) => r.updated === null && r.state === 'ready').length} hồ sơ
                mới · {preview.rows.filter((r) => r.state === 'zero').length} dòng 0 XP ·{' '}
                {preview.rows.filter((r) => r.state.includes('Trùng')).length} dòng trùng ID
              </p>
              <p>
                {o.xp ? methods[o.method] : 'Không đổi XP'}{' '}
                {o.xp && ['percent', 'level'].includes(o.method) && o.percent + '%'} ·{' '}
                {o.departed ? 'Gồm người đã rời' : 'Chỉ thành viên hiện tại'} ·{' '}
                {o.messages ? 'Nhập tin nhắn' : 'Giữ tin nhắn'} ·{' '}
                {o.voice ? 'Nhập phút voice' : 'Giữ phút voice'}
              </p>
              <Comparison rows={preview.rows} />
              <footer>
                <button onClick={() => show(undefined)}>Sửa cấu hình</button>
                <button
                  className="primary"
                  disabled={!ready}
                  onClick={() => {
                    if (
                      confirm(
                        'Xác nhận nhập ' +
                          ready +
                          ' hồ sơ với chế độ ' +
                          merges[o.merge] +
                          '? Hệ thống sẽ lưu bản sao trước khi ghi.',
                      )
                    )
                      void perform(async () =>
                        execute(
                          await request('imports', {
                            action: 'start',
                            id: nonce,
                            options: o,
                            input: input(),
                            key: preview.key,
                          }),
                        ),
                      );
                  }}
                >
                  4 · Xác nhận nhập
                </button>
              </footer>
            </section>
          )}
        </fieldset>
      )}
    </div>
  );
}
