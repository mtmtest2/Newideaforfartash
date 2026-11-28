// /api/school/* — classes, enrolment, timetable, cancellations, make-ups and reports.
// Internal key only (the website server); Caddy blocks it on the CMS domain. Who may do what:
//   owner, supervisor ........ everything here (school.manage)
//   support .................. read classes/timetable (school.read)
//   teacher .................. own classes and sessions; may report a session as "not held"
//   member (student) ......... own classes and sessions
import type { Endpoint, PayloadRequest, Where } from 'payload'
import { can } from '../access/permissions'
import { internalCall, json, fail, body } from '../identity/util'
import { faDateTime } from '../lib/labels'
import { COLORS, LANGS, LEVELS } from './collections'
import { between, conflicts, DAY, hm, planned, studentIdsOf, suggestions, syncSessions, tParts, todayStart, validHm, validYmd, weekStart, ymdOf, type Slot } from './logic'

type Doc = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const LANG = Object.fromEntries(LANGS.map((l) => [l.value, l.label]))
const idOf = (v: unknown) => (v && typeof v === 'object' ? (v as Doc).id : v) as number
const iso = (ms: number) => new Date(ms).toISOString()
const ms = (v: unknown) => new Date(v as string).getTime()

/* ---------- who is calling ---------- */
type Who = { kind: 'staff' | 'member'; id: number; name: string; role?: string }
function who(req: PayloadRequest): Who | null {
  const u = req.user as Doc | null
  if (!u || u.active === false) return null
  if (u.collection === 'staff') return { kind: 'staff', id: u.id, name: u.name, role: u.role }
  if (u.collection === 'members') return { kind: 'member', id: u.id, name: u.name }
  return null
}
const manage = (req: PayloadRequest) => can(req, 'school.manage')
const readAll = (req: PayloadRequest) => can(req, 'school.read')
const forbid = () => fail(403, 'forbidden', 'دسترسی ندارید.')
const guard = (fn: (req: PayloadRequest, me: Who) => Promise<Response>) => async (req: PayloadRequest) => {
  if (!internalCall(req)) return fail(404, 'not_found', 'Not found')
  const me = who(req)
  if (!me) return fail(401, 'unauthenticated', 'وارد نشده‌اید.')
  try { return await fn(req, me) } catch (e) {
    req.payload.logger.error({ err: e, msg: 'school endpoint failed' })
    return fail(500, 'server_error', 'خطای سرور؛ چند لحظه بعد دوباره امتحان کنید.')
  }
}
const param = (req: PayloadRequest, k = 'id') => { const n = Number((req.routeParams as Doc)?.[k]); return Number.isInteger(n) && n > 0 ? n : null }
const qp = (req: PayloadRequest) => new URL(req.url ?? 'http://x').searchParams

async function audit(req: PayloadRequest, me: Who, action: string, entity: string, entityId: number | string, summary: string, after?: unknown) {
  await req.payload.create({ collection: 'audit-logs', overrideAccess: true, req, context: { skipAudit: true }, data: {
    action, entity, entityId: String(entityId), summary, actor: me.kind === 'staff' ? me.id : undefined, actorLabel: `${me.kind === 'staff' ? 'staff' : 'members'}:${me.id}`,
    actorName: me.name, actorRole: me.role ?? me.kind, after: (after ?? null) as never, result: 'success' } })
}

/* ---------- DTOs ---------- */
const teacherOf = (c: Doc) => (c.teacher && typeof c.teacher === 'object' ? { id: c.teacher.id, name: c.teacher.name } : { id: c.teacher, name: '' })
export function classDTO(c: Doc, opts: { private?: boolean } = {}) {
  return {
    id: c.id, title: c.title, language: c.language, languageLabel: LANG[c.language] ?? c.language, level: c.level, teacher: teacherOf(c),
    capacity: c.capacity, count: studentIdsOf(c).length, mode: c.mode, room: c.room ?? null, startDate: c.startDate, endDate: c.endDate,
    slots: ((c.slots ?? []) as Slot[]).map((s) => ({ weekday: s.weekday, start: s.start, minutes: s.minutes })), status: c.status, color: c.color ?? 'lime',
    notes: opts.private ? c.notes ?? '' : undefined, meetingUrl: opts.private ? c.meetingUrl ?? null : undefined,
  }
}
export function sessionDTO(s: Doc, c?: Doc) {
  const cls = c ?? (s.class as Doc)
  const now = Date.now()
  const state = s.status === 'cancelled' ? 'cancelled' : ms(s.endsAt) < now ? 'held' : ms(s.startsAt) <= now ? 'live' : 'scheduled'
  return {
    id: s.id, classId: cls?.id ?? s.class, title: cls?.title, level: cls?.level, color: cls?.color ?? 'lime', teacherName: cls ? teacherOf(cls).name : '',
    startsAt: s.startsAt, endsAt: s.endsAt, state, kind: s.kind, makeupFor: idOf(s.makeupFor) ?? null, makeup: idOf(s.makeup) ?? null,
    cancelReason: s.cancelReason ?? null, cancelledBy: s.cancelledBy ?? null, movedFrom: s.movedFrom ?? null, mode: cls?.mode, room: cls?.room ?? null,
  }
}
const memberRow = (m: Doc) => ({ id: m.id, name: m.name, username: m.username, phone: m.phone ?? null })

