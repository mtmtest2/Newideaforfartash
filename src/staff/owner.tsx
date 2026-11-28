// Owner dashboard pages: overview (KPIs + charts), reports, full event log and security.
// Money is deliberately absent: there is no payment gateway yet, so no revenue figure is shown or invented.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../auth/client'
import { fa } from '../lib/fa'
import { fDay } from '../lib/tehran'
import { Chip, Empty, Icon } from '../panel/ui'
import { useLoad, type Overview } from './parts'
import type { Reports, TeacherLoad } from './school/api'
import { BarList, Kpi, StackedColumns, useSchool, weekLabel } from './school/ui'

const SESSION_SERIES = [
  { key: 'held', label: 'برگزارشده', cls: 'ch-1' },
  { key: 'makeup', label: 'جبرانی', cls: 'ch-2' },
  { key: 'cancelled', label: 'تشکیل‌نشده', cls: 'ch-3' },
]
const pct = (x: number) => `${fa(Math.round(x * 100))}٪`

export function OwnerHome({ name, base }: { name: string; base: string }) {
  const { data: r } = useSchool<Reports>('/reports', 'owner')
  const { data: o } = useLoad<Overview>('/api/auth/admin/overview?role=owner')
  const { data: sec } = useLoad<Security>('/api/auth/admin/security?role=owner')
  const t = r?.totals
  const signupsLast = r ? r.signups[r.signups.length - 1].count : 0
  const signupsPrev = r ? r.signups[r.signups.length - 2].count : 0
  const staffTotal = o ? Object.values(o.staff).reduce((a, b) => a + b, 0) : undefined
  return (
    <div className="p-page p-dash sc-page">
      <div className="sc-head">
        <div><h2 className="p-greet">سلام {name.trim().split(/\s+/)[0]}</h2><p className="p-muted">{fDay(Date.now())} • نمای کلی آموزشگاه</p></div>
        <div className="p-btn-row"><Link to={`${base}/reports`} className="btn btn-ghost">{Icon.chart(18)} گزارش‌ها</Link><Link to={`${base}/classes?new=1`} className="btn btn-primary">{Icon.plus(18)} کلاس تازه</Link></div>
      </div>
      <div className="sc-kpis">
        <Kpi label="زبان‌آموزان فعال" value={t ? fa(t.members) : '—'} hint={r ? `${fa(signupsLast)} عضو تازه این هفته${signupsPrev ? ` (هفتهٔ قبل ${fa(signupsPrev)})` : ''}` : ' '} icon={Icon.user(20)} />
        <Kpi label="در کلاس ثبت‌نام‌شده" value={t ? (t.members ? pct(t.enrolled / t.members) : '—') : '—'} hint={t ? `${fa(t.enrolled)} نفر در ${fa(t.activeClasses)} کلاس فعال` : ' '} icon={Icon.users(20)} />
        <Kpi label="پرشدن ظرفیت" value={t ? (t.seats ? pct(t.taken / t.seats) : '—') : '—'} hint={t ? `${fa(t.taken)} از ${fa(t.seats)} صندلی` : ' '} icon={Icon.chart(20)} />
        <Kpi label="جلسه‌های ۴ هفتهٔ اخیر" value={t ? fa(t.held4) : '—'} hint={t ? `${pct(t.cancelRate4)} تشکیل نشد` : ' '} icon={Icon.calendar(20)} />
        <Kpi label="کارکنان فعال" value={staffTotal != null ? fa(staffTotal) : '—'} hint={o ? `${fa(o.staff.teacher)} استاد • ${fa(o.staff.supervisor)} سوپروایزر` : ' '} icon={Icon.checklist(20)} />
      </div>

      <div className="p-row sc-row sc-row-wide">
        <section className="p-card">
          <header className="p-card-head"><h2>جلسه‌های کلاس در ۸ هفتهٔ اخیر</h2><Link to={`${base}/calendar`}>تقویم {Icon.chevronLeft(16)}</Link></header>
          {r ? <StackedColumns title="جلسه‌های هر هفته بر اساس وضعیت" rows={r.weeks} series={SESSION_SERIES} labelOf={(w) => weekLabel(String(w.start))} /> : <div className="sc-chart-skel" />}
        </section>
        <section className="p-card">
          <header className="p-card-head"><h2>عضویت‌های تازه</h2></header>
          {r ? <StackedColumns title="تعداد عضویت تازه در هر هفته" rows={r.signups} series={[{ key: 'count', label: 'عضو تازه', cls: 'ch-1' }]} labelOf={(w) => weekLabel(String(w.start))} /> : <div className="sc-chart-skel" />}
        </section>
      </div>

      <div className="p-row sc-row">
        <section className="p-card">
          <header className="p-card-head"><h2>پرشدن کلاس‌ها</h2><Link to={`${base}/classes`}>کلاس‌ها {Icon.chevronLeft(16)}</Link></header>
          {r ? <BarList empty="هنوز کلاس فعالی نیست." rows={r.occupancy.slice(0, 6).map((c) => ({ label: c.title, sub: c.teacher, value: c.count, max: c.capacity, text: `${fa(c.count)}/${fa(c.capacity)}` }))} /> : null}
        </section>
        <section className="p-card">
          <header className="p-card-head"><h2>امنیت</h2><Link to={`${base}/security`}>جزئیات {Icon.chevronLeft(16)}</Link></header>
          {sec ? (
            <ul className="p-list a-checks">
              <li><span className={sec.locked.length ? 'a-wait' : 'a-ok'} aria-hidden="true">{sec.locked.length ? Icon.lock(16) : Icon.check(16)}</span><div><b>{sec.locked.length ? `${fa(sec.locked.length)} حساب قفل موقت` : 'حساب قفل‌شده‌ای نیست'}</b><small>پس از ۵ ورود ناموفق، ۱۵ دقیقه</small></div></li>
              <li><span className={sec.failed7 > 10 ? 'a-wait' : 'a-ok'} aria-hidden="true">{Icon.check(16)}</span><div><b>{fa(sec.failed7)} ورود ناموفق کارکنان در ۷ روز</b><small>{fa(sec.staffLogins7)} ورود موفق</small></div></li>
              <li><span className="a-ok" aria-hidden="true">{Icon.users(16)}</span><div><b>{fa(sec.sessions.staff)} نشست باز کارکنان • {fa(sec.sessions.members)} زبان‌آموز</b><small>نشست کارکنان ۸ ساعت، زبان‌آموز ۱۴ روز</small></div></li>
              <li><span className={sec.otpEnabled ? 'a-ok' : 'a-wait'} aria-hidden="true">{sec.otpEnabled ? Icon.check(16) : Icon.clock(16)}</span><div><b>ورود با کد پیامکی</b><small>{sec.otpEnabled ? 'فعال' : 'منتظر سرویس پیامک'}</small></div></li>
            </ul>
          ) : null}
        </section>
      </div>

      <div className="p-row sc-row">
        <section className="p-card">
          <header className="p-card-head"><h2>آخرین رویدادها</h2><Link to={`${base}/activity`}>همه {Icon.chevronLeft(16)}</Link></header>
          {o?.activity.length ? <ul className="p-list a-activity">{o.activity.slice(0, 6).map((a) => <li key={a.id}><div><b>{a.summary}</b><small>{a.when}</small></div></li>)}</ul> : <p className="p-muted">{o ? 'رویدادی نیست.' : '…'}</p>}
        </section>
        <section className="p-card sc-modules">
          <header className="p-card-head"><h2>بخش‌های آینده</h2><Chip tone="muted">هنوز ساخته نشده</Chip></header>
          <ul className="a-idea-grid">
            <li><b>مالی و پرداخت‌ها</b><small>بعد از اتصال درگاه پرداخت؛ تا آن موقع هیچ عدد مالی نمایش داده نمی‌شود.</small></li>
            <li><b>تأیید تخفیف و بازگشت وجه</b><small>درخواست‌هایی که فقط مالک تأیید می‌کند.</small></li>
            <li><b>گزارش پیامک‌ها</b><small>بعد از انتخاب سرویس پیامک.</small></li>
          </ul>
        </section>
      </div>
    </div>
  )
}

