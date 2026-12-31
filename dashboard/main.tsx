import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  SlidersHorizontal,
  Terminal,
  History,
  MountainSnow,
  LogOut,
  RefreshCw,
  Gem,
  ArrowRight,
} from 'lucide-react';
import { groups, fields } from './fields.js';
import './style.css';
type Row = Record<string, string | number | null>;
type Log = { id: string; actor: string; stamp: number; source: string; changes: string };
type State = {
  user: { username: string };
  config: Row;
  status?: { stamp: number; commands: string; channels: string; applied: string };
  stats: Row;
  recent: Log[];
};
const names = ['Tổng quan', 'Thành viên', 'Cấu hình', 'Lệnh', 'Lịch sử'];
const icons = [LayoutDashboard, Users, SlidersHorizontal, Terminal, History];
const time = (n: number) => new Date(n).toLocaleString('vi-VN');
const label = (k: string) =>
  fields.find((f) => f.key === k)?.label ?? (k === 'disabledCommands' ? 'Lệnh đã tắt' : k);
function display(v: unknown, k = '') {
  if (v == null) return '—';
  if (fields.find((f) => f.key === k)?.type === 'bool') return Number(v) ? 'Bật' : 'Tắt';
  if (k === 'disabledCommands') return JSON.parse(String(v)).join(', ') || 'Không có';
  return typeof v === 'number'
    ? v.toLocaleString('vi-VN', { maximumFractionDigits: 10 })
    : String(v);
}
async function request(path: string, body?: object) {
  const r = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!r.ok) {
    if (r.status === 401 || r.status === 403)
      throw new Error('Vui lòng đăng nhập bằng tài khoản quản trị Discord.');
    throw new Error(await r.text());
  }
  return r.json();
}
function Logs({ rows }: { rows: Log[] }) {
  return (
    <section>
      {!rows.length && <p>Chưa có thay đổi.</p>}
      {rows.map((r) => (
        <article key={r.id}>
          <div>
            <b>{r.source}</b> · {r.actor}
            <small>{time(r.stamp)}</small>
          </div>
          <div>
            {(JSON.parse(r.changes) as [string, unknown, unknown][]).map(([k, a, b]) => (
              <div key={k}>
                <strong>{label(k)}</strong>
                <div className="flow">
                  {display(a, k)} <ArrowRight size={16} /> <b>{display(b, k)}</b>
                </div>
              </div>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}
function Members() {
  const [result, set] = useState<Row | null>(),
    [error, warn] = useState('');
  return (
    <section>
      <h2>Tra cứu hồ sơ</h2>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          warn('');
          set(undefined);
          try {
            set(await request('member?id=' + new FormData(e.currentTarget).get('id')));
          } catch (e) {
            warn((e as Error).message);
          }
        }}
      >
        <input
          required
          name="id"
          aria-label="Discord ID"
          placeholder="Discord ID"
          pattern="[0-9]{17,20}"
        />
        <button>Tra cứu</button>
      </form>
      {error ||
        (result === null
          ? 'Không tìm thấy hồ sơ.'
          : result &&
            Object.entries({
              userId: 'Discord ID',
              level: 'Cấp',
              realm: 'Cảnh giới',
              cultivationXp: 'Tu vi',
              voiceMinutes: 'Phút voice',
              wallet: 'Ví',
              bank: 'Ngân hàng',
            }).map(([k, l]) => (
              <article key={k}>
                {l}
                <b>{display(result[k])}</b>
              </article>
            )))}
    </section>
  );
}
function Audit() {
  const [rows, set] = useState<Log[]>([]),
    [query, filter] = useState(''),
    [page, go] = useState(0),
    [error, warn] = useState('');
  useEffect(() => {
    let current = true;
    warn('');
    set([]);
    request('history?page=' + page + '&' + query)
      .then((r) => {
        if (current) set(r);
      })
      .catch((e) => {
        if (current) warn(e.message);
      });
    return () => {
      current = false;
    };
  }, [query, page]);
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const params = new URLSearchParams();
          new FormData(e.currentTarget).forEach((v, k) => {
            if (v)
              params.set(
                k,
                ['from', 'to'].includes(k)
                  ? String(new Date(v + 'T00:00').getTime() + (k === 'to' ? 86399999 : 0))
                  : String(v),
              );
          });
          filter(params.toString());
          go(0);
        }}
      >
        <input name="actor" aria-label="ID người sửa" placeholder="ID người sửa" />
        <select name="key" aria-label="Mục thay đổi">
          <option value="">Tất cả mục</option>
          {[...fields.map((f) => f.key), 'disabledCommands'].map((k) => (
            <option key={k} value={k}>
              {label(k)}
            </option>
          ))}
        </select>
        <label>
          Từ <input type="date" name="from" />
        </label>
        <label>
          Đến <input type="date" name="to" />
        </label>
        <button>Lọc</button>
      </form>
      {error || <Logs rows={rows.slice(0, 50)} />}
      <footer>
        <button disabled={!page} onClick={() => go(page - 1)}>
          Trước
        </button>{' '}
        Trang {page + 1}{' '}
        <button disabled={rows.length <= 50} onClick={() => go(page + 1)}>
          Sau
        </button>
      </footer>
    </>
  );
}
function App() {
  const [s, set] = useState<State>(),
    [error, warn] = useState(''),
    [page, go] = useState(0),
    [group, choose] = useState('Chung'),
    [busy, lock] = useState(false),
    [search, find] = useState(''),
    [refresh, reload] = useState(0);
  async function load() {
    try {
      const state = await request('state');
      set(state);
      warn('');
    } catch (e) {
      set(undefined);
      warn((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (!s) return;
    let current = true;
    const t = setInterval(async () => {
      if (document.visibilityState !== 'visible' || busy) return;
      try {
        const next: State = await request('state');
        if (!current) return;
        // Preserve draft inputs and their original version while editing.
        if (page === 2 && next.config.updatedAt !== s.config.updatedAt) {
          warn('Có cấu hình mới. Hãy làm mới trước khi sửa tiếp.');
          return;
        }
        set(next);
      } catch (e) {
        if (current) {
          set(undefined);
          warn((e as Error).message);
        }
      }
    }, 30000);
    return () => {
      current = false;
      clearInterval(t);
    };
  }, [s, busy, page]);
  if (!s)
    return (
      <main className="login">
        <MountainSnow size={56} />
        <h1>Thiên Đạo</h1>
        {error ? (
          <>
            <p>{error}</p>
            <a href="/api/login">Đăng nhập Discord</a>
          </>
        ) : (
          'Đang kết nối…'
        )}
      </main>
    );
  const { config: c, status, stats } = s;
  const online = status && Date.now() - status.stamp < 90000;
  const commands: { name: string; description: string }[] = JSON.parse(status?.commands || '[]');
  const channels: { id: string; name: string }[] = JSON.parse(status?.channels || '[]');
  const disabled: string[] = JSON.parse(String(c.disabledCommands));
  async function save(key: string, value: string, command?: string) {
    const msg = command
      ? (value === 'on' ? 'Bật' : 'Tắt') + ' /' + command
      : label(key) + '\n' + display(c[key], key) + ' → ' + display(value || null, key);
    if (!confirm(msg + '\nXác nhận thay đổi?')) return;
    lock(true);
    warn('');
    try {
      await request('save', { key, value, command, version: c.updatedAt });
      await load();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <aside>
        <h2>
          <MountainSnow /> Thiên Đạo
        </h2>
        <nav>
          {names.map((name, i) => {
            const Icon = icons[i];
            return (
              <button
                key={name}
                aria-current={page === i ? 'page' : undefined}
                onClick={() => {
                  go(i);
                  warn('');
                }}
              >
                <Icon size={18} />
                {name}
              </button>
            );
          })}
        </nav>
        <form action="/api/logout" method="post">
          <button title="Đăng xuất">
            <LogOut size={17} />
            {s.user.username}
          </button>
        </form>
      </aside>
      <main>
        <header>
          <div>
            <small>QUẢN TRỊ BOT</small>
            <h1>{names[page]}</h1>
          </div>
          <button
            aria-label="Làm mới"
            disabled={busy}
            onClick={() => {
              reload(refresh + 1);
              void load();
            }}
          >
            <RefreshCw size={17} /> Làm mới
          </button>
        </header>
        <div className="status">
          <b>{online ? '● Đang kết nối' : '○ Chưa có tín hiệu mới'}</b> ·{' '}
          {status ? time(status.stamp) : 'Đợi bot kết nối'} ·{' '}
          {status?.applied === String(c.updatedAt)
            ? 'Bot đã áp dụng'
            : 'Đã lưu trên D1 · Chờ bot xác nhận'}
        </div>
        {error && <p role="alert">{error}</p>}
        {page === 0 && (
          <>
            <div className="cards">
              {[
                [Users, 'Hồ sơ tu luyện', stats.members],
                [Gem, 'Tổng ' + c.currencyName + ' trong ví', stats.coins],
                [
                  Terminal,
                  'Lệnh đang bật',
                  status
                    ? commands.filter((x) => !disabled.includes(x.name)).length +
                      ' / ' +
                      commands.length
                    : '—',
                ],
              ].map(([Icon, title, value]) => {
                const Symbol = Icon as typeof Users;
                return (
                  <section key={String(title)}>
                    <Symbol />
                    <small>{String(title)}</small>
                    <strong>{display(value)}</strong>
                  </section>
                );
              })}
            </div>
            <header>
              <h2>Thay đổi gần đây</h2>
              <button onClick={() => go(4)}>Xem tất cả</button>
            </header>
            <Logs rows={s.recent} />
          </>
        )}
        {page === 1 && <Members />}
        {page === 2 && (
          <>
            <footer>
              {Object.keys(groups).map((g) => (
                <button
                  key={g}
                  aria-current={g === group ? 'page' : undefined}
                  onClick={() => choose(g)}
                >
                  {g}
                </button>
              ))}
            </footer>
            <section key={String(c.updatedAt) + ':' + refresh}>
              {groups[group].map((f) => {
                const v = String(c[f.key] ?? '');
                const options = f.type === 'bool' ? ['0', '1'] : f.choices;
                return (
                  <article key={f.key}>
                    <label htmlFor={f.key}>
                      {f.label}
                      <small>
                        {f.type === 'channel'
                          ? 'Kênh văn bản hoặc thông báo'
                          : f.min != null
                            ? f.min + ' – ' + f.max
                            : ''}
                      </small>
                    </label>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void save(f.key, String(new FormData(e.currentTarget).get('value')));
                      }}
                    >
                      {' '}
                      {f.type === 'channel' ? (
                        <select name="value" id={f.key} defaultValue={v}>
                          <option value="">Không đặt kênh</option>
                          {v && !channels.some((x) => x.id === v) && <option value={v}>{v}</option>}
                          {channels.map((x) => (
                            <option key={x.id} value={x.id}>
                              #{x.name}
                            </option>
                          ))}
                        </select>
                      ) : options ? (
                        <select id={f.key} name="value" defaultValue={v}>
                          {options.map((o) => (
                            <option key={o} value={o}>
                              {display(o, f.key)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id={f.key}
                          name="value"
                          required
                          type={['int', 'float'].includes(f.type) ? 'number' : 'text'}
                          min={f.min}
                          max={f.max}
                          maxLength={f.type === 'text' ? f.max : undefined}
                          step={f.type === 'float' ? 'any' : 1}
                          defaultValue={v}
                        />
                      )}
                      <button disabled={busy}>Lưu</button>
                    </form>
                  </article>
                );
              })}
            </section>
          </>
        )}
        {page === 3 && (
          <section>
            <input
              placeholder="Tìm lệnh"
              aria-label="Tìm lệnh"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
            {!status && <p>Đợi bot gửi danh sách lệnh.</p>}
            {commands
              .filter((x) => x.name.includes(search.toLowerCase()))
              .map((x) => {
                const on = !disabled.includes(x.name);
                return (
                  <article key={x.name}>
                    <div>
                      <strong>/{x.name}</strong>
                      <small>{x.description}</small>
                    </div>
                    <button
                      disabled={busy}
                      role="switch"
                      aria-checked={on}
                      onClick={() => save('disabledCommands', on ? 'off' : 'on', x.name)}
                    >
                      {on ? 'Đang bật' : 'Đã tắt'}
                    </button>
                  </article>
                );
              })}
          </section>
        )}
        {page === 4 && <Audit key={refresh} />}
      </main>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
