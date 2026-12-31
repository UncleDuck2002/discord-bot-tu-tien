import { useEffect, useState } from 'react';
import { LockKeyhole, ShieldCheck, Plus, Trash2, SlidersHorizontal } from 'lucide-react';
import { type Policy, systems } from '../src/core/rolePolicy.js';
import { resolveXpCurve } from '../src/modules/cultivation/xpCurve.js';
import { xpForLevel } from '../src/modules/cultivation/ladder.js';
import {
  divide,
  preview,
  makeRealm,
  validateSetup,
  ladderFor,
  type Major,
  type Overview,
  type Setup,
} from './realmPlan.js';
import { request } from './request.js';
import './realms.css';

const colors = ['#359d83', '#4d90da', '#ad75df', '#d49437'];
const fmt = (n: number) => n.toLocaleString('vi-VN');
const tabs = ['Cảnh giới', 'Xem trước', 'Khóa role'];
export function Realms({ owner }: { owner: boolean }) {
  const [data, setData] = useState<Overview>(),
    [error, warn] = useState(''),
    [notice, notify] = useState(''),
    [busy, lock] = useState(false),
    [tab, choose] = useState(0);
  async function load() {
    setData(await request('realms'));
  }
  useEffect(() => {
    void load().catch((e) => warn(e.message));
  }, []);
  async function submit(body: object) {
    if (!data || busy) return;
    lock(true);
    warn('');
    notify('');
    try {
      await request('realms', { ...body, version: data.version });
      notify('Đã lưu.');
      await load();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="realms">
      {error && <div role="alert">{error}</div>}
      {notice && <b role="status">{notice}</b>}
      {data ? (
        <Settings key={data.version} {...{ owner, data, submit, busy, tab, choose }} />
      ) : (
        !error && 'Đang tải cảnh giới…'
      )}
    </div>
  );
}

function Settings({
  owner,
  data,
  submit,
  busy,
  tab,
  choose,
}: {
  owner: boolean;
  data: Overview;
  submit: (body: object) => Promise<void>;
  busy: boolean;
  tab: number;
  choose: (i: number) => void;
}) {
  const [s, set] = useState<Setup>(data.setup),
    [p, toggle] = useState(data.policy),
    [open, expand] = useState(-1),
    [query, search] = useState(''),
    [only, filter] = useState(false),
    [page, go] = useState(0);
  const dirty = JSON.stringify(data.setup) !== JSON.stringify(s);
  const unsaved = JSON.stringify(data.policy) !== JSON.stringify(p);
  const issue = validateSetup(s, data.catalog);
  const players = issue ? [] : preview(s, data.players);
  const ladder = issue ? [] : ladderFor(s);
  const xp = new Map<number, number>();
  const curve = resolveXpCurve(data.preset);
  let total = 0;
  for (let n = 0, idx = 0; idx < ladder.length; n++) {
    total += xpForLevel(n, ladder, curve);
    if (n === ladder[idx].level) {
      xp.set(n, total);
      idx++;
    }
  }
  const original =
    dirty && !issue && !validateSetup(data.setup, data.catalog)
      ? preview(data.setup, data.players)
      : [];
  const moved = original.filter((r, i) => r.title !== players[i].title).length;
  const changes = players
    .filter((r) => r.add.length || r.remove.length)
    .map(({ id, add, remove }) => ({ id, add, remove }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const rows = players.filter(
    (r) =>
      (!only || r.add.length || r.remove.length) &&
      (r.name + ' ' + r.id + ' ' + r.title).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const active = data.policy.master && data.policy.cultivation;
  const roleName = (id: string) => data.catalog.find((r) => r.id === id)?.name ?? id;
  function role(value: string | null, label: string, change: (v: string | null) => void) {
    const selected = data.catalog.find((r) => r.id === value);
    return (
      <label>
        {label}
        <select
          aria-label={label}
          value={value ?? ''}
          onChange={(e) => change(e.target.value || null)}
        >
          <option value="">Không gắn role</option>
          {value && !selected && <option value={value}>Không tìm thấy role</option>}
          {data.catalog
            .filter((r) => r.id === value || (r.editable && !r.protected))
            .map((r) => (
              <option key={r.id} value={r.id}>
                @{r.name}
              </option>
            ))}
        </select>
        {selected && (
          <small>
            <i style={{ background: selected.color ?? 'currentColor' }} /> @{selected.name}
          </small>
        )}
      </label>
    );
  }
  function patch(i: number, attrs: Partial<Major>) {
    set({ ...s, realms: s.realms.map((r, j) => (j === i ? { ...r, ...attrs } : r)) });
  }
  function switcher(key: keyof Policy, label: string) {
    return (
      <button
        key={key}
        role="switch"
        aria-checked={p[key]}
        disabled={!owner || busy}
        onClick={() => toggle({ ...p, [key]: !p[key] })}
      >
        {label}
        <span>{p[key] ? 'Bật' : 'Tắt'}</span>
      </button>
    );
  }
  function add() {
    const from = (s.realms.at(-1)?.to ?? -1) + 1;
    expand(s.realms.length);
    set({ ...s, realms: [...s.realms, makeRealm(from)] });
  }
  return (
    <>
      <section className="role-status">
        {data.policy.master ? <ShieldCheck /> : <LockKeyhole />}
        <div>
          <strong>
            {!data.policy.master
              ? 'Đang khóa toàn bộ role'
              : active
                ? 'Đã bật đồng bộ tu vi'
                : 'Đang mô phỏng role tu vi'}
          </strong>
          <small>
            {!data.policy.master
              ? 'Bot không cấp hoặc gỡ role Discord. XP và cấp vẫn được cập nhật.'
              : 'Hệ thống đang bật · ' +
                (Object.entries(systems)
                  .filter(([k]) => data.policy[k as keyof Policy])
                  .map(([, v]) => v)
                  .join(', ') || 'Chưa có')}
          </small>
        </div>
        <button onClick={() => choose(2)}>Quản lý khóa</button>
      </section>
      <footer>
        {tabs.map((label, i) => (
          <button
            key={i}
            aria-current={tab === i ? 'page' : undefined}
            onClick={() => {
              go(0);
              choose(i);
            }}
          >
            {label}
            {i === 1 && !issue ? ' · ' + changes.length : ''}
          </button>
        ))}
      </footer>
      {tab === 2 ? (
        <section>
          <h2>Quyền thay đổi role</h2>
          <p>
            Chỉ chủ bot được lưu. Một hệ thống cần cả quyền tổng và quyền riêng để cấp hoặc gỡ role.
          </p>
          <div className="switches">
            {switcher('master', 'Cho phép thay đổi role Discord')}
            {Object.entries(systems).map(([k, v]) => switcher(k as keyof Policy, v))}
          </div>
          <p>
            Khi tắt quyền tổng, các lựa chọn riêng được giữ lại nhưng không có hiệu lực. Mở lại cửa
            hàng sẽ tiếp tục xử lý role hết hạn. Đồng bộ hàng loạt cần xác nhận riêng.
          </p>
          {dirty && <p>Hãy lưu hoặc hủy bản nháp cảnh giới trước khi đổi khóa.</p>}
          <button disabled={!unsaved || busy} onClick={() => toggle(data.policy)}>
            Hủy sửa quyền
          </button>
          <button
            className="primary"
            disabled={!owner || busy || !unsaved || dirty}
            onClick={() => {
              if (
                confirm(
                  p.master
                    ? 'Lưu quyền cấp và gỡ role cho các hệ thống đã chọn?'
                    : 'Khóa toàn bộ thay đổi role trên Discord?',
                )
              )
                void submit({ action: 'policy', policy: p });
            }}
          >
            Lưu quyền role
          </button>
        </section>
      ) : (
        <>
          {data.legacy && (
            <p role="alert">
              Đây là bản đề xuất chuyển dữ liệu cũ sang 4 bậc dùng chung. Kiểm tra lại mọi tên, mốc
              và role trước khi lưu.
            </p>
          )}
          {tab === 0 ? (
            <>
              <section>
                <h2>Tiểu cảnh giới dùng chung</h2>
                <small>Đặt tên và role một lần cho tất cả đại cảnh giới.</small>
                <div className="rank-grid">
                  {s.stages.map((t, i) => (
                    <div key={i} style={{ borderTopColor: colors[i] }}>
                      <label>
                        Bậc {i + 1}
                        <input
                          value={t.name}
                          maxLength={50}
                          onChange={(e) =>
                            set({
                              ...s,
                              stages: s.stages.map((a, j) =>
                                i === j ? { ...a, name: e.target.value } : a,
                              ),
                            })
                          }
                        />
                      </label>
                      {role(t.roleId, 'Role bậc ' + (i + 1), (roleId) =>
                        set({
                          ...s,
                          stages: s.stages.map((a, j) => (i === j ? { ...a, roleId } : a)),
                        }),
                      )}
                    </div>
                  ))}
                </div>
                <div className="flow">
                  {role(s.mortal, 'Role Phàm Nhân', (mortal) => set({ ...s, mortal }))}
                  <small>Áp dụng dưới cấp bắt đầu của đại cảnh giới đầu tiên.</small>
                </div>
              </section>
              <section>
                <header>
                  <h2>Đại cảnh giới</h2>
                  <button onClick={add}>
                    <Plus size={16} />
                    Thêm cảnh giới
                  </button>
                </header>
                {!s.realms.length && (
                  <p>
                    Chưa có đại cảnh giới. Thêm khoảng cấp đầu tiên để chia tự động thành 4 bậc.
                  </p>
                )}
                {s.realms.map((r, i) => {
                  const update = (a: Partial<Major>) => patch(i, a);
                  const limit = (from: number, to: number) =>
                    update({ from, to, cuts: divide(from, to) });
                  const starts = [r.from, ...r.cuts];
                  const rangeValid = r.to - r.from >= 3 && r.from >= 0 && r.to <= 100000;
                  const members = players.filter((a) => a.major === i + 1);
                  return (
                    <div className="major" key={i}>
                      <button
                        className="rank-head"
                        aria-expanded={open === i}
                        onClick={() => expand(open === i ? -1 : i)}
                      >
                        <b>
                          {i + 1}. {r.name || 'Cảnh giới mới'}
                        </b>
                        <span>
                          Cấp {r.from}–{r.to}
                          {i === s.realms.length - 1 ? ' +' : ''}
                        </span>
                        <span>{r.roleId ? '@' + roleName(r.roleId) : 'Chưa gắn role'}</span>
                        <span>{issue ? '—' : members.length} thành viên</span>
                        <SlidersHorizontal size={17} />
                      </button>
                      {open === i && (
                        <div className="rank-edit">
                          <div className="realm-fields">
                            <label>
                              Tên đại cảnh giới
                              <input
                                maxLength={50}
                                value={r.name}
                                onChange={(e) => update({ name: e.target.value })}
                              />
                            </label>
                            {role(r.roleId, 'Role đại cảnh giới', (roleId) => update({ roleId }))}
                            <label>
                              Cấp bắt đầu
                              <input
                                type="number"
                                min={0}
                                value={r.from}
                                onChange={(e) => limit(+e.target.value, r.to)}
                              />
                            </label>
                            <label>
                              Cấp kết thúc
                              <input
                                type="number"
                                min={r.from + 3}
                                value={r.to}
                                onChange={(e) => limit(r.from, +e.target.value)}
                              />
                            </label>
                          </div>
                          <header>
                            <h3>Phân chia tiểu cảnh giới</h3>
                            <button
                              disabled={!rangeValid}
                              onClick={() => update({ cuts: divide(r.from, r.to) })}
                            >
                              Chia đều lại
                            </button>
                          </header>
                          <small>
                            Đổi khoảng cấp sẽ chia lại 4 bậc. Kéo từng mốc hoặc nhập cấp bắt đầu.
                          </small>
                          {rangeValid && (
                            <>
                              <div className="cutbar">
                                {starts.map((n, j) => (
                                  <span
                                    key={j}
                                    style={{
                                      background: colors[j],
                                      flex: (starts[j + 1] ?? r.to + 1) - n,
                                    }}
                                  />
                                ))}
                                {r.cuts.map((n, j) => (
                                  <input
                                    type="range"
                                    key={j}
                                    aria-label={'Kéo mốc ' + s.stages[j + 1].name}
                                    min={r.from}
                                    max={r.to + 1}
                                    value={n}
                                    onChange={(e) =>
                                      update({
                                        cuts: r.cuts.map((a, k) =>
                                          k === j
                                            ? Math.max(
                                                starts[j] + 1,
                                                Math.min(
                                                  (starts[j + 2] ?? r.to + 1) - 1,
                                                  +e.target.value,
                                                ),
                                              )
                                            : a,
                                        ),
                                      })
                                    }
                                  />
                                ))}
                              </div>
                              <div className="rank-grid">
                                {starts.map((n, j) => (
                                  <div key={j} style={{ borderTopColor: colors[j] }}>
                                    <strong>{s.stages[j].name}</strong>
                                    <label>
                                      Từ cấp
                                      <input
                                        type="number"
                                        min={j ? starts[j - 1] + 1 : r.from}
                                        max={(starts[j + 1] ?? r.to + 1) - 1}
                                        disabled={!j}
                                        value={n}
                                        onChange={(e) =>
                                          update({
                                            cuts: r.cuts.map((a, k) =>
                                              k === j - 1 ? +e.target.value : a,
                                            ),
                                          })
                                        }
                                      />
                                    </label>
                                    <small>
                                      Cấp {n}–{(starts[j + 1] ?? r.to + 1) - 1} ·{' '}
                                      {members.filter((m) => m.minor === j).length} người
                                    </small>
                                    <b>{xp.has(n) ? fmt(xp.get(n)!) : '—'} XP</b>
                                  </div>
                                ))}
                              </div>
                            </>
                          )}
                          <p>
                            {i === s.realms.length - 1
                              ? 'Cảnh giới cuối giữ bậc thứ tư và tiếp tục tăng cấp sau mốc kết thúc.'
                              : 'Đạt đủ XP sau cấp ' +
                                r.to +
                                ' cần /dotpha để vào cảnh giới kế tiếp.'}
                          </p>
                          <h3>Tu luyện và đột phá vào cảnh giới này</h3>
                          <div className="realm-fields">
                            <label>
                              Hệ số XP yêu cầu
                              <input
                                type="number"
                                min={0.01}
                                max={100}
                                step={0.1}
                                value={r.xpMultiplier}
                                onChange={(e) => update({ xpMultiplier: +e.target.value })}
                              />
                            </label>
                            <label>
                              Thành công (%)
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={0.1}
                                value={Number((r.baseBreakthroughRate * 100).toFixed(4))}
                                onChange={(e) =>
                                  update({ baseBreakthroughRate: +e.target.value / 100 })
                                }
                              />
                            </label>
                            <label>
                              Chi phí đột phá
                              <input
                                type="number"
                                min={0}
                                value={r.breakthroughCost}
                                onChange={(e) => update({ breakthroughCost: +e.target.value })}
                              />
                            </label>
                            <label>
                              Thiên kiếp
                              <select
                                value={Number(r.tribulationRequired)}
                                onChange={(e) =>
                                  update({ tribulationRequired: e.target.value === '1' })
                                }
                              >
                                <option value="0">Không bắt buộc</option>
                                <option value="1">Bắt buộc</option>
                              </select>
                            </label>
                            <label>
                              Số đạo lôi
                              <input
                                type="number"
                                min={3}
                                max={9}
                                value={r.tribulationBolts}
                                onChange={(e) => update({ tribulationBolts: +e.target.value })}
                              />
                            </label>
                          </div>
                          <button
                            className="delete-rank"
                            onClick={() => {
                              if (confirm('Xóa cảnh giới khỏi bản nháp?')) {
                                set({ ...s, realms: s.realms.filter((_, j) => j !== i) });
                                expand(-1);
                              }
                            }}
                          >
                            <Trash2 size={16} />
                            Xóa cảnh giới
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            </>
          ) : (
            <section>
              <h2>Role dự kiến</h2>
              {dirty && <p>{moved} thành viên đổi tên cảnh giới hiển thị khi lưu bản nháp.</p>}
              <p>
                {players.length} thành viên hiện tại, không gồm bot · {changes.length} người cần đổi
                role. Chỉ các role đang gắn trong cấu hình mới được quản lý.
              </p>
              <footer>
                <input
                  placeholder="Tìm tên, ID, cảnh giới"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    go(0);
                  }}
                />
                <label>
                  <input
                    type="checkbox"
                    checked={only}
                    onChange={(e) => {
                      filter(e.target.checked);
                      go(0);
                    }}
                  />{' '}
                  Chỉ hiện thay đổi
                </label>
              </footer>
              {rows.slice(page * 25, page * 25 + 25).map((r) => (
                <article key={r.id}>
                  <div>
                    <a href={'#members/' + r.id}>{r.name}</a>
                    <small>
                      Cấp {r.level} · {fmt(r.xp)} XP
                    </small>
                  </div>
                  <div>
                    <strong>{r.title}</strong>
                    <small>{r.keep.map(roleName).join(' · ') || 'Không gắn role'}</small>
                  </div>
                  <div>
                    {r.add.map((id) => (
                      <b key={id}>+ {roleName(id)} </b>
                    ))}
                    {r.remove.map((id) => (
                      <span className="delete-rank" key={id}>
                        − {roleName(id)}{' '}
                      </span>
                    ))}
                    {!r.add.length && !r.remove.length && 'Giữ nguyên'}
                  </div>
                </article>
              ))}
              <footer>
                <button disabled={!page} onClick={() => go(page - 1)}>
                  Trước
                </button>
                {page + 1} / {Math.max(1, Math.ceil(rows.length / 25))}
                <button disabled={(page + 1) * 25 >= rows.length} onClick={() => go(page + 1)}>
                  Tiếp
                </button>
              </footer>
              <p>
                {data.pending} đang chờ · {data.failed} lỗi đồng bộ đã ghi nhận
              </p>
              <button
                disabled={
                  !owner ||
                  busy ||
                  !active ||
                  dirty ||
                  unsaved ||
                  !!issue ||
                  !changes.length ||
                  !!data.pending ||
                  data.legacy
                }
                onClick={() => {
                  if (
                    confirm(
                      'Đồng bộ role Discord cho ' +
                        changes.length +
                        ' thành viên theo danh sách vừa xem?',
                    )
                  )
                    void submit({ action: 'sync', changes });
                }}
              >
                Xác nhận đồng bộ role
              </button>
            </section>
          )}
          {issue && <p role="alert">{issue}</p>}
          {(dirty || data.legacy) && (
            <section className="rank-actions">
              <small>
                {unsaved
                  ? 'Lưu hoặc hủy thay đổi quyền trước.'
                  : 'Bản nháp · Giữ nguyên XP, cấp và role Discord.'}
              </small>
              <footer>
                <button
                  disabled={busy}
                  onClick={() => {
                    set(data.setup);
                    expand(-1);
                  }}
                >
                  Hủy sửa
                </button>
                <button disabled={!!issue || busy} onClick={() => choose(1)}>
                  Xem trước
                </button>
                <button
                  className="primary"
                  disabled={busy || !!issue || unsaved}
                  onClick={() => {
                    if (
                      confirm(
                        'Lưu cấu hình cho ' +
                          s.realms.length +
                          ' đại cảnh giới? ' +
                          changes.length +
                          ' thành viên có role khác dự kiến. ' +
                          moved +
                          ' thành viên đổi cảnh giới hiển thị. Thao tác này không đồng bộ role.',
                      )
                    )
                      void submit({ action: 'save', setup: s });
                  }}
                >
                  Lưu cảnh giới
                </button>
              </footer>
            </section>
          )}
        </>
      )}
    </>
  );
}