/* ---------- validation ---------- */
type ClassInput = Partial<{ title: string; language: string; level: string; teacher: number; capacity: number; mode: string; room: string | null; meetingUrl: string | null;
  startDate: string; endDate: string; slots: Slot[]; status: string; color: string; notes: string; students: number[] }>
async function readClassInput(req: PayloadRequest, b: Doc, partial: boolean): Promise<{ data: ClassInput } | { error: string }> {
  const d: ClassInput = {}
  const has = (k: string) => b[k] !== undefined
  if (!partial || has('title')) { const t = typeof b.title === 'string' ? b.title.replace(/\s+/g, ' ').trim() : ''; if (t.length < 2 || t.length > 80) return { error: 'عنوان کلاس را بنویسید (۲ تا ۸۰ نویسه).' }; d.title = t }
  if (!partial || has('language')) { if (!LANG[b.language]) return { error: 'زبان را انتخاب کنید.' }; d.language = b.language }
  if (!partial || has('level')) { if (!LEVELS.includes(b.level)) return { error: 'سطح را انتخاب کنید.' }; d.level = b.level }
  if (!partial || has('teacher')) {
    const t = Number(b.teacher)
    const st = Number.isInteger(t) ? (await req.payload.find({ collection: 'staff', overrideAccess: true, req, depth: 0, limit: 1, where: { and: [{ id: { equals: t } }, { role: { equals: 'teacher' } }, { active: { not_equals: false } }] } })).docs[0] : null
    if (!st) return { error: 'استاد را انتخاب کنید (فقط اساتید فعال).' }
    d.teacher = t
  }
  if (!partial || has('capacity')) { const n = Number(b.capacity); if (!Number.isInteger(n) || n < 1 || n > 60) return { error: 'ظرفیت باید بین ۱ تا ۶۰ نفر باشد.' }; d.capacity = n }
  if (!partial || has('mode')) { if (!['online', 'in-person'].includes(b.mode)) return { error: 'نوع برگزاری را انتخاب کنید.' }; d.mode = b.mode }
  if (has('room')) { const r = typeof b.room === 'string' ? b.room.trim().slice(0, 40) : ''; d.room = r || null }
  if (has('meetingUrl')) {
    const u = typeof b.meetingUrl === 'string' ? b.meetingUrl.trim() : ''
    if (u && (!/^https:\/\/[^\s]{4,300}$/.test(u))) return { error: 'لینک کلاس آنلاین باید با https:// شروع شود.' }
    d.meetingUrl = u || null
  }
  if (!partial || has('startDate') || has('endDate')) {
    if (!validYmd(b.startDate) || !validYmd(b.endDate)) return { error: 'تاریخ شروع و پایان را درست وارد کنید.' }
    const span = (Date.parse(b.endDate) - Date.parse(b.startDate)) / DAY
    if (span < 0) return { error: 'تاریخ پایان باید بعد از تاریخ شروع باشد.' }
    if (span > 400) return { error: 'هر دوره حداکثر ۴۰۰ روز است.' }
    d.startDate = b.startDate; d.endDate = b.endDate
  }
  if (!partial || has('slots')) {
    const raw = Array.isArray(b.slots) ? b.slots : []
    if (!raw.length || raw.length > 7) return { error: 'دست‌کم یک جلسه در هفته تعریف کنید (حداکثر ۷).' }
    const slots: Slot[] = []
    for (const s of raw) {
      const wd = Number(s?.weekday), m = Number(s?.minutes)
      if (!Number.isInteger(wd) || wd < 0 || wd > 6 || !validHm(s?.start) || !Number.isInteger(m) || m < 30 || m > 240) return { error: 'روز، ساعت (۰۶:۰۰ تا ۲۲:۰۰) و مدت جلسه (۳۰ تا ۲۴۰ دقیقه) را بررسی کنید.' }
      const st = hm(s.start)
      if (st < 6 * 60 || st + m > 23 * 60) return { error: 'جلسه‌ها باید بین ساعت ۶ صبح و ۱۱ شب باشند.' }
      slots.push({ weekday: wd, start: s.start, minutes: m })
    }
    for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i], c = slots[j]
      if (a.weekday === c.weekday && hm(a.start) < hm(c.start) + c.minutes && hm(c.start) < hm(a.start) + a.minutes) return { error: 'دو جلسهٔ این کلاس در یک روز با هم تداخل دارند.' }
    }
    d.slots = slots
  }
  if (has('status')) { if (!['active', 'paused', 'archived'].includes(b.status)) return { error: 'وضعیت نامعتبر است.' }; d.status = b.status }
  if (has('color')) { if (!COLORS.includes(b.color)) return { error: 'رنگ نامعتبر است.' }; d.color = b.color }
  if (has('notes')) d.notes = typeof b.notes === 'string' ? b.notes.slice(0, 500) : ''
  if (!partial && has('students')) {
    const ids = Array.isArray(b.students) ? [...new Set(b.students.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))] as number[] : []
    d.students = ids
  }
  return { data: d }
}
async function activeMembers(req: PayloadRequest, ids: number[]) {
  if (!ids.length) return []
  return (await req.payload.find({ collection: 'members', overrideAccess: true, req, depth: 0, limit: ids.length, where: { and: [{ id: { in: ids } }, { active: { not_equals: false } }] } })).docs
}
const conflictResponse = (c: unknown[]) => fail(409, 'conflict', 'این برنامه با کلاس‌های دیگر تداخل دارد.', { conflicts: c })
const futureTime = (v: unknown) => {
  const t = ms(v)
  if (!Number.isFinite(t) || t < Date.now() + 10 * 60000 || t > Date.now() + 120 * DAY) return null
  const m = tParts(t).h * 60 + tParts(t).min
  return m >= 6 * 60 && m <= 22 * 60 ? t : null
}