export function OwnerReports() {
  const { data: r } = useSchool<Reports>('/reports', 'owner')
  const { data: tl } = useSchool<{ docs: TeacherLoad[] }>('/teachers', 'owner')
  const t = r?.totals
  return (
    <div className="p-page sc-page">
      <div className="sc-kpis">
        <Kpi label="کلاس فعال" value={t ? fa(t.activeClasses) : '—'} />
        <Kpi label="ثبت‌نام در کلاس" value={t ? `${fa(t.enrolled)} نفر` : '—'} hint={t?.members ? `${pct(t.enrolled / t.members)} از زبان‌آموزان` : ' '} />
        <Kpi label="صندلی‌های خالی" value={t ? fa(t.seats - t.taken) : '—'} hint={t?.seats ? `${pct(1 - t.taken / t.seats)} ظرفیت` : ' '} />
        <Kpi label="تشکیل‌نشده (۴ هفته)" value={t ? fa(t.cancelled4) : '—'} hint={t ? `${pct(t.cancelRate4)} از جلسه‌ها` : ' '} />
      </div>
      <section className="p-card">
        <header className="p-card-head"><h2>جلسه‌ها بر اساس وضعیت (۸ هفته)</h2></header>
        {r ? <StackedColumns title="جلسه‌های هر هفته" rows={r.weeks} series={SESSION_SERIES} labelOf={(w) => weekLabel(String(w.start))} /> : <div className="sc-chart-skel" />}
      </section>
      <section className="p-card sc-tablecard">
        <header className="p-card-head"><h2>اساتید (۳۰ روز اخیر)</h2></header>
        {tl?.docs.length ? (
          <div className="p-table-wrap"><table className="p-table">
            <thead><tr><th scope="col">استاد</th><th scope="col">کلاس</th><th scope="col">زبان‌آموز</th><th scope="col">جلسهٔ برگزارشده</th><th scope="col">تشکیل‌نشده</th><th scope="col">نرخ تشکیل‌نشده</th></tr></thead>
            <tbody>{tl.docs.map((x) => { const rate = x.held30 + x.cancelled30 ? x.cancelled30 / (x.held30 + x.cancelled30) : 0; return (
              <tr key={x.id}><td className="p-td-title">{x.name}</td><td data-label="کلاس">{fa(x.classes)}</td><td data-label="زبان‌آموز">{fa(x.students)}</td><td data-label="برگزارشده">{fa(x.held30)}</td><td data-label="تشکیل‌نشده">{fa(x.cancelled30)}</td>
                <td data-label="نرخ">{x.held30 + x.cancelled30 ? <Chip tone={rate > 0.15 ? 'warn' : 'ok'}>{pct(rate)}</Chip> : '—'}</td></tr>) })}</tbody>
          </table></div>
        ) : <p className="p-muted">{tl ? 'داده‌ای نیست.' : '…'}</p>}
      </section>
      <section className="p-card">
        <header className="p-card-head"><h2>همهٔ کلاس‌ها بر اساس پرشدن</h2></header>
        {r ? <BarList empty="کلاس فعالی نیست." rows={r.occupancy.map((c) => ({ label: c.title, sub: c.teacher, value: c.count, max: c.capacity, text: `${fa(c.count)}/${fa(c.capacity)}` }))} /> : null}
      </section>
    </div>
  )
}

