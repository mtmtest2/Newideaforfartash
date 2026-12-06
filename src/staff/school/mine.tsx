// "برنامهٔ کلاس‌ها" for students (/panel/schedule) and teachers (/teacher/schedule): the real timetable the supervisor
// built, with cancellations, make-ups and moved sessions. Teachers can report a session as "not held".
import { useState } from 'react'
import { fa } from '../../lib/fa'
import { DAY, fDayTime, fTime, relDay, weekStart } from '../../lib/tehran'
import { Empty, Icon } from '../../panel/ui'
import type { ClassT, SessionT } from './api'
import { SessionChips, SessionDialog, WeekCalendar, WeekNav, slotText, useSchool } from './ui'

export function MySchedule({ as }: { as: 'member' | 'teacher' }) {
  const [from, setFrom] = useState(() => weekStart())
  const { data, reload, error } = useSchool<{ classes: ClassT[]; sessions: SessionT[] }>('/mine', as, { from: new Date(from).toISOString(), to: new Date(from + 7 * DAY).toISOString() })
  const { data: soon } = useSchool<{ classes: ClassT[]; sessions: SessionT[] }>('/mine', as, { from: new Date(Date.now() - 3 * 3600e3).toISOString(), to: new Date(Date.now() + 21 * DAY).toISOString() })
  const [pick, setPick] = useState<SessionT | null>(null)
  const changes = (soon?.sessions ?? []).filter((s) => Date.parse(s.endsAt) > Date.now() && (s.state === 'cancelled' || s.kind !== 'regular' || s.movedFrom))
  const next = (soon?.sessions ?? []).find((s) => ['scheduled', 'live'].includes(s.state) && Date.parse(s.endsAt) > Date.now())
  const urlOf = (s: SessionT | null) => (s ? (soon?.classes ?? data?.classes)?.find((c) => c.id === s.classId)?.meetingUrl ?? null : null)
  if (error) return <div className="p-page"><p className="err" role="alert">{error}</p></div>
  if (data && !data.classes.length) return (
    <div className="p-page"><section className="p-card"><Empty icon={Icon.calendar(28)} title={as === 'teacher' ? 'هنوز کلاسی به شما سپرده نشده' : 'هنوز در کلاسی ثبت نشده‌اید'}
      text={as === 'teacher' ? 'سوپروایزر کلاس‌ها را می‌سازد و برنامهٔ شما همین‌جا نمایش داده می‌شود.' : 'سوپروایزر شما را در کلاس مناسب قرار می‌دهد؛ بعد برنامهٔ جلسه‌ها همین‌جا نمایش داده می‌شود.'} /></section></div>
  )
  return (
    <div className="p-page sc-page">
      {next && (
        <section className="p-card sc-next">
          <div><small className="p-muted">جلسهٔ بعدی</small><b>{next.title} <bdi>{next.level}</bdi></b><span>{relDay(Date.parse(next.startsAt))}، ساعت {fTime(next.startsAt)} تا {fTime(next.endsAt)}{next.kind === 'makeup' ? ' • جبرانی' : ''}</span></div>
          <div className="p-btn-row">
            {urlOf(next) && next.mode !== 'in-person' && <a className="btn btn-primary btn-sm" href={urlOf(next)!} target="_blank" rel="noopener noreferrer">{Icon.live(16)} ورود به کلاس</a>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPick(next)}>جزئیات</button>
          </div>
        </section>
      )}
      {changes.length > 0 && (
        <section className="p-card sc-changes">
          <header className="p-card-head"><h2>تغییرات برنامه</h2></header>
          <ul className="sc-sessions">
            {changes.map((s) => <li key={s.id} className={`is-${s.state}`}><span className="sc-sdate"><b>{s.title} <bdi>{s.level}</bdi></b><small>{fDayTime(s.startsAt)}</small></span><SessionChips s={s} /><small className="p-muted sc-reason">{s.state === 'cancelled' ? `${s.cancelReason ?? ''}${s.makeup ? ' • جبرانی گذاشته شده' : ' • جبرانی به‌زودی اعلام می‌شود'}` : s.movedFrom ? `به‌جای ${fDayTime(s.movedFrom)}` : ''}</small></li>)}
          </ul>
        </section>
      )}
      <div className="p-toolbar"><WeekNav from={from} setFrom={setFrom} /><p className="p-muted p-tz">ساعت‌ها به وقت تهران</p></div>
      {data ? <WeekCalendar from={from} sessions={data.sessions} onPick={setPick} empty="کلاسی ندارید" /> : <div className="p-card sc-chart-skel" />}
      {data && (
        <section className="p-card">
          <header className="p-card-head"><h2>{as === 'teacher' ? 'کلاس‌های من' : 'کلاس‌های من'}</h2><small className="p-muted">{fa(data.classes.length)} کلاس</small></header>
          <ul className="p-list sc-list">
            {data.classes.map((c) => <li key={c.id}><span className={`p-dot c-${c.color}`} aria-hidden="true" /><div><b>{c.title} <bdi>{c.level}</bdi></b><small>{as === 'member' ? `استاد ${c.teacher.name} • ` : `${fa(c.count)} زبان‌آموز • `}{slotText(c.slots)}{c.mode === 'in-person' && c.room ? ` • ${c.room}` : ''}</small></div></li>)}
          </ul>
        </section>
      )}
      <SessionDialog session={pick} as={as} manage={false} report={as === 'teacher'} meetingUrl={urlOf(pick)} onClose={() => setPick(null)} onChanged={() => { setPick(null); reload() }} />
    </div>
  )
}