/* ---------- reads ---------- */
async function loadClass(req: PayloadRequest, id: number) {
  return (await req.payload.find({ collection: 'classes', overrideAccess: true, req, depth: 1, limit: 1, where: { id: { equals: id } } })).docs[0] as Doc | undefined
}
/** Can this caller see this class? staff with school.read; its teacher; its students. */
const canSee = (req: PayloadRequest, me: Who, c: Doc) => readAll(req) || (me.kind === 'staff' && me.role === 'teacher' && idOf(c.teacher) === me.id) || (me.kind === 'member' && studentIdsOf(c).includes(me.id))

const meta: Endpoint = { path: '/school/meta', method: 'get', handler: guard(async (req) => {
  if (!readAll(req)) return forbid()
  const t = await req.payload.find({ collection: 'staff', overrideAccess: true, req, depth: 0, limit: 200, sort: 'name', where: { and: [{ role: { equals: 'teacher' } }, { active: { not_equals: false } }] } })
  const rooms = (await req.payload.find({ collection: 'classes', overrideAccess: true, req, depth: 0, limit: 500, pagination: false, where: { room: { exists: true } } })).docs.map((c) => c.room).filter(Boolean)
  return json({ teachers: t.docs.map((d) => ({ id: d.id, name: d.name })), languages: LANGS, levels: LEVELS, colors: COLORS, rooms: [...new Set(rooms)], canManage: manage(req) })
}) }

const listClasses: Endpoint = { path: '/school/classes', method: 'get', handler: guard(async (req) => {
  if (!readAll(req)) return forbid()
  const status = qp(req).get('status')
  const where: Where | undefined = status && ['active', 'paused', 'archived'].includes(status) ? { status: { equals: status } } : { status: { not_equals: 'archived' } }
  const cs = (await req.payload.find({ collection: 'classes', overrideAccess: true, req, depth: 1, limit: 500, pagination: false, sort: 'title', where })).docs as Doc[]
  const now = Date.now()
  const ss = cs.length ? (await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 0, limit: 10000, pagination: false,
    where: { and: [{ class: { in: cs.map((c) => c.id) } }, { startsAt: { greater_than: iso(now - 60 * DAY) } }] } })).docs as Doc[] : []
  return json({ docs: cs.map((c) => {
    const mine = ss.filter((s) => idOf(s.class) === c.id)
    const next = mine.filter((s) => s.status === 'scheduled' && ms(s.startsAt) > now).sort((a, b) => ms(a.startsAt) - ms(b.startsAt))[0]
    const pending = mine.filter((s) => s.status === 'cancelled' && !s.makeup).length
    return { ...classDTO(c), next: next ? next.startsAt : null, pendingMakeups: pending, weeklyMinutes: ((c.slots ?? []) as Slot[]).reduce((a, s) => a + s.minutes, 0) }
  }) })
}) }

const getClass: Endpoint = { path: '/school/classes/:id', method: 'get', handler: guard(async (req, me) => {
  const id = param(req); const c = id && await loadClass(req, id)
  if (!c || !canSee(req, me, c)) return fail(404, 'not_found', 'کلاس پیدا نشد.')
  const staffView = me.kind === 'staff'
  const students = staffView ? (await req.payload.find({ collection: 'members', overrideAccess: true, req, depth: 0, limit: 200, where: { id: { in: studentIdsOf(c).length ? studentIdsOf(c) : [0] } } })).docs.map(memberRow) : []
  const now = Date.now()
  const ss = (await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 0, limit: 2000, pagination: false, sort: 'startsAt',
    where: { and: [{ class: { equals: c.id } }, { startsAt: { greater_than: iso(now - 45 * DAY) } }, { startsAt: { less_than: iso(now + 90 * DAY) } }] } })).docs as Doc[]
  return json({ class: classDTO(c, { private: staffView || true }), students, sessions: ss.map((s) => sessionDTO(s, c)), canManage: manage(req) })
}) }