type AuditRow = { id: number; summary: string; actor: string; role: string; entity: string; action: string; when: string }
const GROUPS = [['', 'همه'], ['security', 'ورود و حساب‌ها'], ['school', 'کلاس‌ها'], ['content', 'محتوای سایت'], ['settings', 'تنظیمات']] as const
export function OwnerActivity() {
  const [group, setGroup] = useState('')
  const [q, setQ] = useState(''), [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const { data, error } = useLoad<{ docs: AuditRow[]; page: number; totalPages: number; totalDocs: number }>(`/api/auth/admin/audit?role=owner&group=${group}&q=${encodeURIComponent(query)}&page=${page}`)
  return (
    <div className="p-page sc-page">
      <form className="p-toolbar sc-toolbar" role="search" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(q.trim()) }}>
        <div className="p-tabs" role="group" aria-label="دسته">{GROUPS.map(([k, l]) => <button key={k} type="button" aria-pressed={group === k} className={group === k ? 'on' : ''} onClick={() => { setGroup(k); setPage(1) }}>{l}</button>)}</div>
        <label className="p-field sc-search"><span className="sr">جست‌وجو</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجو در رویدادها یا نام افراد" maxLength={60} /></label>
        <button className="btn btn-ghost" type="submit">جست‌وجو</button>
      </form>
      {error && <p className="err" role="alert">{error}</p>}
      <section className="p-card">
        <header className="p-card-head"><h2>گزارش رویدادها</h2>{data && <small className="p-muted">{fa(data.totalDocs)} رویداد • غیرقابل ویرایش و حذف</small>}</header>
        {data?.docs.length ? (
          <ul className="p-list a-activity sc-audit">{data.docs.map((a) => <li key={a.id}><div><b>{a.summary}</b><small>{a.when}{a.actor ? ` • ${a.actor}` : ''}</small></div></li>)}</ul>
        ) : <p className="p-muted">{data ? 'رویدادی پیدا نشد.' : 'در حال بارگذاری…'}</p>}
        {data && data.totalPages > 1 && (
          <div className="p-btn-row a-pages">
            <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>جدیدتر</button>
            <span className="p-muted">صفحهٔ {fa(page)} از {fa(data.totalPages)}</span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>قدیمی‌تر</button>
          </div>
        )}
      </section>
    </div>
  )
}

