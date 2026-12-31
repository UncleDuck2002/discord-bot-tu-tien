import { useState, useEffect, type FormEvent } from 'react';
import { ArrowLeft, ChevronRight, Search, ShieldAlert } from 'lucide-react';
import {
  labels,
  token,
  type Profile,
  type RoleInfo,
  type Kind,
  type Edit,
} from '../src/core/memberEdit.js';
import { request } from './request.js';
import './members.css';
type List = { total: number; rows: (Profile & { level: number | null })[] };
type Job = { id: string; status: string; result: string; stamp: number };
type Detail = {
  roleEnabled: boolean;
  profile: Profile;
  owner: boolean;
  roles: RoleInfo[];
  job?: Job;
  realm: string;
  gate: boolean;
  floor: number;
  next: number;
  c: null | {
    updatedAt: number;
    level: number;
    cultivationXp: number;
    voiceMinutes: number;
    totalMessages: number;
    injuredUntil: number;
    secludedUntil: number;
  };
  w: null | {
    updatedAt: number;
    wallet: number;
    bank: number;
    dailyStreak: number;
    weeklyStreak: number;
  };
  shop: { id: number; name: string }[];
  items: { itemId: number; quantity: number }[];
  effects: { effectType: string; value: number; expiresAt: number }[];
  transactions: { amount: number; reason: string; createdAt: number }[];
  cfg: { seclusionMinHours: number; seclusionMaxHours: number };
};
const day = (n: number | null) => (n ? new Date(n).toLocaleDateString('vi-VN') : '—');
const time = (n?: number) => (n && n > Date.now() ? new Date(n).toLocaleString('vi-VN') : 'Không');
const num = (v = 0) => v.toLocaleString('vi-VN');
function Identity({ p }: { p: Profile }) {
  const gradient = p.color && p.secondary;
  const style = gradient
    ? {
        color: p.color,
        '--first': p.color,
        '--second': p.secondary,
        '--third': p.tertiary,
      }
    : { color: p.color };
  return (
    <div className="identity">
      <img src={p.avatar} alt="" />
      <div>
        <strong
          className={
            gradient ? (p.tertiary ? 'role-gradient holographic' : 'role-gradient') : undefined
          }
          style={style}
        >
          {p.name}
        </strong>{' '}
        {p.bot && <span className="botTag">BOT</span>}
        <small>@{p.username}</small>
      </div>
    </div>
  );
}
export function Members({ id, refresh }: { id?: string; refresh: number }) {
  const [q, search] = useState(''),
    [type, filter] = useState('all'),
    [sort, order] = useState('name'),
    [page, go] = useState(0),
    [list, set] = useState<List>(),
    [error, warn] = useState('');
  useEffect(() => {
    if (id) return;
    let current = true;
    set(undefined);
    warn('');
    const load = () =>
      request('members?' + new URLSearchParams({ q, type, sort, page: String(page) }))
        .then((data: List) => {
          if (current) {
            set(data);
            warn('');
            if (page && page * 25 >= data.total) go(Math.max(0, Math.ceil(data.total / 25) - 1));
          }
        })
        .catch((e) => {
          if (current) warn(e.message);
        });
    const timer = setTimeout(load, q ? 300 : 0);
    const poll = setInterval(() => {
      if (!document.hidden) void load();
    }, 30000);
    return () => {
      current = false;
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, [id, q, type, sort, page, refresh]);
  if (id) return <Details key={id} id={id} refresh={refresh} />;
  return (
    <section className="directory">
      <header>
        <h2>Danh sách thành viên {list && <small>({num(list.total)})</small>}</h2>
        <select
          aria-label="Sắp xếp"
          value={sort}
          onChange={(e) => {
            order(e.target.value);
            go(0);
          }}
        >
          <option value="name">Tên A–Z</option>
          <option value="joined">Mới tham gia</option>
          <option value="level">Cấp cao nhất</option>
        </select>
      </header>
      <div className="tools">
        <label>
          <Search size={17} />
          <input
            placeholder="Tên, biệt danh hoặc ID"
            aria-label="Tìm thành viên"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              go(0);
            }}
          />
        </label>
        <footer>
          {Object.entries({ all: 'Tất cả', human: 'Người dùng', bot: 'Bot' }).map(([k, v]) => (
            <button
              key={k}
              aria-current={k === type ? 'page' : undefined}
              onClick={() => {
                filter(k);
                go(0);
              }}
            >
              {v}
            </button>
          ))}
        </footer>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !list ? (
        <p>Đang tải…</p>
      ) : !list.total ? (
        <p>
          {q || type !== 'all'
            ? 'Không có kết quả phù hợp.'
            : 'Chưa có danh sách. Hãy kiểm tra kết nối bot và quyền Server Members Intent.'}
        </p>
      ) : (
        <>
          <div className="person headings">
            <span>Thành viên</span>
            <span>Cấp</span>
            <span>Ngày tham gia</span>
          </div>
          {list.rows.map((p) => (
            <a className="person" key={p.id} href={'#members/' + p.id}>
              <Identity p={p} />
              <b>{p.level ?? '—'}</b>
              <span>{day(p.joined)}</span>
              <ChevronRight size={17} />
            </a>
          ))}
          <footer>
            <button disabled={!page} onClick={() => go(page - 1)}>
              Trước
            </button>
            Trang {page + 1} / {Math.ceil(list.total / 25)}
            <button disabled={(page + 1) * 25 >= list.total} onClick={() => go(page + 1)}>
              Sau
            </button>
          </footer>
        </>
      )}
    </section>
  );
}
const tabs = ['Tổng quan', 'Tu luyện', 'Kinh tế', 'Túi đồ', 'Role Discord'];
function Details({ id, refresh }: { id: string; refresh: number }) {
  const [data, set] = useState<Detail | null>(),
    [error, warn] = useState(''),
    [tab, go] = useState(0),
    [job, track] = useState(''),
    [tick, reload] = useState(0);
  useEffect(() => {
    let live = true;
    request('member?id=' + encodeURIComponent(id))
      .then((d: Detail | null) => {
        if (live) {
          set(d);
          warn('');
          if (d?.job && ['pending', 'roles'].includes(d.job.status)) track(d.job.id);
        }
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, [id, refresh, tick]);
  useEffect(() => {
    if (!job) return;
    let live = true;
    const timer = setInterval(async () => {
      try {
        const j: Job = await request('member-job?job=' + job);
        if (live && ['done', 'failed'].includes(j.status)) {
          track('');
          reload((n) => n + 1);
        }
      } catch (e) {
        if (live) warn((e as Error).message);
      }
    }, 4000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [job]);
  const back = (
    <a className="back" href="#members">
      <ArrowLeft size={16} />
      Danh sách thành viên
    </a>
  );
  if (!data)
    return (
      <>
        {back}
        <p>
          {error ||
            (data === null ? 'Thành viên không có trong danh sách hiện tại.' : 'Đang tải hồ sơ…')}
        </p>
      </>
    );
  const { profile: p, c, w, roles, items, effects, shop, transactions } = data;
  const xp = c?.cultivationXp ?? 0;
  return (
    <div className="details">
      {back}
      <section className="profile">
        <Identity p={p} />
        <div>
          <small>Discord ID</small>
          {p.id}
        </div>
        <div>
          <small>Ngày tham gia</small>
          {day(p.joined)}
        </div>
      </section>
      <footer>
        {tabs.map((name, i) => (
          <button key={name} aria-current={tab === i ? 'page' : undefined} onClick={() => go(i)}>
            {name}
          </button>
        ))}
      </footer>
      {error && <p role="alert">{error}</p>}
      {job ? (
        <p role="status">Đã gửi yêu cầu. Đang chờ bot xác nhận…</p>
      ) : (
        data.job && (
          <p role={data.job.status === 'failed' ? 'alert' : 'status'}>
            {new Date(data.job.stamp).toLocaleString('vi-VN')} · {data.job.result}
          </p>
        )
      )}
      <section>
        <h2>{tabs[tab]}</h2>
        {tab === 0 && (
          <>
            <div className="facts">
              {Object.entries({
                'Ngày tạo tài khoản': day(p.created),
                'Tin nhắn': num(c?.totalMessages),
                'Phút voice': num(c?.voiceMinutes),
                'Cảnh giới': data.realm,
                Cấp: c?.level ?? '—',
                Ví: num(w?.wallet),
              }).map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
            <h3>Role hiện tại</h3>
            <div className="badges">
              {roles
                .filter((r) => p.roles.includes(r.id))
                .map((r) => (
                  <span key={r.id}>{r.name}</span>
                ))}
              {!p.roles.length && 'Chưa có role'}
            </div>
          </>
        )}
        {tab === 1 && (
          <>
            <h3>
              {data.realm} · Cấp {c?.level ?? 0}
            </h3>
            <progress
              value={Math.max(0, xp - data.floor)}
              max={Math.max(1, data.next - data.floor)}
            />
            <p>
              {num(xp)} XP · Mốc tiếp theo {num(data.next)} XP
            </p>
            <p>Bình cảnh · {data.gate ? 'Đang chờ đột phá' : 'Không'}</p>
            <p>Trọng thương đến · {time(c?.injuredUntil)}</p>
            <p>Bế quan đến · {time(c?.secludedUntil)}</p>
          </>
        )}
        {tab === 2 && (
          <>
            <h3>
              Ví {num(w?.wallet)} · Ngân hàng {num(w?.bank)}
            </h3>
            <p>
              Chuỗi điểm danh · {w?.dailyStreak ?? 0} ngày · {w?.weeklyStreak ?? 0} tuần
            </p>
          </>
        )}
        {tab === 3 && (
          <>
            {!items.length && <p>Túi đồ trống.</p>}
            {items.map((i) => (
              <article key={i.itemId}>
                {shop.find((s) => s.id === i.itemId)?.name || '#' + i.itemId}
                <b>× {i.quantity}</b>
              </article>
            ))}
            <h3>Hiệu ứng đang hoạt động</h3>
            {!effects.length && 'Không có'}
            {effects.map((e, i) => (
              <p key={i}>
                {e.effectType} · {e.value} · đến {time(e.expiresAt)}
              </p>
            ))}
          </>
        )}
        {tab === 4 &&
          roles
            .filter((r) => p.roles.includes(r.id))
            .map((r) => (
              <article key={r.id}>
                {r.name}
                <small>
                  {!r.editable || (r.protected && !data.owner) ? 'Được bảo vệ' : 'Đang có'}
                </small>
              </article>
            ))}
        {tab === 4 && !data.roleEnabled && <p>Đang khóa chỉnh role trên Discord.</p>}
        {tab !== 0 && (tab !== 4 || data.roleEnabled) && (
          <Editor key={tab + '-' + tick} tab={tab} d={data} track={track} pending={!!job} />
        )}
        {tab === 2 && (
          <>
            <h3>30 giao dịch gần nhất</h3>
            {!transactions.length && 'Chưa có giao dịch.'}
            {transactions.map((t, i) => (
              <article key={i}>
                <div>
                  {t.reason}
                  <small>{new Date(t.createdAt).toLocaleString('vi-VN')}</small>
                </div>
                <b>{num(t.amount)}</b>
              </article>
            ))}
          </>
        )}
      </section>
      {data.owner && tab === 0 && (
        <section className="danger">
          <h2>
            <ShieldAlert />
            Reset dữ liệu cá nhân
          </h2>
          <p>
            Xóa tu luyện, tài sản, vật phẩm, hiệu ứng và trạng thái. Gỡ role thưởng được quản lý.
            Giữ lịch sử giao dịch, nhật ký và role thông thường.
          </p>
          <Editor tab={0} d={data} track={track} pending={!!job} />
        </section>
      )}
    </div>
  );
}
const kinds: Kind[][] = [
  ['reset'],
  ['xp', 'level', 'injury', 'seclusion', 'gate'],
  ['wallet', 'bank'],
  ['item'],
  ['role'],
];
function Editor({
  tab,
  d,
  track,
  pending,
}: {
  tab: number;
  d: Detail;
  track: (id: string) => void;
  pending: boolean;
}) {
  const [kind, choose] = useState<Kind>(kinds[tab][0]),
    [busy, lock] = useState(false),
    [error, warn] = useState('');
  const p = d.profile;
  const role = kind === 'role',
    item = kind === 'item',
    gate = kind === 'gate',
    duration = kind === 'injury' || kind === 'seclusion';
  const options = role
    ? d.roles
        .filter((r) => r.editable && (d.owner || !r.protected))
        .map((r) => ({
          id: r.id,
          name: (p.roles.includes(r.id) ? 'Gỡ ' : 'Thêm ') + r.name + ' · ' + r.id,
        }))
    : d.shop.map((s) => ({ id: String(s.id), name: s.name }));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget),
      ref = String(fields.get('ref') || ''),
      amount = Number(fields.get('amount') || 0);
    const mode = role
      ? p.roles.includes(ref)
        ? 'remove'
        : 'add'
      : gate
        ? d.gate
          ? 'remove'
          : 'add'
        : ((fields.get('mode') || 'set') as Edit['mode']);
    const edit: Edit = {
      kind,
      mode,
      ref,
      amount,
      expected: token(kind, ref, d.c, d.w, d.items, p.roles),
      reason: String(fields.get('reason') || '').trim(),
      confirm: String(fields.get('confirm') || ''),
    };
    const action = role
      ? options.find((o) => o.id === ref)?.name
      : gate
        ? d.gate
          ? 'Vượt bình cảnh'
          : 'Đưa tới bình cảnh tiếp theo'
        : kind === 'reset'
          ? 'Reset toàn bộ dữ liệu trò chơi'
          : labels[kind] +
            ' ' +
            (item ? options.find((o) => o.id === ref)?.name : '') +
            ' · ' +
            { add: 'Cộng', remove: 'Trừ', set: 'Đặt' }[mode] +
            ' ' +
            num(amount);
    if (!confirm(p.name + ' · ' + p.id + '\n' + action + '\nXác nhận thực hiện?')) return;
    lock(true);
    warn('');
    try {
      const result = await request('member?id=' + p.id, edit);
      track(result.job);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <form className="editor" onSubmit={submit}>
      {kinds[tab].length > 1 && (
        <label>
          Thông số
          <select value={kind} onChange={(e) => choose(e.target.value as Kind)}>
            {kinds[tab].map((k) => (
              <option key={k} value={k}>
                {labels[k]}
              </option>
            ))}
          </select>
        </label>
      )}
      {(role || item) && (
        <label>
          {labels[kind]}
          <select required name="ref" defaultValue="">
            <option value="">Chọn mục…</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'reset' ? (
        <label>
          Nhập Discord ID để xác nhận
          <input required name="confirm" autoComplete="off" pattern={p.id} />
        </label>
      ) : gate ? (
        <p>
          {d.gate
            ? 'Vượt bình cảnh, giữ XP dư.'
            : 'Chuyển đến bình cảnh tiếp theo, tăng XP đến ngưỡng nếu cần.'}
        </p>
      ) : role ? null : (
        <>
          {!duration && (
            <label>
              Thao tác
              <select name="mode">
                <option value="add">Cộng</option>
                <option value="remove">Trừ</option>
                <option value="set">Đặt chính xác</option>
              </select>
            </label>
          )}
          <label>
            {duration ? 'Số giờ (0 để hủy)' : 'Giá trị'}
            <input
              key={kind}
              type="number"
              name="amount"
              min="0"
              max={
                kind === 'seclusion'
                  ? d.cfg.seclusionMaxHours
                  : kind === 'injury'
                    ? 8760
                    : 2147483647
              }
              required
            />
          </label>
        </>
      )}
      <label className="reason">
        Lý do (tùy chọn)
        <input name="reason" maxLength={300} />
      </label>
      <button disabled={busy || pending}>
        {kind === 'reset' ? 'Reset dữ liệu' : role ? 'Cập nhật role' : 'Lưu thay đổi'}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