const sessions: Endpoint = { path: '/school/sessions', method: 'get', handler: guard(async (req) => {
  if (!readAll(req)) return forbid()
  const sp = qp(req)
  const from = Number.isFinite(ms(sp.get('from'))) ? ms(sp.get('from')) : weekStart(Date.now())
  const to = Math.min(Number.isFinite(ms(sp.get('to'))) ? ms(sp.get('to')) : from + 7 * DAY, from + 42 * DAY)
  const and: Where[] = [between(from, to)]
  const classId = Number(sp.get('class'))
  if (Number.isInteger(classId) && classId > 0) and.push({ class: { equals: classId } })
  const teacher = Number(sp.get('teacher'))
  if (Number.isInteger(teacher) && teacher > 0) {
    const ids = (await req.payload.find({ collection: 'classes', overrideAccess: true, req, depth: 0, limit: 500, pagination: false, where: { teacher: { equals: teacher } } })).docs.map((c) => c.id)
    and.push({ class: { in: ids.length ? ids : [0] } })
  }
  const r = await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 2, limit: 3000, pagination: false, sort: 'startsAt', where: { and } })
  return json({ from: iso(from), to: iso(to), docs: r.docs.filter((s) => (s.class as Doc)?.status !== 'archived').map((s) => sessionDTO(s)) })
}) }

/** The caller's own timetable: a teacher's classes, or a student's. */
const mine: Endpoint = { path: '/school/mine', method: 'get', handler: guard(async (req, me) => {
  const where: Where = me.kind === 'member' ? { and: [{ students: { in: [me.id] } }, { status: { not_equals: 'archived' } }] }
    : me.role === 'teacher' ? { and: [{ teacher: { equals: me.id } }, { status: { not_equals: 'archived' } }] } : { id: { equals: 0 } }
  const cs = (await req.payload.find({ collection: 'classes', overrideAccess: true, req, depth: 1, limit: 100, pagination: false, where })).docs as Doc[]
  const sp = qp(req)
  const from = Number.isFinite(ms(sp.get('from'))) ? ms(sp.get('from')) : weekStart(Date.now())
  const to = Math.min(Number.isFinite(ms(sp.get('to'))) ? ms(sp.get('to')) : from + 7 * DAY, from + 42 * DAY)
  const ss = cs.length ? (await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 0, limit: 2000, pagination: false, sort: 'startsAt',
    where: { and: [{ class: { in: cs.map((c) => c.id) } }, between(from, to)] } })).docs as Doc[] : []
  const byId = new Map(cs.map((c) => [c.id, c]))
  return json({ classes: cs.map((c) => classDTO(c, { private: true })), sessions: ss.map((s) => sessionDTO(s, byId.get(idOf(s.class)))), from: iso(from), to: iso(to) })
}) }

const makeups: Endpoint = { path: '/school/makeups', method: 'get', handler: guard(async (req) => {
  if (!readAll(req)) return forbid()
  const now = Date.now()
  const cancelled = (await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 2, limit: 500, pagination: false, sort: 'startsAt',
    where: { and: [{ status: { equals: 'cancelled' } }, { startsAt: { greater_than: iso(now - 60 * DAY) } }] } })).docs as Doc[]
  const makeupsUpcoming = (await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 2, limit: 200, pagination: false, sort: 'startsAt',
    where: { and: [{ kind: { equals: 'makeup' } }, { status: { equals: 'scheduled' } }, { startsAt: { greater_than: iso(now - DAY) } }] } })).docs as Doc[]
  const pending = cancelled.filter((s) => !s.makeup || (typeof s.makeup === 'object' && s.makeup.status === 'cancelled'))
  return json({ pending: pending.filter((s) => (s.class as Doc)?.status !== 'archived').map((s) => ({ ...sessionDTO(s), students: studentIdsOf(s.class as Doc).length })),
    upcoming: makeupsUpcoming.filter((s) => (s.class as Doc)?.status === 'active').map((s) => sessionDTO(s)) })
}) }

const suggest: Endpoint = { path: '/school/sessions/:id/suggest', method: 'get', handler: guard(async (req) => {
  if (!manage(req)) return forbid()
  const id = param(req)
  const s = id && (await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 2, limit: 1, where: { id: { equals: id } } })).docs[0] as Doc | undefined
  if (!s) return fail(404, 'not_found', 'جلسه پیدا نشد.')
  const minutes = Math.round((ms(s.endsAt) - ms(s.startsAt)) / 60000)
  return json({ minutes, ...(await suggestions(req, s.class as Doc, minutes, [s.id])) })
}) }

