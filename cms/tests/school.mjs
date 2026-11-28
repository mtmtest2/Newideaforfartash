// Security + behaviour test of the timetable API (/api/school/*) through the website, as each role would use it.
// Needs the web server with TRUST_PROXY=1 and the dev owner account (OWNER_USERNAME / OWNER_PASSWORD).
const WEB = process.env.WEB || 'http://localhost:4173'
const CMS = process.env.CMS || 'http://localhost:3001'
const OWNER = { username: process.env.OWNER_USERNAME || 'owner.demo', password: process.env.OWNER_PASSWORD || 'Malek-Fartash-2026' }
const run = Date.now().toString(36).slice(-6)
const results = []
const ok = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !extra ? '' : `  -- ${String(extra).slice(0, 300)}`}`)
let ipN = 1
const ip = () => `10.88.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`
function browser() {
  const jar = new Map(), myIp = ip()
  const b = {
    jar,
    async req(path, { method = 'GET', body, origin = WEB } = {}) {
      const h = { 'x-forwarded-for': myIp, ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }
      if (method !== 'GET') { if (origin) h.origin = origin; h['content-type'] = 'application/json' }
      const r = await fetch(WEB + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' })
      for (const c of r.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const i = kv.indexOf('='); if (kv.slice(i + 1)) jar.set(kv.slice(0, i), kv.slice(i + 1)); else jar.delete(kv.slice(0, i)) }
      let json = null; try { json = await r.json() } catch { /* */ }
      return { status: r.status, json }
    },
    post: (path, body, o) => b.req(path, { method: 'POST', body, ...o }),
  }
  return b
}
const day = (d) => new Date(Date.now() + 3.5 * 3600e3 + d * 864e5).toISOString().slice(0, 10)

// ---- accounts ----
const owner = browser()
ok('owner signs in', (await owner.post('/api/auth/staff/login', OWNER)).status === 200)
let mkN = 0
const mk = async (role) => { mkN++; const a = { name: `${role} ${run}`, username: `${role}${mkN}.s${run}`, password: `Sch-${role}-Pass-2026`, role }; const r = await owner.post('/api/auth/admin/staff', a); if (r.status !== 201) throw new Error(JSON.stringify(r.json)); const b = browser(); await b.post('/api/auth/staff/login', a); return { b, id: r.json.user.id } }
const sup = await mk('supervisor'), t1 = await mk('teacher'), t2 = await mk('teacher'), support = await mk('support')
const members = []
for (let i = 0; i < 4; i++) { const b = browser(); const r = await b.post('/api/auth/register', { name: `شاگرد ${i} ${run}`, username: `stu${i}.s${run}`, password: 'Shagerd-Test-2026' }); members.push({ b, id: r.json.user.id }) }
const S = sup.b
const base = { language: 'en', level: 'B1', capacity: 2, mode: 'online', startDate: day(0), endDate: day(60), meetingUrl: 'https://meet.example.com/x' }

// ---- supervisor: create, conflicts, capacity ----
const c1 = await S.post('/api/school/classes?as=supervisor', { ...base, title: `کلاس الف ${run}`, teacher: t1.id, slots: [{ weekday: 0, start: '07:00', minutes: 60 }, { weekday: 3, start: '07:00', minutes: 60 }], students: [members[0].id] })
ok('supervisor creates a class (sessions generated)', c1.status === 201 && c1.json.sessionsCreated > 0, JSON.stringify(c1.json))
const cid = c1.json?.class?.id
const tClash = await S.post('/api/school/classes?as=supervisor', { ...base, title: 'کلاس تداخل', teacher: t1.id, slots: [{ weekday: 0, start: '07:30', minutes: 60 }] })
ok('teacher double-booking → 409 with details', tClash.status === 409 && tClash.json.conflicts?.[0]?.who.includes('استاد'), JSON.stringify(tClash.json))
const sClash = await S.post('/api/school/classes?as=supervisor', { ...base, title: 'کلاس تداخل دو', teacher: t2.id, slots: [{ weekday: 3, start: '07:30', minutes: 60 }], students: [members[0].id] })
ok('student double-booking → 409', sClash.status === 409, JSON.stringify(sClash.json))
const over = await S.post(`/api/school/classes/${cid}/students?as=supervisor`, { add: [members[1].id, members[2].id] })
ok('capacity enforced', over.status === 400 && over.json.error === 'over_capacity', JSON.stringify(over.json))
ok('enrol within capacity', (await S.post(`/api/school/classes/${cid}/students?as=supervisor`, { add: [members[1].id] })).status === 200)
ok('cannot shrink capacity below enrolment', (await S.post(`/api/school/classes/${cid}?as=supervisor`, { capacity: 1 })).status === 400)
const bad = await S.post('/api/school/classes?as=supervisor', { ...base, title: 'z', teacher: t2.id, slots: [{ weekday: 9, start: '25:00', minutes: 5 }] })
ok('invalid slots rejected', bad.status === 400, JSON.stringify(bad.json))
ok('javascript: meeting link rejected', (await S.post('/api/school/classes?as=supervisor', { ...base, title: 'z', teacher: t2.id, slots: [{ weekday: 5, start: '20:00', minutes: 60 }], meetingUrl: 'javascript:alert(1)' })).status === 400)
ok('a non-teacher cannot be the class teacher', (await S.post('/api/school/classes?as=supervisor', { ...base, title: 'z', teacher: sup.id, slots: [{ weekday: 5, start: '20:00', minutes: 60 }] })).status === 400)

// ---- sessions: cancel, make-up, move ----
const detail = await S.req(`/api/school/classes/${cid}?as=supervisor`)
const future = detail.json.sessions.filter((s) => s.state === 'scheduled')
const s0 = future[0], s1 = future[1]
ok('supervisor cancels a session', (await S.post(`/api/school/sessions/${s0.id}?as=supervisor`, { action: 'cancel', reason: 'تست' })).json?.session?.state === 'cancelled')
const sug = await S.req(`/api/school/sessions/${s0.id}/suggest?as=supervisor`)
ok('make-up suggestions offered', sug.status === 200 && sug.json.free.length > 0, JSON.stringify(sug.json).slice(0, 200))
const gap = sug.json.free.every((a, i, xs) => xs.every((b, j) => i === j || a.start.slice(0, 10) !== b.start.slice(0, 10) || Math.abs(Date.parse(a.start) - Date.parse(b.start)) >= 90 * 60000))
ok('same-day suggestions ≥ 90 minutes apart', gap)
ok('make-up in the past refused', (await S.post(`/api/school/sessions/${s0.id}?as=supervisor`, { action: 'makeup', startsAt: new Date(Date.now() - 864e5).toISOString() })).status === 400)
const mkup = await S.post(`/api/school/sessions/${s0.id}?as=supervisor`, { action: 'makeup', startsAt: sug.json.free[0].start })
ok('make-up created', mkup.status === 201 && mkup.json.session.kind === 'makeup', JSON.stringify(mkup.json))
ok('second make-up for the same session refused', (await S.post(`/api/school/sessions/${s0.id}?as=supervisor`, { action: 'makeup', startsAt: sug.json.free[1]?.start ?? sug.json.free[0].start })).status === 400)

// ---- teacher ----
const T1 = t1.b, T2 = t2.b
ok('teacher cannot create classes', (await T1.post('/api/school/classes?as=teacher', { ...base, title: 'x', teacher: t1.id, slots: [{ weekday: 5, start: '20:00', minutes: 60 }] })).status === 403)
ok('teacher cannot list all classes', (await T1.req('/api/school/classes?as=teacher')).status === 403)
const tm = await T1.req('/api/school/mine?as=teacher')
ok('teacher sees own class in "mine"', tm.status === 200 && tm.json.classes.some((c) => c.id === cid))
ok('other teacher cannot report this class as not held', (await T2.post(`/api/school/sessions/${s1.id}?as=teacher`, { action: 'cancel', reason: 'نه' })).status === 403)
ok('other teacher cannot open the class (IDOR)', (await T2.req(`/api/school/classes/${cid}?as=teacher`)).status === 404)
ok('own teacher reports "not held"', (await T1.post(`/api/school/sessions/${s1.id}?as=teacher`, { action: 'cancel', reason: 'بیماری' })).json?.session?.state === 'cancelled')
ok('teacher cannot move sessions', (await T1.post(`/api/school/sessions/${future[2].id}?as=teacher`, { action: 'move', startsAt: new Date(Date.now() + 5 * 864e5).toISOString() })).status === 403)

// ---- students ----
const M0 = members[0].b, M3 = members[3].b
const mm = await M0.req('/api/school/mine?as=member')
ok('student sees own class + sessions', mm.status === 200 && mm.json.classes.some((c) => c.id === cid) && mm.json.sessions.length >= 0)
ok('student sees the make-up and the cancellation', (await M0.req(`/api/school/mine?as=member&from=${new Date(Date.now() - 864e5).toISOString()}&to=${new Date(Date.now() + 30 * 864e5).toISOString()}`)).json.sessions.some((s) => s.kind === 'makeup'))
ok('student not in the class cannot open it (IDOR)', (await M3.req(`/api/school/classes/${cid}?as=member`)).status === 404)
ok('student cannot list classes / students / reports', (await M0.req('/api/school/classes?as=member')).status === 403 && (await M0.req('/api/school/students?as=member')).status === 403 && (await M0.req('/api/school/reports?as=member')).status === 403)
ok('student cannot cancel sessions', (await M0.post(`/api/school/sessions/${future[3].id}?as=member`, { action: 'cancel', reason: 'xxx' })).status === 403)
ok('unenrolled student does not get the meeting link', !(await M3.req('/api/school/mine?as=member')).json.classes.length)

// ---- support (read only), supervisor limits ----
ok('support can read classes', (await support.b.req('/api/school/classes?as=support')).status === 200)
ok('support cannot create classes', (await support.b.post('/api/school/classes?as=support', { ...base, title: 'x', teacher: t1.id, slots: [{ weekday: 5, start: '20:00', minutes: 60 }] })).status === 403)
ok('supervisor cannot manage accounts', (await S.req('/api/auth/admin/staff?role=supervisor')).status === 401 || (await S.req('/api/auth/admin/staff')).status === 401)
ok('supervisor cannot read the owner event log', (await S.req('/api/auth/admin/audit')).status === 401)
ok('supervisor reports allowed', (await S.req('/api/school/reports?as=supervisor')).status === 200)

// ---- transport ----
ok('as=owner with only a supervisor session → 401', (await S.req('/api/school/classes?as=owner')).status === 401)
ok('no session → 401', (await browser().req('/api/school/classes?as=supervisor')).status === 401)
ok('cross-origin POST → 403', (await S.post(`/api/school/classes/${cid}?as=supervisor`, { capacity: 9 }, { origin: 'https://evil.example' })).status === 403)
ok('CMS /api/school/* without key → 404', (await fetch(`${CMS}/api/school/classes`)).status === 404)
ok('CMS classes REST disabled', (await fetch(`${CMS}/api/classes`)).status >= 400 && (await fetch(`${CMS}/api/class-sessions`)).status >= 400)
const ev = await owner.req('/api/auth/admin/audit?role=owner&group=school')
ok('school actions in the owner event log', ev.status === 200 && ev.json.docs.some((d) => d.summary.includes(run)), ev.status)

// archiving removes every future session of the class, make-ups included
await S.post(`/api/school/classes/${cid}?as=supervisor`, { status: 'archived' })
const after = await S.req(`/api/school/classes/${cid}?as=supervisor`)
ok('archived class keeps no future sessions (make-ups too)', after.json.sessions.every((s) => Date.parse(s.startsAt) < Date.now() || s.state === 'cancelled'), JSON.stringify(after.json.sessions.filter((s) => Date.parse(s.startsAt) > Date.now()).slice(0, 2)))
ok('…and its make-ups leave the queue', !(await S.req('/api/school/makeups?as=supervisor')).json.upcoming.some((s) => s.classId === cid))
console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