type Security = {
  locked: { id: number; kind: 'staff' | 'member'; name: string; username: string; until: string }[]
  failed7: number; failedRecent: { id: number; summary: string; when: string; ip: string | null }[]
  sessions: { staff: number; members: number }; staffLogins7: number; otpEnabled: boolean
}
export function OwnerSecurity() {
  const { data, reload } = useLoad<Security>('/api/auth/admin/security?role=owner')
  const [msg, setMsg] = useState('')
  const unlock = async (r: Security['locked'][number]) => {
    const res = await api(`/api/auth/admin/${r.kind === 'staff' ? 'staff' : 'members'}/${r.id}?role=owner`, { action: 'unlock' })
    setMsg(res.ok ? `قفل حساب «${r.name}» برداشته شد.` : res.message); reload()
  }
  return (
    <div className="p-page sc-page">
      <div className="sc-kpis">
        <Kpi label="حساب قفل‌شده" value={data ? fa(data.locked.length) : '—'} icon={Icon.lock(20)} />
        <Kpi label="ورود ناموفق کارکنان (۷ روز)" value={data ? fa(data.failed7) : '—'} icon={Icon.user(20)} />
        <Kpi label="نشست باز کارکنان" value={data ? fa(data.sessions.staff) : '—'} hint="بیشینه ۸ ساعت" icon={Icon.users(20)} />
        <Kpi label="نشست باز زبان‌آموزان" value={data ? fa(data.sessions.members) : '—'} hint="بیشینه ۱۴ روز" icon={Icon.users(20)} />
      </div>
      {msg && <p className="ok" role="status">{msg}</p>}
      <div className="p-row sc-row">
        <section className="p-card">
          <header className="p-card-head"><h2>حساب‌های قفل موقت</h2></header>
          {data?.locked.length ? (
            <ul className="a-rows">{data.locked.map((r) => <li key={`${r.kind}${r.id}`}><div className="a-who"><b>{r.name}</b><small><bdi dir="ltr">{r.username}</bdi> • {r.kind === 'staff' ? 'کارمند' : 'زبان‌آموز'}</small></div><div className="a-meta" /><div className="a-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => void unlock(r)}>رفع قفل</button></div></li>)}</ul>
          ) : <Empty icon={Icon.check(28)} title="حساب قفل‌شده‌ای نیست" text="حساب‌ها پس از ۵ ورود ناموفق، ۱۵ دقیقه قفل می‌شوند." />}
        </section>
        <section className="p-card">
          <header className="p-card-head"><h2>آخرین ورودهای ناموفق کارکنان</h2></header>
          {data?.failedRecent.length ? <ul className="p-list a-activity">{data.failedRecent.map((f) => <li key={f.id}><div><b>{f.summary}</b><small>{f.when}{f.ip ? <> • IP <bdi dir="ltr">{f.ip}</bdi></> : null}</small></div></li>)}</ul> : <p className="p-muted">{data ? 'در ۷ روز اخیر ورود ناموفقی نبوده است.' : '…'}</p>}
        </section>
      </div>
      <section className="p-card">
        <header className="p-card-head"><h2>تنظیمات امنیتی فعال</h2></header>
        <ul className="a-idea-grid sc-sec">
          <li><b>رمزها هش‌شده</b><small>دست‌کم ۱۰ نویسه؛ رمزهای ساده پذیرفته نمی‌شوند.</small></li>
          <li><b>کوکی رمزنگاری‌شده</b><small>توکن ورود هیچ‌وقت به مرورگر نمی‌رسد؛ هر نقش کوکی جدا دارد.</small></li>
          <li><b>محدودیت تلاش</b><small>۱۰ ورود در ۵ دقیقه برای هر IP؛ قفل حساب پس از ۵ خطا.</small></li>
          <li><b>بررسی نقش روی سرور</b><small>هر صفحه و هر درخواست، پیش از پاسخ، نقش را بررسی می‌کند.</small></li>
          <li><b>ورود با کد پیامکی</b><small>{data?.otpEnabled ? 'فعال' : 'آماده؛ منتظر انتخاب سرویس پیامک.'}</small></li>
          <li><b>گزارش غیرقابل حذف</b><small>همهٔ ورودها و تغییرات حساب‌ها و کلاس‌ها ثبت می‌شوند.</small></li>
        </ul>
      </section>
    </div>
  )
}