const students: Endpoint = { path: '/school/students', method: 'get', handler: guard(async (req) => {
  if (!readAll(req)) return forbid()
  const sp = qp(req)
  const q = (sp.get('q') ?? '').trim().slice(0, 60)
  const onlyFree = sp.get('filter') === 'unassigned'
  const classes = (await req.payload.find({ collection: 'classes', overrideAccess: true, req, depth: 0, limit: 500, pagination: false, where: { status: { not_equals: 'archived' } } })).docs as Doc[]
  const of = new Map<number, { id: number; title: string; level: string }[]>()
  for (const c of classes) for (const sid of studentIdsOf(c)) of.set(sid, [...(of.get(sid) ?? []), { id: c.id, title: c.title, level: c.level }])
  const and: Where[] = [{ active: { not_equals: false } }]
  if (q) and.push({ or: [{ name: { like: q } }, { username: { like: q.toLowerCase() } }, { phone: { like: q.replace(/[^0-9]/g, '') || '__none__' } }] })
  const all = (await req.payload.find({ collection: 'members', overrideAccess: true, req, depth: 0, limit: 1000, pagination: false, sort: '-createdAt', where: { and } })).docs as Doc[]
  const rows = all.map((m) => ({ ...memberRow(m), createdAt: m.createdAt, classes: of.get(m.id) ?? [] })).filter((r) => !onlyFree || !r.classes.length)
  return json({ docs: rows.slice(0, 200), total: rows.length, members: all.length, unassigned: all.filter((m) => !of.has(m.id)).length })
}) }

const teachers: Endpoint = { path: '/school/teachers', method: 'get', handler: guard(async (req) => {
  if (!readAll(req)) return forbid()
  const now = Date.now()
  const t = (await req.payload.find({ collection: 'staff', overrideAccess: true, req, depth: 0, limit: 200, sort: 'name', where: { and: [{ role: { equals: 'teacher' } }, { active: { not_equals: false } }] } })).docs as Doc[]
  const classes = (await req.payload.find({ collection: 'classes', overrideAccess: true, req, depth: 0, limit: 500, pagination: false, where: { status: { equals: 'active' } } })).docs as Doc[]
  const ss = (await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 1, limit: 10000, pagination: false,
    where: { and: [{ startsAt: { greater_than: iso(now - 30 * DAY) } }, { startsAt: { less_than: iso(now + 7 * DAY) } }] } })).docs as Doc[]
  return json({ docs: t.map((x) => {
    const mineC = classes.filter((c) => idOf(c.teacher) === x.id)
    const mineS = ss.filter((s) => idOf((s.class as Doc)?.teacher) === x.id)
    const held = mineS.filter((s) => s.status === 'scheduled' && ms(s.endsAt) < now)
    return {
      id: x.id, name: x.name, classes: mineC.length, students: mineC.reduce((a, c) => a + studentIdsOf(c).length, 0),
      weeklyMinutes: mineC.reduce((a, c) => a + ((c.slots ?? []) as Slot[]).reduce((b, s) => b + s.minutes, 0), 0),
      next7: mineS.filter((s) => s.status === 'scheduled' && ms(s.startsAt) > now).length,
      held30: held.length, cancelled30: mineS.filter((s) => s.status === 'cancelled' && ms(s.startsAt) < now).length,
      heldMinutes30: held.reduce((a, s) => a + (ms(s.endsAt) - ms(s.startsAt)) / 60000, 0),
    }
  }) })
}) }

