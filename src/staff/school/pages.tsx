// Supervisor pages (also used by the owner): overview, classes, class detail (roster + sessions), calendar,
// make-up queue, students without a class, teacher load. All data is real (/api/school/*).
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { fa } from '../../lib/fa'
import { DAY, fDate, fDay, fDayTime, fHours, fTime, fYmd, relDay, todayStart, weekStart } from '../../lib/tehran'
import { Chip, Empty, Icon, Modal } from '../../panel/ui'
import { spost, type As, type ClassT, type Conflict, type Meta, type SessionT, type Student, type TeacherLoad } from './api'
import { Capacity, ClassForm, ConflictList, DateTime, Kpi, SessionChips, SessionDialog, StudentPicker, WeekCalendar, WeekNav, slotText, useSchool } from './ui'

type P = { as: As; base: string }

/* ---------- overview ---------- */
export function SchoolHome({ as, base, name }: P & { name: string }) {
  const now = Date.now()
  const { data: cls } = useSchool<{ docs: ClassT[] }>('/classes', as)
  const { data: today, reload } = useSchool<{ docs: SessionT[] }>('/sessions', as, { from: new Date(todayStart()).toISOString(), to: new Date(todayStart() + DAY).toISOString() })
  const { data: week } = useSchool<{ docs: SessionT[] }>('/sessions', as, { from: new Date(weekStart()).toISOString(), to: new Date(weekStart() + 7 * DAY).toISOString() })
  const { data: mk } = useSchool<{ pending: SessionT[]; upcoming: SessionT[] }>('/makeups', as)
  const { data: st } = useSchool<{ total: number; members: number; unassigned: number; docs: Student[] }>('/students', as, { filter: 'unassigned' })
  const { data: tl } = useSchool<{ docs: TeacherLoad[] }>('/teachers', as)
  const [pick, setPick] = useState<SessionT | null>(null)
  const active = cls?.docs.filter((c) => c.status === 'active') ?? []
  const seats = active.reduce((a, c) => a + c.capacity, 0), taken = active.reduce((a, c) => a + c.count, 0)
  const weekLeft = week?.docs.filter((s) => s.state === 'scheduled').length
  const full = active.filter((c) => c.count >= c.capacity).length
  const maxLoad = Math.max(1, ...(tl?.docs.map((t) => t.weeklyMinutes) ?? [1]))
  return (
    <div className="p-page p-dash sc-page">
      <div className="sc-head">
        <div><h2 className="p-greet">سلام {name.trim().split(/\s+/)[0]}</h2><p className="p-muted">{fDay(now)} • {active.length ? `${fa(active.length)} کلاس فعال` : 'هنوز کلاسی نساخته‌اید'}</p></div>
        <Link to={`${base}/classes?new=1`} className="btn btn-primary">{Icon.plus(20)} کلاس تازه</Link>
      </div>
      <div className="sc-kpis">
        <Kpi label="کلاس‌های فعال" value={fa(active.length)} hint={full ? `${fa(full)} کلاس پر` : 'هیچ کلاسی پر نیست'} icon={Icon.users(20)} />
        <Kpi label="صندلی‌های پرشده" value={seats ? `${fa(Math.round((taken / seats) * 100))}٪` : '—'} hint={`${fa(taken)} از ${fa(seats)} صندلی`} icon={Icon.chart(20)} />
        <Kpi label="زبان‌آموز بدون کلاس" value={st ? fa(st.unassigned) : '—'} hint={st ? `از ${fa(st.members)} زبان‌آموز` : ' '} icon={Icon.user(20)} />
        <Kpi label="جبرانی در انتظار" value={mk ? fa(mk.pending.length) : '—'} hint={mk ? `${fa(mk.upcoming.length)} جبرانی برنامه‌ریزی‌شده` : ' '} icon={Icon.clock(20)} />
        <Kpi label="جلسه‌های باقی‌ماندهٔ هفته" value={weekLeft != null ? fa(weekLeft) : '—'} hint={week ? `از ${fa(week.docs.length)} جلسهٔ این هفته` : ' '} icon={Icon.calendar(20)} />
      </div>

      <div className="p-row sc-row">
        <section className="p-card">
          <header className="p-card-head"><h2>جلسه‌های امروز</h2><Link to={`${base}/calendar`}>تقویم {Icon.chevronLeft(16)}</Link></header>
          {today?.docs.length ? (
            <ul className="p-list sc-list">
              {today.docs.map((s) => (
                <li key={s.id}>
                  <span className="p-day-badge"><b>{fTime(s.startsAt)}</b><small>تا {fTime(s.endsAt)}</small></span>
                  <div><b>{s.title} <bdi>{s.level}</bdi></b><small>{s.teacherName}{s.room ? ` • ${s.room}` : ''}</small></div>
                  <SessionChips s={s} />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPick(s)}>جزئیات</button>
                </li>
              ))}
            </ul>
          ) : <p className="p-muted">{today ? 'امروز جلسه‌ای در برنامه نیست.' : 'در حال بارگذاری…'}</p>}
        </section>
        <section className="p-card">
          <header className="p-card-head"><h2>نیازمند جبرانی</h2><Link to={`${base}/makeups`}>همه {Icon.chevronLeft(16)}</Link></header>
          {mk?.pending.length ? (
            <ul className="p-list sc-list">
              {mk.pending.slice(0, 5).map((s) => (
                <li key={s.id}>
                  <span className="sc-dot warn" aria-hidden="true" />
                  <div><b>{s.title} <bdi>{s.level}</bdi></b><small>{fDayTime(s.startsAt)} • {s.cancelReason}</small></div>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setPick(s)}>گذاشتن جبرانی</button>
                </li>
              ))}
            </ul>
          ) : <p className="p-muted">{mk ? 'همهٔ جلسه‌های تشکیل‌نشده جبرانی دارند.' : '…'}</p>}
        </section>
      </div>

      <div className="p-row sc-row">
        <section className="p-card">
          <header className="p-card-head"><h2>زبان‌آموزان بدون کلاس</h2><Link to={`${base}/students`}>همه {Icon.chevronLeft(16)}</Link></header>
          {st?.docs.length ? (
            <ul className="p-list sc-list">
              {st.docs.slice(0, 5).map((m) => <li key={m.id}><span className="p-avatar p-avatar-sm" aria-hidden="true">{m.name.slice(0, 1)}</span><div><b>{m.name}</b><small>عضویت: {m.createdAt ? fDate(m.createdAt) : '—'}</small></div><Link className="btn btn-ghost btn-sm" to={`${base}/students?assign=${m.id}`}>قرار دادن در کلاس</Link></li>)}
            </ul>
          ) : <p className="p-muted">{st ? 'همهٔ زبان‌آموزان در کلاسی هستند.' : '…'}</p>}
        </section>
        <section className="p-card">
          <header className="p-card-head"><h2>ساعت تدریس هفتگی اساتید</h2><Link to={`${base}/teachers`}>جزئیات {Icon.chevronLeft(16)}</Link></header>
          {tl?.docs.length ? (
            <ul className="sc-barlist">
              {tl.docs.slice(0, 6).map((t) => <li key={t.id}><span><b>{t.name}</b><small>{fa(t.classes)} کلاس • {fa(t.students)} زبان‌آموز</small></span><span className="sc-bar" aria-hidden="true"><i style={{ width: `${(t.weeklyMinutes / maxLoad) * 100}%` }} /></span><em>{fHours(t.weeklyMinutes)}</em></li>)}
            </ul>
          ) : <p className="p-muted">{tl ? 'استادی ثبت نشده است.' : '…'}</p>}
        </section>
      </div>
      <SessionDialog session={pick} as={as} manage onClose={() => setPick(null)} onChanged={() => { setPick(null); reload() }} />
    </div>
  )
}

