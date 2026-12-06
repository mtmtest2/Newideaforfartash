import { useState, type FormEvent } from 'react'
import { api } from '../auth/client'
import { fa } from '../lib/fa'
import { REQUEST_KIND, REQUEST_STATUS, type RequestItem, type RequestPage } from '../lib/serviceRequests'
import { Skeleton } from '../panel/Shell'
import { Chip, Modal } from '../panel/ui'
import { useLoad, when } from './parts'

const path = '/api/auth/admin/requests'
type Role = 'support' | 'owner'
type Selection = { item: RequestItem; action: 'answer' | 'close' }

export default function Requests({ role }: { role: Role }) {
  const [kind, setKind] = useState('')
  const [status, setStatus] = useState('open')
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [notice, setNotice] = useState('')
  const query = new URLSearchParams({ role, kind, status, page: String(page) })
  return (
    <div className="p-page">
      <div className="p-toolbar p-review-filters">
        <label className="p-field"><span>نوع درخواست</span><select value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); setNotice('') }}>
          <option value="">همهٔ درخواست‌ها</option>{Object.entries(REQUEST_KIND).map(([v, label]) => <option value={v} key={v}>{label}</option>)}
        </select></label>
        <label className="p-field"><span>وضعیت</span><select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); setNotice('') }}>
          {Object.entries(REQUEST_STATUS).map(([v, s]) => <option value={v} key={v}>{s.label}</option>)}
        </select></label>
      </div>
      {notice && <p className="p-form-note" role="status">{notice}</p>}
      <RequestList key={`${query}-${refresh}`} url={`${path}?${query}`} role={role} page={page} onPage={setPage}
        onChanged={(message) => { setNotice(message); setRefresh((v) => v + 1) }} />
    </div>
  )
}

function RequestList({ url, role, page, onPage, onChanged }: {
  url: string; role: Role; page: number; onPage: (p: number) => void; onChanged: (msg: string) => void
}) {
  const { data, error, reload } = useLoad<RequestPage<RequestItem>>(url)
  const [selection, setSelection] = useState<Selection | null>(null)
  if (error) return <section className="p-card"><p className="err" role="alert">{error}</p><button className="btn btn-ghost" onClick={reload}>تلاش دوباره</button></section>
  if (!data) return <Skeleton />
  return (
    <>
      {data.docs.length ? <ul className="p-review-list">{data.docs.map((item) => (
        <li className="p-card p-testimonial p-request" key={item.id}>
          <header className="p-card-head"><h2>{item.subject || item.contactName || REQUEST_KIND[item.kind]}</h2><Chip tone={REQUEST_STATUS[item.status].tone}>{REQUEST_STATUS[item.status].label}</Chip></header>
          <div className="p-review-meta"><b>{REQUEST_KIND[item.kind]} {fa(item.id)}</b><span>{when(item.createdAt)}</span></div>
          {item.kind === 'ticket' && <p>{item.contactName || 'زبان‌آموز'} • واحد {item.department}</p>}
          {item.phone && <p>موبایل <a href={`tel:${item.phone}`}><bdi dir="ltr">{item.phone}</bdi></a></p>}
          {item.email && <p>ایمیل <bdi dir="ltr">{item.email}</bdi></p>}
          {item.language && <p>{item.language} • زمان پیشنهادی تماس {item.contactTime}</p>}
          {item.message && <div className="p-answer"><p className="p-request-text">{item.message}</p></div>}
          {item.reply && <div className="p-answer"><b>پاسخ پشتیبانی</b><p className="p-request-text">{item.reply}</p></div>}
          {item.status !== 'closed' && <div className="p-btn-row">
            {item.kind === 'ticket' && item.status === 'open' && <button className="btn btn-primary" onClick={() => setSelection({ item, action: 'answer' })}>پاسخ به تیکت</button>}
            <button className="btn btn-ghost" onClick={() => setSelection({ item, action: 'close' })}>{item.kind === 'ticket' ? 'بستن تیکت' : 'پایان پیگیری'}</button>
          </div>}
        </li>
      ))}</ul> : <p className="p-card p-muted">درخواستی با این فیلترها وجود ندارد.</p>}
      {(page > 1 || data.totalPages > 1) && <div className="p-btn-row p-review-pages">
        <button className="btn btn-ghost" disabled={page === 1} onClick={() => onPage(page - 1)}>صفحهٔ قبل</button>
        <span>صفحهٔ {fa(page)}</span>
        <button className="btn btn-ghost" disabled={page >= data.totalPages} onClick={() => onPage(page + 1)}>صفحهٔ بعد</button>
      </div>}
      {selection && <RequestAction role={role} {...selection} close={() => setSelection(null)} onChanged={onChanged} />}
    </>
  )
}

function RequestAction({ role, item, action, close, onChanged }: Selection & { role: Role; close: () => void; onChanged: (msg: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const answering = action === 'answer'
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const reply = new FormData(event.currentTarget).get('reply')
    setBusy(true)
    setError('')
    const result = await api(`${path}/${item.id}?role=${role}`, { action, revision: item.revision, reply })
    if (result.ok) onChanged(answering ? 'پاسخ برای زبان‌آموز ثبت شد.' : 'پیگیری درخواست پایان یافت.')
    else if (result.status === 409) onChanged(result.message)
    else { setBusy(false); setError(result.message) }
  }
  return (
    <Modal open title={answering ? 'پاسخ به تیکت' : 'پایان پیگیری'} onClose={() => { if (!busy) close() }}>
      <form className="p-form" onSubmit={submit}>
        {answering ? <label className="p-field"><span>پاسخ قابل مشاهده برای زبان‌آموز</span><textarea name="reply" rows={4} required minLength={2} maxLength={1500} /></label>
          : <p>درخواست {fa(item.id)} بسته شود؟</p>}
        {error && <p className="err" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'در حال ثبت…' : answering ? 'ثبت پاسخ' : 'بستن درخواست'}</button>
      </form>
    </Modal>
  )
}