const reports: Endpoint = { path: '/school/reports', method: 'get', handler: guard(async (req) => {
  if (!can(req, 'reports.read')) return forbid()
  const now = Date.now()
  const w0 = weekStart(now) - 7 * 7 * DAY // 8 weeks incl. the current one
  const ss = (await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 0, limit: 20000, pagination: false,
    where: { and: [{ startsAt: { greater_than_equal: iso(w0) } }, { startsAt: { less_than: iso(now) } }] } })).docs as Doc[]
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const a = w0 + i * 7 * DAY, b = a + 7 * DAY
    const inW = ss.filter((s) => ms(s.startsAt) >= a && ms(s.startsAt) < b)
    const held = inW.filter((s) => s.status === 'scheduled' && ms(s.endsAt) < now)
    return { start: iso(a), label: ymdOf(a), held: held.filter((s) => s.kind !== 'makeup').length, makeup: held.filter((s) => s.kind === 'makeup').length,
      cancelled: inW.filter((s) => s.status === 'cancelled').length }
  })
  const members = (await req.payload.find({ collection: 'members', overrideAccess: true, req, depth: 0, limit: 20000, pagination: false, select: { createdAt: true } as never,
    where: { createdAt: { greater_than_equal: iso(w0) } } })).docs as Doc[]
  const signups = weeks.map((w) => ({ start: w.start, label: w.label, count: members.filter((m) => ms(m.createdAt) >= ms(w.start) && ms(m.createdAt) < ms(w.start) + 7 * DAY).length }))
  const classes = (await req.payload.find({ collection: 'classes', overrideAccess: true, req, depth: 1, limit: 500, pagination: false, where: { status: { equals: 'active' } } })).docs as Doc[]
  const totalMembers = (await req.payload.count({ collection: 'members', overrideAccess: true, req, where: { active: { not_equals: false } } })).totalDocs
  const enrolled = new Set(classes.flatMap(studentIdsOf)).size
  const seats = classes.reduce((a, c) => a + c.capacity, 0), taken = classes.reduce((a, c) => a + studentIdsOf(c).length, 0)
  const last4 = weeks.slice(-4)
  const held4 = last4.reduce((a, w) => a + w.held + w.makeup, 0), canc4 = last4.reduce((a, w) => a + w.cancelled, 0)
  return json({
    weeks, signups,
    occupancy: classes.map((c) => ({ id: c.id, title: `${c.title} ${c.level}`, teacher: teacherOf(c).name, count: studentIdsOf(c).length, capacity: c.capacity }))
      .sort((a, b) => b.count / b.capacity - a.count / a.capacity),
    totals: { activeClasses: classes.length, members: totalMembers, enrolled, seats, taken, held4, cancelled4: canc4, cancelRate4: held4 + canc4 ? canc4 / (held4 + canc4) : 0 },
  })
}) }

/* ---------- writes ---------- */
const createClass: Endpoint = { path: '/school/classes', method: 'post', handler: guard(async (req, me) => {
  if (!manage(req)) return forbid()
  const b = await body(req)
  const r = await readClassInput(req, b, false)
  if ('error' in r) return fail(400, 'invalid', r.error)
  const ids = r.data.students ?? []
  const valid = await activeMembers(req, ids)
  if (valid.length !== ids.length) return fail(400, 'invalid', 'یکی از زبان‌آموزان انتخاب‌شده فعال نیست.')
  if (ids.length > (r.data.capacity ?? 0)) return fail(400, 'over_capacity', 'تعداد زبان‌آموزان از ظرفیت کلاس بیشتر است.')
  // check the whole timetable before saving anything
  const draft = { ...r.data, id: 0, status: 'active', students: ids }
  const plan = planned(draft, Date.now(), Date.now() + 26 * 7 * DAY)
  const clash = await conflicts(req, plan, { teacherId: r.data.teacher!, studentIds: ids, room: r.data.mode === 'in-person' ? r.data.room : null })
  if (clash.length) return conflictResponse(clash)
  const c = await req.payload.create({ collection: 'classes', overrideAccess: true, req, depth: 1, data: { ...r.data, students: ids, status: 'active' } as never }) as Doc
  const sync = await syncSessions(req, c)
  await audit(req, me, 'class.create', 'classes', c.id, `${me.name} کلاس «${c.title} ${c.level}» را ساخت (${sync.created} جلسه)`)
  return json({ class: classDTO(c, { private: true }), sessionsCreated: sync.created }, 201)
}) }

const updateClass: Endpoint = { path: '/school/classes/:id', method: 'post', handler: guard(async (req, me) => {
  if (!manage(req)) return forbid()
  const id = param(req); const c = id && await loadClass(req, id)
  if (!c) return fail(404, 'not_found', 'کلاس پیدا نشد.')
  const b = await body(req)
  const r = await readClassInput(req, b, true)
  if ('error' in r) return fail(400, 'invalid', r.error)
  if (r.data.capacity !== undefined && r.data.capacity < studentIdsOf(c).length) return fail(400, 'over_capacity', `این کلاس ${studentIdsOf(c).length} زبان‌آموز دارد؛ ظرفیت نمی‌تواند کمتر شود.`)
  const next = { ...c, ...r.data, teacher: r.data.teacher ?? idOf(c.teacher) }
  const timing = ['slots', 'startDate', 'endDate', 'teacher', 'status', 'room', 'mode'].some((k) => k in r.data)
  if (timing) {
    const dry = await syncSessions(req, next, { dryRun: true })
    if (dry.conflicts.length) return conflictResponse(dry.conflicts)
  }
  const saved = await req.payload.update({ collection: 'classes', id: c.id, overrideAccess: true, req, depth: 1, data: r.data as never }) as Doc
  const sync = timing ? await syncSessions(req, saved) : null
  const changed = Object.keys(r.data).join('، ')
  await audit(req, me, 'class.update', 'classes', c.id, `${me.name} کلاس «${saved.title} ${saved.level}» را ویرایش کرد${r.data.status === 'archived' ? ' (بایگانی)' : ''}`, { changed })
  return json({ class: classDTO(saved, { private: true }), sessionsCreated: sync?.created ?? 0 })
}) }

