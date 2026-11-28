// Timetable logic: Tehran time, sessions from weekly slots, conflict detection, make-up suggestions.
// Iran has no daylight saving time since 2022, so Tehran is always UTC+03:30.
import type { PayloadRequest, Where } from 'payload'

type Doc = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
export const DAY = 864e5
const OFF = 210 * 60000

export const tParts = (ms: number) => {
  const d = new Date(ms + OFF)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: (d.getUTCDay() + 1) % 7, h: d.getUTCHours(), min: d.getUTCMinutes() }
}
/** Start (UTC ms) of a Tehran calendar day given as YYYY-MM-DD. */
export const dayStart = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return Date.UTC(y, m - 1, d) - OFF }
export const ymdOf = (ms: number) => { const p = tParts(ms); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}` }
export const todayStart = (ms = Date.now()) => dayStart(ymdOf(ms))
/** Minutes after midnight for "HH:mm". */
export const hm = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m }
export const minuteOfDay = (ms: number) => { const p = tParts(ms); return p.h * 60 + p.min }
export const validYmd = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymdOf(dayStart(s)) === s
export const validHm = (s: unknown): s is string => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
/** Saturday-first week start (Tehran) for a moment. */
export const weekStart = (ms: number) => { const d = todayStart(ms); return d - tParts(d + 12 * 3600e3).wd * DAY }

export type Slot = { weekday: number; start: string; minutes: number }
export type Interval = { start: number; end: number }
const overlap = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end

/** Planned occurrences of a class's weekly slots in [from, to], clipped to the class's date range. */
export function planned(cls: Doc, from: number, to: number): Interval[] {
  const out: Interval[] = []
  const first = Math.max(dayStart(cls.startDate), todayStart(from))
  const last = Math.min(dayStart(cls.endDate), to)
  for (let day = first; day <= last; day += DAY) {
    const wd = tParts(day + 12 * 3600e3).wd
    for (const s of (cls.slots ?? []) as Slot[]) {
      if (s.weekday !== wd) continue
      const start = day + hm(s.start) * 60000
      if (start >= from && start <= to) out.push({ start, end: start + s.minutes * 60000 })
    }
  }
  return out.sort((a, b) => a.start - b.start)
}

const idOf = (v: unknown) => (v && typeof v === 'object' ? (v as Doc).id : v) as number | undefined
export const studentIdsOf = (cls: Doc) => ((cls.students ?? []) as unknown[]).map(idOf).filter((x): x is number => typeof x === 'number')

export type Conflict = { start: string; end: string; className: string; who: string }
type Party = { teacherId: number; studentIds: number[]; room?: string | null; excludeClassId?: number | null; excludeSessionIds?: (number | string)[] }

/** Scheduled sessions in [from, to] that would clash with the given teacher, students or room. */
async function busy(req: PayloadRequest, from: number, to: number, party: Party) {
  const r = await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 1, limit: 5000, pagination: false,
    where: { and: [{ status: { equals: 'scheduled' } }, { startsAt: { less_than: new Date(to).toISOString() } }, { endsAt: { greater_than: new Date(from).toISOString() } }] } })
  const ex = new Set((party.excludeSessionIds ?? []).map(String))
  const students = new Set(party.studentIds)
  return r.docs.filter((s) => {
    const c = s.class as Doc
    if (!c || typeof c !== 'object' || ex.has(String(s.id)) || (party.excludeClassId && c.id === party.excludeClassId) || c.status === 'archived') return false
    return idOf(c.teacher) === party.teacherId || studentIdsOf(c).some((id) => students.has(id)) || (!!party.room && c.mode === 'in-person' && c.room === party.room)
  }).map((s) => ({ start: new Date(s.startsAt as string).getTime(), end: new Date(s.endsAt as string).getTime(), cls: s.class as Doc }))
}

/** Conflicts for a set of intervals. Student names are looked up only for the clashes found. */
export async function conflicts(req: PayloadRequest, intervals: Interval[], party: Party, limit = 8): Promise<Conflict[]> {
  if (!intervals.length) return []
  const from = Math.min(...intervals.map((i) => i.start)), to = Math.max(...intervals.map((i) => i.end))
  const others = await busy(req, from, to, party)
  const found: { iv: Interval; o: (typeof others)[number]; whoIds: number[]; teacher: boolean; room: boolean }[] = []
  for (const iv of intervals) for (const o of others) {
    if (!overlap(iv, o)) continue
    const teacher = idOf(o.cls.teacher) === party.teacherId
    const whoIds = studentIdsOf(o.cls).filter((id) => party.studentIds.includes(id))
    const room = !!party.room && o.cls.mode === 'in-person' && o.cls.room === party.room
    found.push({ iv, o, whoIds, teacher, room })
    if (found.length >= limit) break
  }
  const ids = [...new Set(found.flatMap((f) => f.whoIds))]
  const names = new Map<number, string>()
  if (ids.length) {
    const m = await req.payload.find({ collection: 'members', overrideAccess: true, req, depth: 0, limit: ids.length, where: { id: { in: ids } } })
    for (const d of m.docs) names.set(d.id as number, d.name as string)
  }
  return found.map((f) => ({
    start: new Date(f.iv.start).toISOString(), end: new Date(f.iv.end).toISOString(), className: `${f.o.cls.title} ${f.o.cls.level}`,
    who: [f.teacher ? 'استاد' : null, f.room ? `اتاق ${party.room}` : null, ...f.whoIds.map((id) => names.get(id) ?? 'یک زبان‌آموز')].filter(Boolean).join('، '),
  }))
}

/** Rebuilds the future regular sessions of a class from its slots (cancelled and moved sessions are kept). */
export async function syncSessions(req: PayloadRequest, cls: Doc, { dryRun = false } = {}) {
  const now = Date.now()
  const horizon = now + 26 * 7 * DAY
  const existing = (await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 0, limit: 5000, pagination: false,
    where: { and: [{ class: { equals: cls.id } }, { startsAt: { greater_than: new Date(now).toISOString() } }] } })).docs
  const keep = existing.filter((s) => s.kind !== 'regular' || s.status === 'cancelled' || s.movedFrom)
  const taken = new Set(keep.filter((s) => s.kind === 'regular').map((s) => new Date((s.movedFrom ?? s.startsAt) as string).getTime()))
  const plan = cls.status === 'active' ? planned(cls, now, horizon).filter((p) => !taken.has(p.start)) : []
  const clashes = await conflicts(req, plan, { teacherId: idOf(cls.teacher)!, studentIds: studentIdsOf(cls), room: cls.room, excludeClassId: cls.id })
  if (dryRun || clashes.length) return { created: 0, conflicts: clashes, planned: plan.length }
  // archived: every future session goes (make-ups and extras too); otherwise only plain regular ones are rebuilt
  const drop = existing.filter((s) => s.status === 'scheduled' && (cls.status === 'archived' || (s.kind === 'regular' && !s.movedFrom)))
  if (drop.length) await req.payload.delete({ collection: 'class-sessions', overrideAccess: true, req, where: { id: { in: drop.map((d) => d.id) } } })
  for (const p of plan) {
    await req.payload.create({ collection: 'class-sessions', overrideAccess: true, req, depth: 0,
      data: { class: cls.id, startsAt: new Date(p.start).toISOString(), endsAt: new Date(p.end).toISOString(), status: 'scheduled', kind: 'regular' } })
  }
  return { created: plan.length, conflicts: [], planned: plan.length }
}

/**
 * Make-up time suggestions for a cancelled session: the next 14 days, 08:00–22:00 Tehran, 30-minute grid.
 * A suggestion is "free" when the teacher, every student and the room are free. Ranked by: the class's usual time of
 * day, sooner first, Fridays last. When few fully-free times exist, the best "teacher free" times are added with the
 * number of students who would miss it.
 */
export async function suggestions(req: PayloadRequest, cls: Doc, minutes: number, excludeSessionIds: (number | string)[] = []) {
  const now = Date.now()
  const earliest = Math.ceil((now + 2 * 3600e3) / 1800e3) * 1800e3
  const to = todayStart(now) + 15 * DAY
  const teacherId = idOf(cls.teacher)!
  const studentIds = studentIdsOf(cls)
  const others = await busy(req, earliest, to, { teacherId, studentIds, room: cls.room, excludeSessionIds })
  const usual = ((cls.slots ?? []) as Slot[]).map((s) => hm(s.start))
  const dur = minutes * 60000
  const free: { start: string; end: string; score: number; missing: number }[] = []
  const partial: typeof free = []
  for (let day = todayStart(now); day < to; day += DAY) {
    const wd = tParts(day + 12 * 3600e3).wd
    for (let m = 8 * 60; m + minutes <= 22 * 60; m += 30) {
      const iv = { start: day + m * 60000, end: day + m * 60000 + dur }
      if (iv.start < earliest) continue
      const hits = others.filter((o) => overlap(iv, o))
      if (hits.some((o) => idOf(o.cls.teacher) === teacherId || (!!cls.room && cls.mode === 'in-person' && o.cls.room === cls.room && o.cls.mode === 'in-person'))) continue
      const missing = new Set(hits.flatMap((o) => studentIdsOf(o.cls).filter((id) => studentIds.includes(id)))).size
      const near = usual.length ? Math.min(...usual.map((u) => Math.abs(u - m))) : 120
      const score = (iv.start - now) / DAY + near / 60 + (wd === 6 ? 6 : 0) + missing * 3
      const row = { start: new Date(iv.start).toISOString(), end: new Date(iv.end).toISOString(), score: Math.round(score * 10) / 10, missing }
      ;(missing ? partial : free).push(row)
    }
  }
  const pick = (xs: typeof free, n: number) => {
    // at most two suggestions per day, so the list offers real alternatives
    const perDay = new Map<string, number>(), out: typeof free = []
    for (const x of xs.sort((a, b) => a.score - b.score)) {
      const k = ymdOf(new Date(x.start).getTime())
      if ((perDay.get(k) ?? 0) >= 2) continue
      // alternatives on the same day must be at least 90 minutes apart
      if (out.some((o) => Math.abs(new Date(o.start).getTime() - new Date(x.start).getTime()) < 90 * 60000)) continue
      perDay.set(k, (perDay.get(k) ?? 0) + 1); out.push(x)
      if (out.length >= n) break
    }
    return out
  }
  const best = pick(free, 6)
  return { free: best, partial: best.length < 3 ? pick(partial, 3) : [] }
}

export const between = (from: number, to: number): Where => ({ and: [{ startsAt: { greater_than_equal: new Date(from).toISOString() } }, { startsAt: { less_than: new Date(to).toISOString() } }] })