/* ---------- classes ---------- */
export function Classes({ as, base }: P) {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const [status, setStatus] = useState<'active' | 'paused' | 'archived'>('active')
  const [q, setQ] = useState('')
  const [teacher, setTeacher] = useState(0)
  const { data, reload } = useSchool<{ docs: ClassT[] }>('/classes', as, { status })
  const { data: meta } = useSchool<Meta>('/meta', as)
  const creating = params.get('new') === '1'
  const rows = (data?.docs ?? []).filter((c) => (!teacher || c.teacher.id === teacher) && (!q || `${c.title} ${c.level} ${c.teacher.name} ${c.languageLabel}`.includes(q)))
  const canManage = !!meta?.canManage
  return (
    <div className="p-page sc-page">
      <div className="p-toolbar sc-toolbar">
        <div className="p-tabs" role="group" aria-label="وضعیت">
          {([['active', 'فعال'], ['paused', 'متوقف'], ['archived', 'بایگانی']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{l}</button>)}
        </div>
        <label className="p-field sc-search"><span className="sr">جست‌وجو</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی کلاس یا استاد" /></label>
        <label className="p-field sc-filter"><span className="sr">استاد</span><select value={teacher} onChange={(e) => setTeacher(Number(e.target.value))}><option value={0}>همهٔ اساتید</option>{meta?.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        {canManage && <button type="button" className="btn btn-primary" onClick={() => setParams({ new: '1' })} disabled={!meta?.teachers.length}>{Icon.plus(20)} کلاس تازه</button>}
      </div>
      {canManage && meta && !meta.teachers.length && <p className="p-muted">اول از «کارکنان» دست‌کم یک حساب استاد بسازید.</p>}
      <section className="p-card sc-tablecard">
        {!data ? <p className="p-muted">در حال بارگذاری…</p> : rows.length ? (
          <div className="p-table-wrap">
            <table className="p-table sc-table-cls">
              <thead><tr><th scope="col">کلاس</th><th scope="col">استاد</th><th scope="col">برنامه</th><th scope="col">ظرفیت</th><th scope="col">جلسهٔ بعد</th><th scope="col"><span className="sr">وضعیت</span></th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} onClick={() => navigate(`${base}/classes/${c.id}`)} className="sc-click">
                    <td className="p-td-title"><span className={`p-dot c-${c.color}`} aria-hidden="true" /> <Link to={`${base}/classes/${c.id}`} onClick={(e) => e.stopPropagation()}>{c.title} <bdi>{c.level}</bdi></Link><small>{c.languageLabel} • {c.mode === 'online' ? 'آنلاین' : `حضوری${c.room ? ` • ${c.room}` : ''}`}</small></td>
                    <td data-label="استاد">{c.teacher.name}</td>
                    <td data-label="برنامه">{slotText(c.slots)}<small>{fYmd(c.startDate)} تا {fYmd(c.endDate)}</small></td>
                    <td data-label="ظرفیت"><Capacity count={c.count} capacity={c.capacity} /></td>
                    <td data-label="جلسهٔ بعد">{c.next ? <>{relDay(Date.parse(c.next))} {fTime(c.next)}</> : '—'}</td>
                    <td>{c.pendingMakeups ? <Chip tone="warn">{fa(c.pendingMakeups)} جبرانی</Chip> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty icon={Icon.users(28)} title={status === 'active' ? 'کلاس فعالی نیست' : 'کلاسی در این بخش نیست'} text={canManage ? 'با «کلاس تازه» اولین کلاس را بسازید؛ برنامهٔ جلسه‌ها خودکار ساخته می‌شود.' : 'سوپروایزر کلاس‌ها را می‌سازد.'} />}
      </section>
      <Modal open={creating && !!meta} onClose={() => setParams({})} title="ساخت کلاس" wide>
        {creating && meta && <ClassForm as={as} meta={meta} onCancel={() => setParams({})} onSaved={(c) => { setParams({}); reload(); navigate(`${base}/classes/${c.id}?created=1`) }} />}
      </Modal>
    </div>
  )
}

/* ---------- class detail ---------- */
type Detail = { class: ClassT; students: Student[]; sessions: SessionT[]; canManage: boolean }
export function ClassDetail({ as, base }: P) {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const { data, reload, setData, error } = useSchool<Detail>(`/classes/${id}`, as)
  const { data: meta } = useSchool<Meta>('/meta', as)
  const [tab, setTab] = useState<'students' | 'sessions'>('students')
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [add, setAdd] = useState<number[]>([])
  const [extra, setExtra] = useState(false)
  const [pick, setPick] = useState<SessionT | null>(null)
  const [err, setErr] = useState('')
  const [clash, setClash] = useState<Conflict[]>([])
  const [showPast, setShowPast] = useState(false)
  if (error) return <div className="p-page"><Empty icon={Icon.users(28)} title="کلاس پیدا نشد" text={error} action={<Link className="btn btn-ghost" to={`${base}/classes`}>بازگشت به کلاس‌ها</Link>} /></div>
  if (!data) return <div className="p-page"><p className="p-muted">در حال بارگذاری…</p></div>
  const c = data.class, manage = data.canManage
  const now = Date.now()
  const future = data.sessions.filter((s) => Date.parse(s.endsAt) >= now)
  const past = data.sessions.filter((s) => Date.parse(s.endsAt) < now).reverse()
  const heldN = past.filter((s) => s.state === 'held').length, cancN = past.filter((s) => s.state === 'cancelled').length
  const roster = async (body: { add?: number[]; remove?: number[] }) => {
    setErr(''); setClash([])
    const r = await spost<{ class: ClassT; students: Student[] }>(`/classes/${c.id}/students`, as, body)
    if (!r.ok) { setErr(r.message); setClash(Array.isArray(r.data.conflicts) ? r.data.conflicts as never : []); return false }
    setData({ ...data, class: { ...data.class, ...r.data.class }, students: r.data.students }); return true
  }
  const setStatus = async (status: ClassT['status']) => { const r = await spost(`/classes/${c.id}`, as, { status }); if (r.ok) reload(); else setErr(r.message) }
  return (
    <div className="p-page sc-page">
      <Link to={`${base}/classes`} className="p-back">{Icon.chevronRight(18)} همهٔ کلاس‌ها</Link>
      {params.get('created') && <p className="ok" role="status">کلاس ساخته شد و برنامهٔ جلسه‌ها تا پایان دوره چیده شد. {data.students.length ? '' : 'حالا زبان‌آموزان را اضافه کنید.'} <button type="button" className="link-btn" onClick={() => setParams({})}>بستن</button></p>}
      <section className="p-card sc-class-head">
        <div className="sc-class-title">
          <span className={`sc-swatch c-${c.color}`} aria-hidden="true" />
          <div><h2>{c.title} <bdi>{c.level}</bdi></h2><p className="p-muted">{c.languageLabel} • استاد {c.teacher.name} • {c.mode === 'online' ? 'آنلاین' : `حضوری${c.room ? ` (${c.room})` : ''}`}</p></div>
          {c.status !== 'active' && <Chip tone="muted">{c.status === 'paused' ? 'متوقف' : 'بایگانی'}</Chip>}
        </div>
        <dl className="sc-facts">
          <div><dt>برنامه</dt><dd>{slotText(c.slots)}</dd></div>
          <div><dt>دوره</dt><dd>{fYmd(c.startDate)} تا {fYmd(c.endDate)}</dd></div>
          <div><dt>ظرفیت</dt><dd><Capacity count={c.count} capacity={c.capacity} /></dd></div>
          <div><dt>۴۵ روز اخیر</dt><dd>{fa(heldN)} برگزار • {fa(cancN)} تشکیل‌نشده</dd></div>
        </dl>
        {manage && (
          <div className="p-btn-row">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing(true)}>{Icon.pen(16)} ویرایش کلاس و برنامه</button>
            {c.status === 'active' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExtra(true)}>{Icon.plus(16)} جلسهٔ اضافه</button>}
            {c.status === 'active' ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => void setStatus('paused')}>توقف کلاس</button>
              : <button type="button" className="btn btn-ghost btn-sm" onClick={() => void setStatus('active')}>فعال‌سازی دوباره</button>}
            {c.status !== 'archived' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => void setStatus('archived')}>بایگانی</button>}
          </div>
        )}
        {c.status === 'paused' && <p className="p-muted sc-note">در حالت توقف، جلسه‌های آینده از برنامه برداشته می‌شوند. با فعال‌سازی دوباره، از امروز به بعد دوباره چیده می‌شوند.</p>}
      </section>

      <div className="p-tabs sc-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'students'} className={tab === 'students' ? 'on' : ''} onClick={() => setTab('students')}>زبان‌آموزان ({fa(data.students.length)})</button>
        <button type="button" role="tab" aria-selected={tab === 'sessions'} className={tab === 'sessions' ? 'on' : ''} onClick={() => setTab('sessions')}>جلسه‌ها ({fa(future.length)} پیش رو)</button>
      </div>
      <ConflictList items={clash} />
      {err && !clash.length && <p className="err" role="alert">{err}</p>}

      {tab === 'students' && (
        <section className="p-card">
          <header className="p-card-head"><h2>فهرست کلاس</h2>{manage && c.count < c.capacity && <button type="button" className="btn btn-primary btn-sm" onClick={() => { setAdd([]); setAdding(true) }}>{Icon.plus(16)} افزودن زبان‌آموز</button>}</header>
          {data.students.length ? (
            <ul className="a-rows">
              {data.students.map((m) => (
                <li key={m.id}>
                  <div className="a-who"><b>{m.name}</b><small><bdi dir="ltr">{m.username}</bdi>{m.phone && <> • <bdi dir="ltr">{fa(m.phone)}</bdi></>}</small></div>
                  <div className="a-meta" />
                  {manage && <div className="a-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => void roster({ remove: [m.id] })}>خارج کردن از کلاس</button></div>}
                </li>
              ))}
            </ul>
          ) : <Empty icon={Icon.users(28)} title="هنوز زبان‌آموزی در این کلاس نیست" text="با «افزودن زبان‌آموز» از فهرست زبان‌آموزان بدون کلاس انتخاب کنید." />}
        </section>
      )}
      {tab === 'sessions' && (
        <section className="p-card">
          <header className="p-card-head"><h2>جلسه‌های پیش رو</h2><button type="button" className="link-btn" onClick={() => setShowPast((v) => !v)}>{showPast ? 'پنهان کردن گذشته' : `نمایش ${fa(past.length)} جلسهٔ گذشته`}</button></header>
          <ul className="sc-sessions">
            {[...(showPast ? past.slice().reverse() : []), ...future].map((s) => (
              <li key={s.id} className={`is-${s.state}`}>
                <span className="sc-sdate"><b>{fDay(s.startsAt)}</b><small>{fTime(s.startsAt)} تا {fTime(s.endsAt)}</small></span>
                <SessionChips s={s} />
                <small className="p-muted sc-reason">{s.state === 'cancelled' ? s.cancelReason : s.movedFrom ? `از ${fDayTime(s.movedFrom)}` : ''}</small>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPick(s)}>{manage ? 'مدیریت' : 'جزئیات'}</button>
              </li>
            ))}
            {!future.length && !showPast && <li className="p-muted">جلسهٔ آینده‌ای در برنامه نیست.</li>}
          </ul>
        </section>
      )}

      <Modal open={editing && !!meta} onClose={() => setEditing(false)} title={`ویرایش «${c.title} ${c.level}»`} wide>
        {editing && meta && <>
          <p className="p-muted sc-note">با تغییر روز، ساعت، تاریخ یا استاد، جلسه‌های آیندهٔ معمولی دوباره چیده می‌شوند؛ جلسه‌های گذشته، لغوشده، جابه‌جاشده و جبرانی دست نمی‌خورند. اگر برنامهٔ تازه با کلاس دیگری تداخل داشته باشد، ذخیره نمی‌شود.</p>
          <ClassForm as={as} meta={meta} initial={c} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); reload() }} />
        </>}
      </Modal>
      <Modal open={adding} onClose={() => setAdding(false)} title={`افزودن به «${c.title} ${c.level}»`} wide>
        {adding && <>
          <StudentPicker as={as} value={add} onChange={setAdd} max={c.capacity - c.count} exclude={data.students.map((s) => s.id)} />
          <ConflictList items={clash} />
          {err && !clash.length && <p className="err" role="alert">{err}</p>}
          <div className="p-btn-row"><button type="button" className="btn btn-primary" disabled={!add.length} onClick={() => void roster({ add }).then((ok) => ok && setAdding(false))}>افزودن {add.length ? fa(add.length) : ''} نفر</button><button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>انصراف</button></div>
        </>}
      </Modal>
      <ExtraSession open={extra} as={as} cls={c} onClose={() => setExtra(false)} onDone={() => { setExtra(false); reload() }} />
      <SessionDialog session={pick} as={as} manage={manage} meetingUrl={c.meetingUrl} onClose={() => setPick(null)} onChanged={() => { setPick(null); reload() }} />
    </div>
  )
}
function ExtraSession({ open, as, cls, onClose, onDone }: { open: boolean; as: As; cls: ClassT; onClose: () => void; onDone: () => void }) {
  const [when, setWhen] = useState(() => todayStart() + DAY + 18 * 3600e3)
  const [minutes, setMinutes] = useState(cls.slots[0]?.minutes ?? 90)
  const [err, setErr] = useState(''); const [clash, setClash] = useState<Conflict[]>([])
  return (
    <Modal open={open} onClose={onClose} title="جلسهٔ اضافه">
      {open && <div className="p-form">
        <p className="p-muted sc-note">برای کلاس‌های فشرده، مرور پیش از آزمون یا جلسه‌ای که خارج از برنامهٔ هفتگی لازم است.</p>
        <DateTime value={when} onChange={setWhen} />
        <label className="p-field"><span>مدت</span><select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>{[45, 60, 90, 120].map((m) => <option key={m} value={m}>{fa(m)} دقیقه</option>)}</select></label>
        <ConflictList items={clash} />{err && !clash.length && <p className="err" role="alert">{err}</p>}
        <div className="p-btn-row"><button type="button" className="btn btn-primary" onClick={() => void spost(`/classes/${cls.id}/extra`, as, { startsAt: new Date(when).toISOString(), minutes }).then((r) => { if (r.ok) onDone(); else { setErr(r.message); setClash(Array.isArray(r.data.conflicts) ? r.data.conflicts as never : []) } })}>افزودن جلسه</button><button type="button" className="btn btn-ghost" onClick={onClose}>انصراف</button></div>
      </div>}
    </Modal>
  )
}