const roster: Endpoint = { path: '/school/classes/:id/students', method: 'post', handler: guard(async (req, me) => {
  if (!manage(req)) return forbid()
  const id = param(req); const c = id && await loadClass(req, id)
  if (!c) return fail(404, 'not_found', 'کلاس پیدا نشد.')
  const b = await body(req)
  const num = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n > 0) : []) as number[]
  const add = [...new Set(num(b.add))].filter((x) => !studentIdsOf(c).includes(x)), remove = new Set(num(b.remove))
  const valid = await activeMembers(req, add)
  if (valid.length !== add.length) return fail(400, 'invalid', 'یکی از زبان‌آموزان پیدا نشد یا غیرفعال است.')
  const ids = [...studentIdsOf(c).filter((x) => !remove.has(x)), ...add]
  if (ids.length > c.capacity) return fail(400, 'over_capacity', `ظرفیت کلاس ${c.capacity} نفر است؛ ${ids.length - c.capacity} نفر اضافه است.`)
  if (add.length) {
    const future = (await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 0, limit: 2000, pagination: false,
      where: { and: [{ class: { equals: c.id } }, { status: { equals: 'scheduled' } }, { startsAt: { greater_than: iso(Date.now()) } }] } })).docs
    const clash = await conflicts(req, future.map((s) => ({ start: ms(s.startsAt), end: ms(s.endsAt) })), { teacherId: -1, studentIds: add, excludeClassId: c.id })
    if (clash.length) return conflictResponse(clash)
  }
  const saved = await req.payload.update({ collection: 'classes', id: c.id, overrideAccess: true, req, depth: 1, data: { students: ids } as never }) as Doc
  const names = [...valid.map((m) => m.name as string)]
  if (add.length) await audit(req, me, 'class.enroll', 'classes', c.id, `${me.name} ${names.join('، ')} را در کلاس «${c.title} ${c.level}» قرار داد`)
  if (remove.size) await audit(req, me, 'class.unenroll', 'classes', c.id, `${me.name} ${remove.size} زبان‌آموز را از کلاس «${c.title} ${c.level}» خارج کرد`)
  const st = await req.payload.find({ collection: 'members', overrideAccess: true, req, depth: 0, limit: 200, where: { id: { in: ids.length ? ids : [0] } } })
  return json({ class: classDTO(saved, { private: true }), students: st.docs.map(memberRow) })
}) }

const extra: Endpoint = { path: '/school/classes/:id/extra', method: 'post', handler: guard(async (req, me) => {
  if (!manage(req)) return forbid()
  const id = param(req); const c = id && await loadClass(req, id)
  if (!c || c.status !== 'active') return fail(404, 'not_found', 'کلاس فعالی پیدا نشد.')
  const b = await body(req)
  const start = futureTime(b.startsAt), minutes = Number(b.minutes)
  if (!start || !Number.isInteger(minutes) || minutes < 30 || minutes > 240) return fail(400, 'invalid', 'زمان (آینده، ۶ صبح تا ۱۰ شب) و مدت (۳۰ تا ۲۴۰ دقیقه) را بررسی کنید.')
  const iv = { start, end: start + minutes * 60000 }
  const clash = await conflicts(req, [iv], { teacherId: idOf(c.teacher), studentIds: studentIdsOf(c), room: c.mode === 'in-person' ? c.room : null })
  if (clash.length) return conflictResponse(clash)
  const s = await req.payload.create({ collection: 'class-sessions', overrideAccess: true, req, depth: 0, data: { class: c.id, startsAt: iso(iv.start), endsAt: iso(iv.end), status: 'scheduled', kind: 'extra' } }) as Doc
  await audit(req, me, 'session.extra', 'class-sessions', s.id, `${me.name} برای «${c.title} ${c.level}» جلسهٔ اضافه در ${faDateTime(iso(start))} گذاشت`)
  return json({ session: sessionDTO(s, c) }, 201)
}) }

