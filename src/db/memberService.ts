import {syncCultivationRoles} from '../modules/cultivation/cultivationService.js';
import { Events, type Guild } from 'discord.js';
import { fold, type RoleInfo } from '../core/memberEdit.js';
import { logger } from '../logger.js';
import { prisma, workerSecret } from './prisma.js';
import { processJob } from './memberJobs.js';

import { protectedRole, profile } from './memberRoles.js';
async function push(directory: object) {
  const r = await fetch(new URL('/v1', process.env.D1_WORKER_URL), {
    method: 'POST',
    headers: { authorization: 'Bearer ' + workerSecret(), 'content-type': 'application/json' },
    body: JSON.stringify({ directory }),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  if (!r.ok || !((await r.json()) as { ok?: boolean }).ok) throw Error('Directory sync failed');
}
export function startMemberService(guild: Guild) {
  let refresh = 0,
    busy = false,
    catalog = '',
    dirty = true;
  const sent = new Map<string, string>();
  const mark = () => {
    dirty = true;
  };
  const client = guild.client;
  let active = new Set<string>();
  const pending = new Map<string, boolean>();
  function membership(m: { id: string; guild: Guild }, present: boolean) {
    if (m.guild.id !== guild.id) return;
    pending.set(m.id, present);
    mark();
  }
  client
    .on(Events.GuildMemberAdd, (m) => {
      membership(m,true);
      if (m.guild.id===guild.id && !m.user.bot) {
        void syncCultivationRoles(m).catch(err=>logger.warn({err},'Join role sync failed'));
      }
    })
    .on(Events.GuildMemberRemove, (m) => membership(m, false))
    .on(Events.GuildMemberUpdate, mark)
    .on(Events.UserUpdate, mark)
    .on(Events.GuildRoleUpdate, mark)
    .on(Events.GuildRoleCreate, mark)
    .on(Events.GuildRoleDelete, mark)
    .on(Events.ShardResume, () => {
      refresh = 0;
    });
  async function publish() {
    const full = Date.now() >= refresh;
    if (!full && !dirty) return;
    if (full) {
      pending.clear();
      active = new Set((await guild.members.fetch()).keys());
    }
    for (const [id, present] of pending) {
      if (present) active.add(id);
      else active.delete(id);
    }
    pending.clear();
    dirty = false;
    const admins = new Set((await prisma.adminRole.findMany()).map((r) => r.roleId));
    const roles: RoleInfo[] = guild.roles.cache
      .filter((r) => r.id !== guild.id)
      .sort((a, b) => b.position - a.position)
      .map((r) => ({
        id: r.id,
        name: r.name,
        color:r.color?r.hexColor:undefined,
        editable: r.editable && !r.managed,
        protected: protectedRole(r, admins),
      }));
    const next = JSON.stringify(roles);
    const current = new Map<string, string>();
    const rows = [];
    for (const m of guild.members.cache.values()) {
      if (!active.has(m.id)) continue;
      const p = profile(m),
        value = JSON.stringify(p);
      current.set(m.id, value);
      if (sent.get(m.id) !== value)
        rows.push({ id: m.id, profile: value, search: fold([p.name, p.username, p.id].join(' ')) });
    }
    for (let i = 0; i < rows.length; i += 100)
      await push({ rows: rows.slice(i, i + 100), remove: [] });
    const remove = [...sent.keys()].filter((id) => !current.has(id));
    if (full || remove.length || next !== catalog)
      await push({ rows: [], remove, catalog: next, keep: full ? [...current.keys()] : undefined });
    catalog = next;
    sent.clear();
    for (const [id, value] of current) sent.set(id, value);
    if (full) refresh = Date.now() + 900000;
  }
  async function run() {
    if (busy || !client.isReady()) return;
    busy = true;
    try {
      const jobs = await prisma.memberJob.findMany({
        where: { status: { in: ['pending', 'roles'] } },
        orderBy: { stamp: 'asc' },
        take: 5,
      });
      if (jobs.length < 5)
        jobs.push(
          ...(await prisma.memberJob.findMany({
            where: { status: 'importRole' },
            orderBy: { stamp: 'asc' },
            take: 5 - jobs.length,
          })),
        );
      for (const job of jobs) {
        await processJob(guild, job);
        dirty = true;
      }
      await publish();
    } catch (err) {
      dirty = true;
      logger.warn({ err }, 'Dashboard members sync failed');
    } finally {
      busy = false;
    }
  }
  void run();
  setInterval(run, 10000).unref();
}