/* ---------- calendar ---------- */
export function Calendar({ as }: P) {
  const [from, setFrom] = useState(() => weekStart())
  const [teacher, setTeacher] = useState(0)
  const { data: meta } = useSchool<Meta>('/meta', as)
  const { data, reload } = useSchool<{ docs: SessionT[] }>('/sessions', as, { from: new Date(from).toISOString(), to: new Date(from + 7 * DAY).toISOString(), teacher: teacher || undefined })
  const [pick, setPick] = useState<SessionT | null>(null)
  const docs = data?.docs ?? []
  const count = (st: SessionT['state']) => docs.filter((s) => s.state === st).length
  return (
    <div className="p-page sc-page">
      <div className="p-toolbar sc-toolbar">
        <WeekNav from={from} setFrom={setFrom} />
        <label className="p-field sc-filter"><span className="sr">استاد</span><select value={teacher} onChange={(e) => setTeacher(Number(e.target.value))}><option value={0}>همهٔ اساتید</option>{meta?.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <p className="p-muted p-tz">{fa(docs.length)} جلسه • {fa(count('cancelled'))} تشکیل‌نشده • ساعت‌ها به وقت تهران</p>
      </div>
      <WeekCalendar from={from} sessions={docs} onPick={setPick} />
      <ul className="sc-legend sc-legend-cal"><li><i className="lg-reg" />جلسهٔ معمولی</li><li><i className="lg-mk" />جبرانی / اضافه</li><li><i className="lg-cn" />تشکیل نشد</li><li><i className="lg-held" />برگزار شد</li></ul>
      <SessionDialog session={pick} as={as} manage={!!meta?.canManage} onClose={() => setPick(null)} onChanged={() => { setPick(null); reload() }} />
    </div>
  )
}

/* ---------- make-ups ---------- */
export function Makeups({ as }: P) {
  const { data, reload } = useSchool<{ pending: SessionT[]; upcoming: SessionT[] }>('/makeups', as)
  const { data: meta } = useSchool<Meta>('/meta', as)
  const [pick, setPick] = useState<SessionT | null>(null)
  return (
    <div className="p-page sc-page">
      <section className="p-card">
        <header className="p-card-head"><h2>جلسه‌های تشکیل‌نشده بدون جبرانی</h2>{data && <Chip tone={data.pending.length ? 'warn' : 'ok'}>{fa(data.pending.length)} مورد</Chip>}</header>
        <p className="p-muted sc-note">هر جلسه‌ای که استاد یا سوپروایزر «تشکیل نشد» ثبت کند این‌جا می‌آید. «گذاشتن جبرانی» زمان‌هایی را پیشنهاد می‌دهد که استاد و همهٔ زبان‌آموزان آزادند.</p>
        {data?.pending.length ? (
          <ul className="sc-sessions">
            {data.pending.map((s) => (
              <li key={s.id} className="is-cancelled">
                <span className="sc-sdate"><b>{s.title} <bdi>{s.level}</bdi></b><small>{fDayTime(s.startsAt)} • {s.teacherName}</small></span>
                <small className="p-muted sc-reason">{s.cancelReason}{s.cancelledBy ? ` — ${s.cancelledBy}` : ''} • {fa(s.students ?? 0)} زبان‌آموز</small>
                {meta?.canManage && <button type="button" className="btn btn-primary btn-sm" onClick={() => setPick(s)}>گذاشتن جبرانی</button>}
              </li>
            ))}
          </ul>
        ) : <Empty icon={Icon.check(28)} title="صف جبرانی خالی است" text="جلسهٔ تشکیل‌نشده‌ای که جبرانی نداشته باشد نیست." />}
      </section>
      <section className="p-card">
        <header className="p-card-head"><h2>جبرانی‌های برنامه‌ریزی‌شده</h2></header>
        {data?.upcoming.length ? (
          <ul className="sc-sessions">{data.upcoming.map((s) => <li key={s.id}><span className="sc-sdate"><b>{s.title} <bdi>{s.level}</bdi></b><small>{fDayTime(s.startsAt)} تا {fTime(s.endsAt)} • {s.teacherName}</small></span><SessionChips s={s} /><button type="button" className="btn btn-ghost btn-sm" onClick={() => setPick(s)}>جزئیات</button></li>)}</ul>
        ) : <p className="p-muted">جبرانی پیش رویی نیست.</p>}
      </section>
      <SessionDialog session={pick} as={as} manage={!!meta?.canManage} onClose={() => setPick(null)} onChanged={() => { setPick(null); reload() }} />
    </div>
  )
}

/* ---------- students (enrolment) ---------- */
export function Students({ as, base }: P) {
  const [params, setParams] = useSearchParams()
  const [filter, setFilter] = useState<'unassigned' | 'all'>(params.get('assign') ? 'all' : 'unassigned')
  const [q, setQ] = useState('')
  const { data, reload } = useSchool<{ docs: Student[]; total: number; unassigned: number }>('/students', as, { q, filter: filter === 'unassigned' ? 'unassigned' : '' })
  const { data: cls } = useSchool<{ docs: ClassT[] }>('/classes', as, { status: 'active' })
  const { data: meta } = useSchool<Meta>('/meta', as)
  const assignId = Number(params.get('assign')) || null
  const [target, setTarget] = useState<Student | null>(null)
  useEffect(() => { if (assignId && data) setTarget(data.docs.find((d) => d.id === assignId) ?? null) }, [assignId, data])
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState(''); const [clash, setClash] = useState<Conflict[]>([])
  const assign = async (classId: number) => {
    if (!target) return
    setErr(''); setClash([])
    const r = await spost(`/classes/${classId}/students`, as, { add: [target.id] })
    if (!r.ok) { setErr(r.message); setClash(Array.isArray(r.data.conflicts) ? r.data.conflicts as never : []); return }
    const c = cls?.docs.find((x) => x.id === classId)
    setMsg(`«${target.name}» در کلاس «${c?.title} ${c?.level}» قرار گرفت.`); setTarget(null); setParams({}); reload()
  }
  return (
    <div className="p-page sc-page">
      <div className="p-toolbar sc-toolbar">
        <div className="p-tabs" role="group" aria-label="فیلتر">
          <button type="button" aria-pressed={filter === 'unassigned'} className={filter === 'unassigned' ? 'on' : ''} onClick={() => setFilter('unassigned')}>بدون کلاس {data ? `(${fa(data.unassigned)})` : ''}</button>
          <button type="button" aria-pressed={filter === 'all'} className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>همه</button>
        </div>
        <label className="p-field sc-search"><span className="sr">جست‌وجو</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="نام، نام کاربری یا موبایل" /></label>
      </div>
      {msg && <p className="ok" role="status">{msg}</p>}
      <section className="p-card">
        {!data ? <p className="p-muted">در حال بارگذاری…</p> : data.docs.length ? (
          <ul className="a-rows">
            {data.docs.map((m) => (
              <li key={m.id}>
                <div className="a-who"><b>{m.name}</b><small><bdi dir="ltr">{m.username}</bdi>{m.phone && <> • <bdi dir="ltr">{fa(m.phone)}</bdi></>}</small></div>
                <div className="a-meta">{m.classes?.length ? m.classes.map((c) => <Link key={c.id} to={`${base}/classes/${c.id}`} className="p-chip p-chip-navy">{c.title} {c.level}</Link>) : <Chip tone="warn">بدون کلاس</Chip>}</div>
                {meta?.canManage && <div className="a-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => { setMsg(''); setErr(''); setClash([]); setTarget(m) }}>قرار دادن در کلاس</button></div>}
              </li>
            ))}
          </ul>
        ) : <Empty icon={Icon.check(28)} title={filter === 'unassigned' ? 'همهٔ زبان‌آموزان کلاس دارند' : 'زبان‌آموزی پیدا نشد'} text="زبان‌آموزان تازه از صفحهٔ عضویت سایت ثبت‌نام می‌کنند." />}
      </section>
      <Modal open={!!target} onClose={() => { setTarget(null); setParams({}) }} title={target ? `کلاس برای «${target.name}»` : ''} wide>
        {target && <>
          <p className="p-muted sc-note">کلاس‌های پر غیرفعال‌اند. اگر برنامهٔ کلاس با کلاس‌های فعلی این زبان‌آموز تداخل داشته باشد، ثبت نمی‌شود.</p>
          <ul className="sc-choose">
            {(cls?.docs ?? []).map((c) => {
              const inIt = target.classes?.some((x) => x.id === c.id)
              return <li key={c.id}><button type="button" disabled={c.count >= c.capacity || inIt} onClick={() => void assign(c.id)}>
                <span className={`p-dot c-${c.color}`} aria-hidden="true" /><span><b>{c.title} <bdi>{c.level}</bdi></b><small>{c.languageLabel} • {c.teacher.name} • {slotText(c.slots)}</small></span>
                {inIt ? <Chip tone="ok">در این کلاس است</Chip> : <Capacity count={c.count} capacity={c.capacity} />}
              </button></li>
            })}
          </ul>
          <ConflictList items={clash} />{err && !clash.length && <p className="err" role="alert">{err}</p>}
        </>}
      </Modal>
    </div>
  )
}

/* ---------- teachers ---------- */
export function Teachers({ as }: P) {
  const { data } = useSchool<{ docs: TeacherLoad[] }>('/teachers', as)
  const max = Math.max(1, ...(data?.docs.map((t) => t.weeklyMinutes) ?? [1]))
  return (
    <div className="p-page sc-page">
      <section className="p-card sc-tablecard">
        <header className="p-card-head"><h2>بار تدریس و عملکرد اساتید</h2><small className="p-muted">۳۰ روز اخیر و ۷ روز آینده</small></header>
        {!data ? <p className="p-muted">در حال بارگذاری…</p> : data.docs.length ? (
          <div className="p-table-wrap">
            <table className="p-table">
              <thead><tr><th scope="col">استاد</th><th scope="col">کلاس / زبان‌آموز</th><th scope="col">ساعت هفتگی</th><th scope="col">۷ روز آینده</th><th scope="col">برگزارشده (۳۰ روز)</th><th scope="col">تشکیل‌نشده</th></tr></thead>
              <tbody>{data.docs.map((t) => {
                const rate = t.held30 + t.cancelled30 ? t.cancelled30 / (t.held30 + t.cancelled30) : 0
                return (
                  <tr key={t.id}>
                    <td className="p-td-title">{t.name}</td>
                    <td data-label="کلاس / زبان‌آموز">{fa(t.classes)} / {fa(t.students)}</td>
                    <td data-label="ساعت هفتگی"><span className="sc-inline-bar"><span className="sc-bar" aria-hidden="true"><i style={{ width: `${(t.weeklyMinutes / max) * 100}%` }} /></span>{fHours(t.weeklyMinutes)}</span></td>
                    <td data-label="۷ روز آینده">{fa(t.next7)} جلسه</td>
                    <td data-label="برگزارشده">{fa(t.held30)} جلسه • {fHours(t.heldMinutes30)}</td>
                    <td data-label="تشکیل‌نشده">{t.cancelled30 ? <Chip tone={rate > 0.15 ? 'warn' : 'muted'}>{fa(t.cancelled30)} ({fa(Math.round(rate * 100))}٪)</Chip> : '—'}</td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        ) : <Empty icon={Icon.users(28)} title="استادی نیست" text="حساب اساتید را مالک یا پشتیبانی می‌سازد." />}
      </section>
    </div>
  )
}