const sessionAction: Endpoint = { path: '/school/sessions/:id', method: 'post', handler: guard(async (req, me) => {
  const id = param(req)
  const s = id && (await req.payload.find({ collection: 'class-sessions', overrideAccess: true, req, depth: 2, limit: 1, where: { id: { equals: id } } })).docs[0] as Doc | undefined
  if (!s) return fail(404, 'not_found', 'جلسه پیدا نشد.')
  const c = s.class as Doc
  const isTeacher = me.kind === 'staff' && me.role === 'teacher' && idOf(c.teacher) === me.id
  const b = await body(req)
  const label = `«${c.title} ${c.level}» ${faDateTime(s.startsAt)}`
  const now = Date.now()

  if (b.action === 'cancel') {
    // supervisor/owner: any session; the class's own teacher: from 2 days ago onwards (report "not held" / "can't come")
    if (!manage(req) && !(isTeacher && ms(s.startsAt) > now - 2 * DAY)) return forbid()
    if (s.status === 'cancelled') return fail(400, 'already', 'این جلسه قبلاً لغو شده است.')
    const reason = typeof b.reason === 'string' ? b.reason.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
    if (reason.length < 3) return fail(400, 'invalid', 'دلیل تشکیل نشدن جلسه را بنویسید.')
    const saved = await req.payload.update({ collection: 'class-sessions', id: s.id, overrideAccess: true, req, depth: 0,
      data: { status: 'cancelled', cancelReason: reason, cancelledBy: `${me.name}${me.role === 'teacher' ? ' (استاد)' : ''}`, cancelledAt: iso(now) } }) as Doc
    // a cancelled make-up sends its original back to the queue
    await audit(req, me, 'session.cancel', 'class-sessions', s.id, `${me.name} جلسهٔ ${label} را «تشکیل‌نشده» ثبت کرد: ${reason}`)
    return json({ session: sessionDTO(saved, c) })
  }
  if (!manage(req)) return forbid()
  if (b.action === 'restore') {
    if (s.status !== 'cancelled') return fail(400, 'invalid', 'این جلسه لغو نشده است.')
    if (s.makeup && (s.makeup as Doc).status === 'scheduled') return fail(400, 'has_makeup', 'برای این جلسه جبرانی گذاشته شده؛ اول جلسهٔ جبرانی را لغو کنید.')
    const clash = await conflicts(req, [{ start: ms(s.startsAt), end: ms(s.endsAt) }], { teacherId: idOf(c.teacher), studentIds: studentIdsOf(c), room: c.mode === 'in-person' ? c.room : null, excludeSessionIds: [s.id] })
    if (clash.length) return conflictResponse(clash)
    const saved = await req.payload.update({ collection: 'class-sessions', id: s.id, overrideAccess: true, req, depth: 0, data: { status: 'scheduled', cancelReason: null, cancelledBy: null, cancelledAt: null } as never }) as Doc
    await audit(req, me, 'session.restore', 'class-sessions', s.id, `${me.name} لغو جلسهٔ ${label} را برگرداند`)
    return json({ session: sessionDTO(saved, c) })
  }
  if (b.action === 'move' || b.action === 'makeup') {
    const start = futureTime(b.startsAt)
    if (!start) return fail(400, 'invalid', 'زمان تازه باید در آینده (تا ۱۲۰ روز) و بین ۶ صبح تا ۱۰ شب باشد.')
    const len = ms(s.endsAt) - ms(s.startsAt)
    const iv = { start, end: start + len }
    if (b.action === 'move' && (s.status !== 'scheduled' || ms(s.startsAt) < now)) return fail(400, 'invalid', 'فقط جلسه‌های آینده و لغونشده جابه‌جا می‌شوند.')
    if (b.action === 'makeup' && s.status !== 'cancelled') return fail(400, 'invalid', 'جبرانی فقط برای جلسهٔ تشکیل‌نشده گذاشته می‌شود.')
    if (b.action === 'makeup' && s.makeup && (s.makeup as Doc).status === 'scheduled') return fail(400, 'has_makeup', 'برای این جلسه قبلاً جبرانی گذاشته شده است.')
    const clash = await conflicts(req, [iv], { teacherId: idOf(c.teacher), studentIds: studentIdsOf(c), room: c.mode === 'in-person' ? c.room : null, excludeSessionIds: [s.id] })
    if (clash.length) return conflictResponse(clash)
    if (b.action === 'move') {
      const saved = await req.payload.update({ collection: 'class-sessions', id: s.id, overrideAccess: true, req, depth: 0,
        data: { startsAt: iso(iv.start), endsAt: iso(iv.end), movedFrom: s.movedFrom ?? s.startsAt } }) as Doc
      await audit(req, me, 'session.move', 'class-sessions', s.id, `${me.name} جلسهٔ ${label} را به ${faDateTime(iso(start))} منتقل کرد`)
      return json({ session: sessionDTO(saved, c) })
    }
    const mk = await req.payload.create({ collection: 'class-sessions', overrideAccess: true, req, depth: 0,
      data: { class: c.id, startsAt: iso(iv.start), endsAt: iso(iv.end), status: 'scheduled', kind: 'makeup', makeupFor: s.id } }) as Doc
    await req.payload.update({ collection: 'class-sessions', id: s.id, overrideAccess: true, req, depth: 0, data: { makeup: mk.id } })
    await audit(req, me, 'session.makeup', 'class-sessions', mk.id, `${me.name} برای جلسهٔ ${label} جبرانی در ${faDateTime(iso(start))} گذاشت`)
    return json({ session: sessionDTO(mk, c) }, 201)
  }
  return fail(400, 'bad_request', 'درخواست نامعتبر')
}) }

export const schoolEndpoints: Endpoint[] = [meta, listClasses, getClass, sessions, mine, makeups, suggest, students, teachers, reports, createClass, updateClass, roster, extra, sessionAction]
void todayStart
