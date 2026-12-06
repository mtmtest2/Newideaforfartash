import { useState, type FormEvent } from 'react'
import { CONTACT } from '../../components/Footer'
import { fa } from '../../lib/fa'
import { formatDate } from '../../lib/jalali'
import { REQUEST_STATUS, useRequestSubmit, type RequestPage, type Ticket } from '../../lib/serviceRequests'
import { useLoad } from '../../staff/parts'
import { Skeleton } from '../Shell'
import { Chip, Icon, Modal } from '../ui'

export default function Support() {
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  return (
    <div className="p-page">
      <div className="p-support-top">
        <div className="p-card p-contact-card">
          <span className="p-stat-ico">{Icon.support()}</span>
          <div><b>نیاز به کمک فوری دارید؟</b><small>شنبه تا پنجشنبه، ۹ تا ۲۱</small></div>
          <a className="btn btn-ghost btn-sm" href={`tel:${CONTACT.phone}`}><bdi dir="ltr">{CONTACT.phoneDisplay}</bdi></a>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => { setOpen(true); setSent(false) }}>{Icon.plus(20)} درخواست جدید</button>
      </div>
      {sent && <p className="ok" role="status">درخواست شما ثبت شد. پاسخ تیم پشتیبانی را همین‌جا می‌بینید.</p>}
      <TicketList key={`${page}-${refresh}`} page={page} onPage={setPage} />
      {open && <NewTicket close={() => setOpen(false)} onSent={() => {
        setOpen(false); setSent(true); setPage(1); setRefresh((v) => v + 1)
      }} />}
    </div>
  )
}

function TicketList({ page, onPage }: { page: number; onPage: (page: number) => void }) {
  const { data, error, reload } = useLoad<RequestPage<Ticket>>(`/api/auth/tickets?page=${page}`)
  if (error) return <section className="p-card"><p className="err" role="alert">{error}</p><button className="btn btn-ghost" onClick={reload}>تلاش دوباره</button></section>
  if (!data) return <Skeleton />
  return (
    <section className="p-card">
      <header className="p-card-head"><h2>درخواست‌های پشتیبانی</h2><button className="btn btn-ghost btn-sm" onClick={reload}>به‌روزرسانی</button></header>
      {data.docs.length ? <ul className="p-tickets">{data.docs.map((t) => (
        <li key={t.id} className="p-request">
          <div className="p-ticket-top"><b>{t.subject}</b><Chip tone={REQUEST_STATUS[t.status].tone}>{REQUEST_STATUS[t.status].label}</Chip></div>
          <p className="p-request-text">{t.message}</p>
          {t.reply && <div className="p-answer"><b>پاسخ پشتیبانی</b><p className="p-request-text">{t.reply}</p></div>}
          <small className="p-muted">تیکت {fa(t.id)} • واحد {t.department} • {formatDate(new Date(t.createdAt))}</small>
        </li>
      ))}</ul> : <p className="p-muted">هنوز درخواستی ثبت نکرده‌اید.</p>}
      {(page > 1 || data.totalPages > 1) && <div className="p-btn-row p-review-pages">
        <button className="btn btn-ghost" disabled={page === 1} onClick={() => onPage(page - 1)}>صفحهٔ قبل</button>
        <span>صفحهٔ {fa(page)}</span>
        <button className="btn btn-ghost" disabled={page >= data.totalPages} onClick={() => onPage(page + 1)}>صفحهٔ بعد</button>
      </div>}
    </section>
  )
}

function NewTicket({ close, onSent }: { close: () => void; onSent: () => void }) {
  const { busy, err, send } = useRequestSubmit('/api/auth/tickets')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (await send(Object.fromEntries(new FormData(event.currentTarget)))) onSent()
  }
  return (
    <Modal open onClose={() => { if (!busy) close() }} title="درخواست پشتیبانی جدید">
      <form className="p-form" onSubmit={submit}>
        <label className="p-field"><span>واحد</span><select name="department"><option>آموزش</option><option>مالی</option><option>فنی</option></select></label>
        <label className="p-field"><span>موضوع</span><input name="subject" required maxLength={120} placeholder="مثلاً جابه‌جایی ساعت کلاس…" /></label>
        <label className="p-field"><span>توضیح</span><textarea name="message" rows={5} required minLength={10} maxLength={1500} /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'در حال ثبت…' : 'ثبت درخواست'}</button>
      </form>
    </Modal>
  )
}
