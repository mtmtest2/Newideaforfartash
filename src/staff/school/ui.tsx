// Shared timetable UI: week calendar, session dialog (cancel / move / make-up with suggestions), class form with
// Jalali dates, student picker, KPI tiles and small SVG charts. Times are always Tehran time.
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { fa } from '../../lib/fa'
import { atTehran, DAY, dayStart, fDate, fDay, fDayTime, fMinutes, fTime, fYmd, jMonthLength, MONTHS, minuteOfDay, sameTehranDay, tParts, toGregorian, todayStart, WD_SHORT, WEEKDAYS, ymd, ymdOf } from '../../lib/tehran'
import { Chip, Icon, Modal } from '../../panel/ui'
import type { ApiResult } from '../../auth/client'
import { sget, spost, type As, type ClassT, type Conflict, type Meta, type SessionT, type SlotT, type Student, type Suggestion } from './api'

/* ---------- data hook ---------- */
export function useSchool<T>(path: string | null, as: As, q: Record<string, string | number | undefined> = {}, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const key = JSON.stringify(q)
  useEffect(() => {
    if (!path) return
    let live = true
    setError('')
    void sget<T>(path, as, q).then((r) => { if (!live) return; if (r.ok) setData(r.data); else setError(r.message) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, as, key, tick, ...deps])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { data, error, reload, setData }
}

/* ---------- small pieces ---------- */
export const slotText = (s: SlotT[]) => {
  if (!s.length) return '—'
  const times = [...new Set(s.map((x) => x.start))]
  return times.length === 1
    ? `${s.map((x) => WD_SHORT[x.weekday]).join('، ')} • ${fa(times[0])} (${fMinutes(s[0].minutes)})`
    : s.map((x) => `${WD_SHORT[x.weekday]} ${fa(x.start)}`).join('، ')
}
export const STATE: Record<SessionT['state'], { label: string; tone: 'ok' | 'muted' | 'warn' | 'sky' | 'lime' }> = {
  scheduled: { label: 'برنامه‌ریزی‌شده', tone: 'sky' }, live: { label: 'در حال برگزاری', tone: 'lime' }, held: { label: 'برگزار شد', tone: 'muted' }, cancelled: { label: 'تشکیل نشد', tone: 'warn' },
}
export const KIND: Record<SessionT['kind'], string> = { regular: '', makeup: 'جبرانی', extra: 'جلسهٔ اضافه' }
export function SessionChips({ s }: { s: SessionT }) {
  return <span className="sc-chips"><Chip tone={STATE[s.state].tone}>{STATE[s.state].label}</Chip>{s.kind !== 'regular' && <Chip tone="navy">{KIND[s.kind]}</Chip>}{s.movedFrom && <Chip tone="muted">جابه‌جاشده</Chip>}</span>
}
export function Capacity({ count, capacity }: { count: number; capacity: number }) {
  const pct = Math.min(100, Math.round((count / Math.max(1, capacity)) * 100))
  return (
    <span className="sc-cap" title={`${fa(count)} از ${fa(capacity)}`}>
      <span className="sc-cap-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} className={pct >= 100 ? 'full' : pct >= 75 ? 'high' : ''} /></span>
      <small>{fa(count)}/{fa(capacity)}</small>
    </span>
  )
}
export function Kpi({ label, value, hint, icon, to }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; to?: string }) {
  const inner = <>{icon && <span className="sc-kpi-ico" aria-hidden="true">{icon}</span>}<span className="sc-kpi-txt"><small>{label}</small><b>{value}</b>{hint && <em>{hint}</em>}</span></>
  return to ? <a className="p-card sc-kpi" href={to}>{inner}</a> : <div className="p-card sc-kpi">{inner}</div>
}
export function ConflictList({ items }: { items: Conflict[] }) {
  if (!items.length) return null
  return (
    <div className="sc-conflicts" role="alert">
      <b>{Icon.lock(16)} تداخل زمانی — ذخیره نشد</b>
      <ul>{items.map((c, i) => <li key={i}><span>{fDayTime(c.start)}</span><small>با «{c.className}» برای {c.who}</small></li>)}</ul>
    </div>
  )
}
const conflictsOf = (r: ApiResult<unknown>) => (!r.ok && Array.isArray((r.data as { conflicts?: Conflict[] }).conflicts) ? (r.data as { conflicts: Conflict[] }).conflicts : [])

/* ---------- Jalali date + time inputs ---------- */
export function JalaliDate({ value, onChange, label, id }: { value: string; onChange: (v: string) => void; label: string; id: string }) {
  const base = tParts(dayStart(value || ymdOf(Date.now())) + 12 * 3600e3)
  const set = (jy: number, jm: number, jd: number) => { const d = Math.min(jd, jMonthLength(jy, jm)); const g = toGregorian(jy, jm, d); onChange(ymd(g.gy, g.gm, g.gd)) }
  const years = [base.jy - 1, base.jy, base.jy + 1, base.jy + 2]
  return (
    <fieldset className="p-field sc-jdate">
      <legend><span>{label}</span></legend>
      <div>
        <select aria-label={`${label}: روز`} id={id} value={base.jd} onChange={(e) => set(base.jy, base.jm, Number(e.target.value))}>
          {Array.from({ length: jMonthLength(base.jy, base.jm) }, (_, i) => <option key={i} value={i + 1}>{fa(i + 1)}</option>)}
        </select>
        <select aria-label={`${label}: ماه`} value={base.jm} onChange={(e) => set(base.jy, Number(e.target.value), base.jd)}>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select aria-label={`${label}: سال`} value={base.jy} onChange={(e) => set(Number(e.target.value), base.jm, base.jd)}>
          {years.map((y) => <option key={y} value={y}>{fa(y)}</option>)}
        </select>
      </div>
      <small className="p-muted">{WEEKDAYS[base.wd]}</small>
    </fieldset>
  )
}
const TIMES = Array.from({ length: 33 }, (_, i) => { const m = 6 * 60 + i * 30; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` })
export function TimeSelect({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <label className="p-field"><span>{label}</span><select value={value} onChange={(e) => onChange(e.target.value)}>{TIMES.map((t) => <option key={t} value={t}>{fa(t)}</option>)}</select></label>
}
export function DateTime({ value, onChange }: { value: number; onChange: (ms: number) => void }) {
  const d = ymdOf(value), p = tParts(value)
  const t = `${String(p.h).padStart(2, '0')}:${String(p.min - (p.min % 30)).padStart(2, '0')}`
  return (
    <div className="p-form-grid sc-dt">
      <JalaliDate id="dt-day" label="تاریخ" value={d} onChange={(v) => onChange(atTehran(v, t))} />
      <TimeSelect label="ساعت شروع" value={t} onChange={(v) => onChange(atTehran(d, v))} />
    </div>
  )
}

/* ---------- week calendar ---------- */
const FROM_H = 8, TO_H = 22, HOURS = [8, 10, 12, 14, 16, 18, 20]
export function WeekNav({ from, setFrom }: { from: number; setFrom: (ms: number) => void }) {
  const a = tParts(from + 12 * 3600e3), b = tParts(from + 6 * DAY + 12 * 3600e3)
  const range = a.jm === b.jm ? `${fa(a.jd)} تا ${fa(b.jd)} ${MONTHS[a.jm - 1]} ${fa(a.jy)}` : `${fDate(from)} تا ${fDate(from + 6 * DAY, true)}`
  const thisWeek = from === todayStart() - tParts(todayStart() + 12 * 3600e3).wd * DAY
  return (
    <div className="p-week-nav">
      <button type="button" className="icon-btn" onClick={() => setFrom(from - 7 * DAY)} aria-label="هفتهٔ قبل">{Icon.chevronRight(20)}</button>
      <b aria-live="polite">{range}</b>
      <button type="button" className="icon-btn" onClick={() => setFrom(from + 7 * DAY)} aria-label="هفتهٔ بعد">{Icon.chevronLeft(20)}</button>
      {!thisWeek && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFrom(todayStart() - tParts(todayStart() + 12 * 3600e3).wd * DAY)}>این هفته</button>}
    </div>
  )
}
export function WeekCalendar({ from, sessions, onPick, empty = 'جلسه‌ای نیست' }: { from: number; sessions: SessionT[]; onPick?: (s: SessionT) => void; empty?: string }) {
  const now = Date.now()
  const days = Array.from({ length: 7 }, (_, i) => from + i * DAY + 12 * 3600e3)
  const pos = (ms: number) => Math.max(0, Math.min(100, ((minuteOfDay(ms) / 60 - FROM_H) / (TO_H - FROM_H)) * 100))
  const cls = (s: SessionT) => `p-event c-${s.color} sc-ev is-${s.state}${s.kind !== 'regular' ? ` is-${s.kind}` : ''}`
  const Ev = ({ s, agenda }: { s: SessionT; agenda?: boolean }) => {
    const body = <><b>{s.title} <bdi>{s.level}</bdi></b><small>{fTime(s.startsAt)} تا {fTime(s.endsAt)}{agenda ? ` • ${s.teacherName}` : ''}</small>{(s.kind !== 'regular' || s.state === 'cancelled') && <em>{s.state === 'cancelled' ? 'تشکیل نشد' : KIND[s.kind]}</em>}</>
    const style = agenda ? undefined : { top: `${pos(Date.parse(s.startsAt))}%`, height: `${Math.max(4, pos(Date.parse(s.endsAt)) - pos(Date.parse(s.startsAt)))}%` }
    const label = `${s.title} ${s.level}، ${fDayTime(s.startsAt)}، ${STATE[s.state].label}${s.kind !== 'regular' ? `، ${KIND[s.kind]}` : ''}`
    return onPick ? <button type="button" className={agenda ? `p-agenda-item c-${s.color} sc-ev is-${s.state}` : cls(s)} style={style} onClick={() => onPick(s)} aria-label={label}>{body}</button>
      : <div className={agenda ? `p-agenda-item c-${s.color} sc-ev is-${s.state}` : cls(s)} style={style} aria-label={label}>{body}</div>
  }
  return (
    <>
      <div className="p-card p-week sc-week" role="region" aria-label="برنامهٔ هفتگی">
        <div className="p-week-hours" aria-hidden="true">{HOURS.map((h) => <span key={h} style={{ top: `${((h - FROM_H) / (TO_H - FROM_H)) * 100}%` }}>{fa(`${h}:۰۰`)}</span>)}</div>
        {days.map((d, i) => (
          <div key={i} className={`p-week-day${sameTehranDay(d, now) ? ' today' : ''}${i === 6 ? ' off' : ''}`}>
            <div className="p-week-head"><b>{WEEKDAYS[i]}</b><small>{fa(tParts(d).jd)}</small></div>
            <div className="p-week-col">
              {HOURS.map((h) => <i key={h} className="p-week-line" style={{ top: `${((h - FROM_H) / (TO_H - FROM_H)) * 100}%` }} />)}
              {sameTehranDay(d, now) && <i className="p-now" style={{ top: `${pos(now)}%` }} aria-hidden="true" />}
              {sessions.filter((s) => sameTehranDay(Date.parse(s.startsAt), d)).map((s) => <Ev key={s.id} s={s} />)}
            </div>
          </div>
        ))}
      </div>
      <ol className="p-agenda">
        {days.map((d, i) => {
          const ss = sessions.filter((s) => sameTehranDay(Date.parse(s.startsAt), d))
          return (
            <li key={i} className={sameTehranDay(d, now) ? 'today' : ''}>
              <span className="p-agenda-day"><b>{WEEKDAYS[i]}</b><small>{fDate(d)}</small></span>
              <div>{ss.length ? ss.map((s) => <Ev key={s.id} s={s} agenda />) : <small className="p-muted">{empty}</small>}</div>
            </li>
          )
        })}
      </ol>
    </>
  )
}

/* ---------- session dialog ---------- */
export function SessionDialog({ session, as, manage, report, meetingUrl, onClose, onChanged }: {
  session: SessionT | null; as: As; manage: boolean; report?: boolean; meetingUrl?: string | null; onClose: () => void; onChanged: (s: SessionT) => void
}) {
  const [view, setView] = useState<'info' | 'cancel' | 'move' | 'makeup'>('info')
  const [reason, setReason] = useState('')
  const [when, setWhen] = useState(Date.now() + DAY)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [clash, setClash] = useState<Conflict[]>([])
  const [sug, setSug] = useState<{ free: Suggestion[]; partial: Suggestion[] } | null>(null)
  useEffect(() => { setView('info'); setReason(''); setErr(''); setClash([]); setSug(null); if (session) setWhen(Date.parse(session.startsAt) + 7 * DAY) }, [session])
  if (!session) return <Modal open={false} onClose={onClose} title="">{null}</Modal>
  const s = session
  const now = Date.now()
  const canCancel = s.state !== 'cancelled' && (manage || (report && Date.parse(s.startsAt) > now - 2 * DAY))
  const act = async (body: Record<string, unknown>) => {
    setBusy(true); setErr(''); setClash([])
    const r = await spost<{ session: SessionT }>(`/sessions/${s.id}`, as, body)
    setBusy(false)
    if (!r.ok) { setClash(conflictsOf(r)); setErr(r.message); return false }
    onChanged(r.data.session); return true
  }
  const openMakeup = async () => {
    setView('makeup'); setSug(null)
    const r = await sget<{ free: Suggestion[]; partial: Suggestion[] }>(`/sessions/${s.id}/suggest`, as)
    if (r.ok) setSug(r.data); else setErr(r.message)
  }
  return (
    <Modal open onClose={onClose} title={`${s.title} ${s.level}`}>
      <div className="sc-dialog">
        <p className="sc-when"><b>{fDayTime(s.startsAt)}</b> تا {fTime(s.endsAt)}</p>
        <SessionChips s={s} />
        <dl className="sc-dl">
          <dt>استاد</dt><dd>{s.teacherName || '—'}</dd>
          <dt>برگزاری</dt><dd>{s.mode === 'in-person' ? `حضوری${s.room ? ` • ${s.room}` : ''}` : 'آنلاین'}</dd>
          {s.movedFrom && <><dt>زمان قبلی</dt><dd>{fDayTime(s.movedFrom)}</dd></>}
          {s.state === 'cancelled' && <><dt>دلیل</dt><dd>{s.cancelReason} {s.cancelledBy && <small className="p-muted">({s.cancelledBy})</small>}</dd></>}
          {s.state === 'cancelled' && <><dt>جبرانی</dt><dd>{s.makeup ? 'گذاشته شده' : 'هنوز گذاشته نشده'}</dd></>}
        </dl>
        {meetingUrl && s.mode !== 'in-person' && ['scheduled', 'live'].includes(s.state) && <a className="btn btn-primary btn-block" href={meetingUrl} target="_blank" rel="noopener noreferrer">{Icon.live(18)} ورود به کلاس آنلاین</a>}

        {view === 'info' && (manage || canCancel) && (
          <div className="p-btn-row sc-actions">
            {s.state === 'cancelled' && manage && !s.makeup && <button type="button" className="btn btn-primary" onClick={() => void openMakeup()}>گذاشتن جبرانی</button>}
            {s.state === 'scheduled' && manage && <button type="button" className="btn btn-ghost" onClick={() => setView('move')}>تغییر زمان</button>}
            {canCancel && <button type="button" className="btn btn-ghost" onClick={() => setView('cancel')}>{report && !manage ? 'اعلام عدم تشکیل' : 'ثبت «تشکیل نشد»'}</button>}
            {s.state === 'cancelled' && manage && !s.makeup && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void act({ action: 'restore' })}>برگرداندن لغو</button>}
          </div>
        )}
        {view === 'cancel' && (
          <form className="p-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void act({ action: 'cancel', reason }).then((ok) => ok && setView('info')) }}>
            <label className="p-field"><span>دلیل تشکیل نشدن</span><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="مثلاً بیماری استاد، قطعی اینترنت، تعطیلی رسمی" autoFocus /></label>
            <p className="p-form-note p-muted">{manage ? 'جلسه به صف «جبرانی‌ها» می‌رود و از همان‌جا برایش زمان جبرانی می‌گذارید.' : 'سوپروایزر در جریان قرار می‌گیرد و برای این جلسه زمان جبرانی می‌گذارد.'}</p>
            <div className="p-btn-row"><button className="btn btn-primary" type="submit" disabled={busy}>ثبت</button><button type="button" className="btn btn-ghost" onClick={() => setView('info')}>بازگشت</button></div>
          </form>
        )}
        {(view === 'move' || view === 'makeup') && (
          <div className="p-form">
            {view === 'makeup' && <>
              <h3 className="sc-h3">زمان‌های پیشنهادی</h3>
              <p className="p-muted sc-note">زمان‌هایی که استاد، همهٔ زبان‌آموزان{s.mode === 'in-person' ? ' و کلاس' : ''} آزادند؛ نزدیک به ساعت همیشگی کلاس و زودتر، بالاتر آمده‌اند.</p>
              {!sug ? <p className="p-muted">در حال جست‌وجوی زمان آزاد…</p> : sug.free.length || sug.partial.length ? (
                <ul className="sc-sugs">
                  {[...sug.free, ...sug.partial].map((x) => (
                    <li key={x.start}><button type="button" className="sc-sug" disabled={busy} onClick={() => void act({ action: 'makeup', startsAt: x.start }).then((ok) => ok && onClose())}>
                      <b>{fDay(x.start)}</b><span>{fTime(x.start)} تا {fTime(x.end)}</span>
                      {x.missing ? <Chip tone="warn">{fa(x.missing)} زبان‌آموز کلاس دیگری دارد</Chip> : <Chip tone="ok">همه آزادند</Chip>}
                    </button></li>
                  ))}
                </ul>
              ) : <p className="p-muted">در ۱۴ روز آینده زمانی که همه آزاد باشند پیدا نشد؛ زمان دلخواه را انتخاب کنید.</p>}
              <h3 className="sc-h3">یا زمان دلخواه</h3>
            </>}
            <DateTime value={when} onChange={setWhen} />
            <div className="p-btn-row">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void act({ action: view, startsAt: new Date(when).toISOString() }).then((ok) => ok && (view === 'makeup' ? onClose() : setView('info')))}>{view === 'move' ? 'ذخیرهٔ زمان تازه' : 'گذاشتن جبرانی در این زمان'}</button>
              <button type="button" className="btn btn-ghost" onClick={() => setView('info')}>بازگشت</button>
            </div>
          </div>
        )}
        <ConflictList items={clash} />
        {err && !clash.length && <p className="err" role="alert">{err}</p>}
      </div>
    </Modal>
  )
}

/* ---------- student picker ---------- */
export function StudentPicker({ as, value, onChange, max, exclude = [] }: { as: As; value: number[]; onChange: (ids: number[]) => void; max: number; exclude?: number[] }) {
  const [q, setQ] = useState('')
  const [onlyFree, setOnlyFree] = useState(true)
  const { data } = useSchool<{ docs: Student[] }>('/students', as, { q, filter: onlyFree ? 'unassigned' : '' })
  const rows = (data?.docs ?? []).filter((d) => !exclude.includes(d.id))
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter((x) => x !== id) : value.length >= max ? value : [...value, id])
  return (
    <div className="sc-picker">
      <div className="sc-picker-top">
        <label className="p-field"><span className="sr">جست‌وجوی زبان‌آموز</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="نام، نام کاربری یا موبایل" maxLength={60} /></label>
        <label className="sc-check"><input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} /> فقط بدون کلاس</label>
      </div>
      <p className="p-muted sc-note" aria-live="polite">{fa(value.length)} انتخاب از ظرفیت {fa(max)}</p>
      <ul className="sc-picks">
        {rows.length ? rows.map((r) => (
          <li key={r.id}><label className={value.includes(r.id) ? 'on' : ''}>
            <input type="checkbox" checked={value.includes(r.id)} onChange={() => toggle(r.id)} disabled={!value.includes(r.id) && value.length >= max} />
            <span><b>{r.name}</b><small><bdi dir="ltr">{r.username}</bdi>{r.classes?.length ? ` • ${r.classes.map((c) => `${c.title} ${c.level}`).join('، ')}` : ' • بدون کلاس'}</small></span>
          </label></li>
        )) : <li className="p-muted sc-empty">{data ? 'زبان‌آموزی پیدا نشد.' : 'در حال بارگذاری…'}</li>}
      </ul>
    </div>
  )
}

/* ---------- class form ---------- */
const emptySlot = (): SlotT => ({ weekday: 0, start: '18:00', minutes: 90 })
export function ClassForm({ as, meta, initial, onSaved, onCancel }: { as: As; meta: Meta; initial?: ClassT; onSaved: (c: ClassT, created: number) => void; onCancel: () => void }) {
  const today = ymdOf(Date.now())
  const [f, setF] = useState(() => ({
    title: initial?.title ?? '', language: initial?.language ?? 'en', level: initial?.level ?? 'A1', teacher: initial?.teacher.id ?? meta.teachers[0]?.id ?? 0,
    capacity: initial?.capacity ?? 8, mode: initial?.mode ?? 'online', room: initial?.room ?? '', meetingUrl: initial?.meetingUrl ?? '',
    startDate: initial?.startDate ?? today, endDate: initial?.endDate ?? ymdOf(Date.now() + 90 * DAY), slots: initial?.slots.length ? initial.slots : [emptySlot()],
    color: initial?.color ?? 'lime', notes: initial?.notes ?? '',
  }))
  const [students, setStudents] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [clash, setClash] = useState<Conflict[]>([])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const setSlot = (i: number, p: Partial<SlotT>) => set('slots', f.slots.map((s, j) => (j === i ? { ...s, ...p } : s)))
  const weekly = f.slots.reduce((a, s) => a + s.minutes, 0)
  const sessions = useMemo(() => {
    const a = dayStart(f.startDate), b = dayStart(f.endDate)
    let n = 0
    for (let d = Math.max(a, todayStart()); d <= b; d += DAY) n += f.slots.filter((s) => s.weekday === tParts(d + 12 * 3600e3).wd).length
    return n
  }, [f.startDate, f.endDate, f.slots])
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr(''); setClash([])
    const body = { ...f, room: f.room || null, meetingUrl: f.meetingUrl || null, ...(initial ? {} : { students }) }
    const r = initial ? await spost<{ class: ClassT; sessionsCreated: number }>(`/classes/${initial.id}`, as, body) : await spost<{ class: ClassT; sessionsCreated: number }>('/classes', as, body)
    setBusy(false)
    if (!r.ok) { setClash(conflictsOf(r)); setErr(r.message); return }
    onSaved(r.data.class, r.data.sessionsCreated)
  }
  return (
    <form className="p-form sc-form" onSubmit={submit} noValidate>
      <h3 className="sc-h3">مشخصات</h3>
      <div className="p-form-grid">
        <label className="p-field"><span>عنوان کلاس</span><input value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={80} placeholder="مثلاً مکالمهٔ انگلیسی" required /></label>
        <label className="p-field"><span>استاد</span><select value={f.teacher} onChange={(e) => set('teacher', Number(e.target.value))}>{meta.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label className="p-field"><span>زبان</span><select value={f.language} onChange={(e) => set('language', e.target.value)}>{meta.languages.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select></label>
        <label className="p-field"><span>سطح</span><select value={f.level} onChange={(e) => set('level', e.target.value)}>{meta.levels.map((l) => <option key={l}>{l}</option>)}</select></label>
        <label className="p-field"><span>ظرفیت (نفر)</span><input type="number" min={Math.max(1, initial?.count ?? 1)} max={60} value={f.capacity} onChange={(e) => set('capacity', Number(e.target.value))} dir="ltr" className="ltr-in" /></label>
        <label className="p-field"><span>نوع برگزاری</span><select value={f.mode} onChange={(e) => set('mode', e.target.value as 'online' | 'in-person')}><option value="online">آنلاین</option><option value="in-person">حضوری</option></select></label>
        {f.mode === 'in-person'
          ? <label className="p-field"><span>کلاس / اتاق</span><input value={f.room} onChange={(e) => set('room', e.target.value)} maxLength={40} list="sc-rooms" placeholder="مثلاً کلاس ۲" /><datalist id="sc-rooms">{meta.rooms.map((r) => <option key={r} value={r} />)}</datalist></label>
          : <label className="p-field"><span>لینک کلاس آنلاین (اختیاری)</span><input value={f.meetingUrl} onChange={(e) => set('meetingUrl', e.target.value)} dir="ltr" className="ltr-in" placeholder="https://…" maxLength={300} /></label>}
        <fieldset className="p-field sc-colors"><legend><span>رنگ در تقویم</span></legend><div>{meta.colors.map((c) => <label key={c} className={`sc-color c-${c}${f.color === c ? ' on' : ''}`}><input type="radio" name="color" checked={f.color === c} onChange={() => set('color', c)} /><span className="sr">{c}</span></label>)}</div></fieldset>
      </div>
      <h3 className="sc-h3">دوره و برنامهٔ هفتگی</h3>
      <div className="p-form-grid">
        <JalaliDate id="cf-start" label="شروع دوره" value={f.startDate} onChange={(v) => set('startDate', v)} />
        <JalaliDate id="cf-end" label="پایان دوره" value={f.endDate} onChange={(v) => set('endDate', v)} />
      </div>
      <ul className="sc-slots">
        {f.slots.map((s, i) => (
          <li key={i}>
            <label className="p-field"><span>روز</span><select value={s.weekday} onChange={(e) => setSlot(i, { weekday: Number(e.target.value) })}>{WEEKDAYS.map((w, k) => <option key={w} value={k}>{w}</option>)}</select></label>
            <TimeSelect label="ساعت شروع" value={s.start} onChange={(v) => setSlot(i, { start: v })} />
            <label className="p-field"><span>مدت</span><select value={s.minutes} onChange={(e) => setSlot(i, { minutes: Number(e.target.value) })}>{[45, 60, 75, 90, 105, 120, 150, 180].map((m) => <option key={m} value={m}>{fMinutes(m)}</option>)}</select></label>
            {f.slots.length > 1 && <button type="button" className="icon-btn" aria-label="حذف این جلسه" onClick={() => set('slots', f.slots.filter((_, j) => j !== i))}>{Icon.close(18)}</button>}
          </li>
        ))}
      </ul>
      <div className="sc-slot-foot">
        {f.slots.length < 7 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('slots', [...f.slots, { ...emptySlot(), weekday: (f.slots[f.slots.length - 1]?.weekday + 2) % 7 }])}>{Icon.plus(16)} جلسهٔ دیگر در هفته</button>}
        <span className="p-muted">{fHours(weekly)} در هفته • حدود {fa(sessions)} جلسه از {fYmd(f.startDate)} تا {fYmd(f.endDate)}</span>
      </div>
      {!initial && <>
        <h3 className="sc-h3">زبان‌آموزان (اختیاری، بعداً هم می‌شود)</h3>
        <StudentPicker as={as} value={students} onChange={setStudents} max={f.capacity} />
      </>}
      <label className="p-field"><span>یادداشت داخلی (اختیاری)</span><textarea rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} maxLength={500} /></label>
      <ConflictList items={clash} />
      {err && !clash.length && <p className="err" role="alert">{err}</p>}
      <div className="p-btn-row"><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'در حال بررسی تداخل و ذخیره…' : initial ? 'ذخیرهٔ تغییرات' : 'ساخت کلاس و برنامه'}</button><button type="button" className="btn btn-ghost" onClick={onCancel}>انصراف</button></div>
    </form>
  )
}
const fHours = (m: number) => `${fa(Math.round((m / 60) * 10) / 10)} ساعت`

/* ---------- charts (SVG, validated palette: see styles --ch-1..3) ---------- */
type Series = { key: string; label: string; cls: string }
export function StackedColumns({ rows, series, labelOf, title }: { rows: Record<string, number | string>[]; series: Series[]; labelOf: (r: Record<string, number | string>) => string; title: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 640, H = 220, padB = 28, padT = 12, gap = 10
  const totals = rows.map((r) => series.reduce((a, s) => a + Number(r[s.key] ?? 0), 0))
  const max = Math.max(4, ...totals)
  const ticks = [0, Math.ceil(max / 2), max]
  const bw = (W - gap * (rows.length + 1)) / rows.length
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max)
  return (
    <figure className="sc-chart" aria-label={title}>
      <ul className="sc-legend">{series.map((s) => <li key={s.key}><i className={s.cls} aria-hidden="true" />{s.label}</li>)}</ul>
      <div className="sc-chart-box">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} preserveAspectRatio="none">
          {ticks.map((t) => <g key={t}><line x1={0} x2={W} y1={y(t)} y2={y(t)} className="sc-grid" /><text x={W - 2} y={y(t) - 4} className="sc-tick" textAnchor="end">{fa(t)}</text></g>)}
          {rows.map((r, i) => {
            const x = W - gap - (i + 1) * bw - i * gap // RTL: first week on the right
            let acc = 0
            return (
              <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${labelOf(r)}: ${series.map((s) => `${s.label} ${fa(Number(r[s.key] ?? 0))}`).join('، ')}`}>
                <rect x={x - gap / 2} y={padT} width={bw + gap} height={H - padT - padB} className="sc-hit" />
                {series.map((s) => {
                  const v = Number(r[s.key] ?? 0); if (!v) return null
                  const y0 = y(acc), y1 = y(acc + v); acc += v
                  return <rect key={s.key} x={x} y={y1 + 1} width={bw} height={Math.max(0, y0 - y1 - 2)} rx={3} className={s.cls} />
                })}
                <text x={x + bw / 2} y={H - 8} className="sc-tick" textAnchor="middle">{labelOf(r)}</text>
              </g>
            )
          })}
        </svg>
        {hover !== null && (
          <div className="sc-tip" style={{ insetInlineStart: `${((hover + 0.5) / rows.length) * 100}%` }} role="status">
            <b>{labelOf(rows[hover])}</b>
            {series.map((s) => <span key={s.key}><i className={s.cls} aria-hidden="true" />{s.label}: {fa(Number(rows[hover][s.key] ?? 0))}</span>)}
          </div>
        )}
      </div>
      <details className="sc-table"><summary>جدول داده‌ها</summary>
        <table className="p-table"><thead><tr><th scope="col">هفته</th>{series.map((s) => <th key={s.key} scope="col">{s.label}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}><td>{labelOf(r)}</td>{series.map((s) => <td key={s.key}>{fa(Number(r[s.key] ?? 0))}</td>)}</tr>)}</tbody></table>
      </details>
    </figure>
  )
}
export function BarList({ rows, empty }: { rows: { label: string; sub?: string; value: number; max: number; text: string }[]; empty: string }) {
  if (!rows.length) return <p className="p-muted">{empty}</p>
  return (
    <ul className="sc-barlist">
      {rows.map((r, i) => {
        const pct = Math.min(100, Math.round((r.value / Math.max(1, r.max)) * 100))
        return <li key={i}><span><b>{r.label}</b>{r.sub && <small>{r.sub}</small>}</span><span className="sc-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} className={pct >= 100 ? 'full' : ''} /></span><em>{r.text}</em></li>
      })}
    </ul>
  )
}
export const weekLabel = (iso: string) => fDate(Date.parse(iso) + 12 * 3600e3)
