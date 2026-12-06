import { useState } from 'react'
import { Link } from 'react-router-dom'
import { fa } from '../../lib/fa'
import { DAY, fDayTime, fTime } from '../../lib/tehran'
import { Skeleton } from '../../panel/Shell'
import { Chip, Empty, Icon } from '../../panel/ui'
import type { ClassT, SessionT } from './api'
import { slotText, useSchool } from './ui'

export type ClassRole = 'member' | 'teacher' | 'reception'
export const areaOf = (as: ClassRole) => as === 'member' ? '/panel' : '/' + as
export const classesPath = (as: ClassRole) => areaOf(as) + (as === 'member' ? '/courses' : '/classes')

export function useMyClasses(as: ClassRole, next = false) {
  const [now] = useState(Date.now)
  return useSchool<{ classes: ClassT[]; sessions: SessionT[] }>(as === 'reception' ? '/reception-classes' : '/mine', as, next
    ? { from: new Date(now - DAY).toISOString(), to: new Date(now + 41 * DAY).toISOString() }
    : { from: new Date(now).toISOString(), to: new Date(now).toISOString() })
}

export function ClassOverview({ as, name }: { as: ClassRole; name: string }) {
  const { data, error, reload } = useMyClasses(as, true)
  const base = areaOf(as)
  const next = data?.sessions.find((s) => (s.state === 'live' || s.state === 'scheduled') && Date.parse(s.endsAt) > Date.now())
  const meeting = data?.classes.find((c) => c.id === next?.classId)?.meetingUrl
  return (
    <div className="p-page">
      <section className="p-card">
        <h2 className="p-section-title">سلام، {name}</h2>
        <div className="p-btn-row">
          <Link className="btn btn-primary" to={base + '/schedule'}>برنامهٔ کلاس‌ها</Link>
          <Link className="btn btn-ghost" to={classesPath(as)}>کلاس‌های من</Link>
        </div>
      </section>
      {error ? <section className="p-card"><p className="err" role="alert">{error}</p><button className="btn btn-ghost" onClick={reload}>تلاش دوباره</button></section>
        : !data ? <Skeleton /> : (
          <section className="p-card">
            <header className="p-card-head"><h2>جلسهٔ بعدی</h2><span className="p-muted">{fa(data.classes.length)} کلاس</span></header>
            {next ? <div className="sc-next">
              <div><b>{next.title} <bdi>{next.level}</bdi></b><small>{fDayTime(next.startsAt)} تا {fTime(next.endsAt)} به وقت تهران</small></div>
              {meeting && next.mode === 'online' && <a className="btn btn-primary btn-sm" href={meeting} target="_blank" rel="noopener noreferrer">ورود به کلاس</a>}
            </div> : <p className="p-muted">در شش هفتهٔ آینده جلسه‌ای در برنامه نیست.</p>}
          </section>
        )}
    </div>
  )
}

export function EnrolledClasses({ as }: { as: ClassRole }) {
  const { data, error, reload } = useMyClasses(as)
  const base = areaOf(as)
  return (
    <div className="p-page">
      {error ? <section className="p-card"><p className="err" role="alert">{error}</p><button className="btn btn-ghost" onClick={reload}>تلاش دوباره</button></section>
        : !data ? <Skeleton /> : !data.classes.length ? <section className="p-card"><Empty icon={Icon.courses(28)} title="هنوز کلاسی ندارید" text="کلاس‌های تخصیص‌یافته در این صفحه نمایش داده می‌شوند." /></section>
          : <ul className="p-review-list">{data.classes.map((c) => <li className="p-card p-testimonial" key={c.id}>
            <header className="p-card-head"><h2>{c.title} <bdi>{c.level}</bdi></h2><Chip tone={c.status === 'active' ? 'ok' : 'muted'}>{c.status === 'active' ? 'فعال' : 'متوقف'}</Chip></header>
            <p>{c.languageLabel} • {as === 'teacher' ? `${fa(c.count)} زبان‌آموز` : c.teacher.name}</p>
            <p className="p-muted">{slotText(c.slots)}{c.room ? ` • ${c.room}` : ''}</p>
            <div className="p-btn-row">
              {as !== 'reception' && <Link className="btn btn-ghost btn-sm" to={`${base}/assignments?class=${c.id}`}>تکالیف</Link>}
              <Link className="btn btn-ghost btn-sm" to={`${base}/${as === 'reception' ? 'groups' : 'messages'}?class=${c.id}`}>گروه کلاس</Link>
              <Link className="btn btn-ghost btn-sm" to={`${base}/attendance?class=${c.id}`}>حضور و غیاب</Link>
              {as === 'reception' && c.status === 'active' && c.mode === 'online' && c.meetingUrl &&
                <a className="btn btn-ghost btn-sm" href={c.meetingUrl} target="_blank" rel="noopener noreferrer">ورود به کلاس</a>}
            </div>
          </li>)}</ul>}
    </div>
  )
}
