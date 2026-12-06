import { useState, type FormEvent } from 'react'
import { api } from '../auth/client'
import { fa } from '../lib/fa'
import { Skeleton } from '../panel/Shell'
import { TESTIMONIAL_STATUS, type PrivateTestimonial, type TestimonialStatus } from '../panel/testimonials'
import { Chip, Modal } from '../panel/ui'
import { useLoad, when } from './parts'

type Role = 'support' | 'owner'
type Decision = 'published' | 'rejected'
const path = '/api/auth/admin/testimonials'
const filters: TestimonialStatus[] = ['pending', 'published', 'rejected']

export default function Testimonials({ role }: { role: Role }) {
  const [status, setStatus] = useState<TestimonialStatus>('pending')
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState('')
  const refresh = () => setVersion((v) => v + 1)

  return (
    <div className="p-page">
      <div className="p-toolbar p-review-filters" role="group" aria-label="وضعیت نظرها">
        {filters.map((item) => <button key={item} type="button" className={`btn ${status === item ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={status === item}
          onClick={() => { setStatus(item); setPage(1); setNotice('') }}>{TESTIMONIAL_STATUS[item].label}</button>)}
      </div>
      {notice && <p role="status" className="p-form-note">{notice}</p>}
      <ReviewList key={`${status}-${page}-${version}`} role={role} status={status} page={page} onPage={setPage} onChanged={(message) => { setNotice(message); refresh() }} />
    </div>
  )
}

function ReviewList({ role, status, page, onPage, onChanged }: {
  role: Role; status: TestimonialStatus; page: number; onPage: (page: number) => void; onChanged: (message: string) => void
}) {
  const { data, error, reload } = useLoad<{ docs: PrivateTestimonial[]; totalPages: number }>(`${path}?role=${role}&status=${status}&page=${page}`)
  const [selected, setSelected] = useState<{ item: PrivateTestimonial; decision: Decision } | null>(null)

  if (error) return <section className="p-card"><p role="alert" className="err">{error}</p><button type="button" className="btn btn-ghost" onClick={reload}>تلاش دوباره</button></section>
  if (!data) return <Skeleton />

  return (
    <>
      {data.docs.length ? <ul className="p-review-list">
        {data.docs.map((item) => (
          <li className="p-card p-testimonial" key={item.id}>
            <header className="p-card-head"><h2>{item.displayName}</h2><Chip tone={TESTIMONIAL_STATUS[item.status].tone}>{TESTIMONIAL_STATUS[item.status].label}</Chip></header>
            <div className="p-review-meta"><b>{fa(item.rating)} از ۵</b><span>آخرین تغییر {when(item.updatedAt)}</span></div>
            <div className="p-answer"><p>{item.text}</p></div>
            {item.rejectionReason && <p className="p-form-note">دلیل رد: {item.rejectionReason}</p>}
            {item.status === 'pending' && <div className="p-btn-row">
              <button type="button" className="btn btn-primary" onClick={() => setSelected({ item, decision: 'published' })}>تأیید و انتشار</button>
              <button type="button" className="btn btn-ghost" onClick={() => setSelected({ item, decision: 'rejected' })}>رد نظر</button>
            </div>}
          </li>
        ))}
      </ul> : <p className="p-card p-muted">نظری با این وضعیت وجود ندارد.</p>}
      {(page > 1 || data.totalPages > 1) && <div className="p-btn-row p-review-pages">
        <button type="button" className="btn btn-ghost" onClick={() => onPage(page - 1)} disabled={page < 2}>صفحهٔ قبل</button>
        <span>صفحهٔ {fa(page)}</span>
        <button type="button" className="btn btn-ghost" onClick={() => onPage(page + 1)} disabled={page >= data.totalPages}>صفحهٔ بعد</button>
      </div>}
      {selected && <ReviewDecision role={role} {...selected} onClose={() => setSelected(null)} onChanged={onChanged} />}
    </>
  )
}

function ReviewDecision({ role, item, decision, onClose, onChanged }: {
  role: Role; item: PrivateTestimonial; decision: Decision; onClose: () => void; onChanged: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const publishing = decision === 'published'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    const result = await api(`${path}/${item.id}?role=${role}`, { decision, revision: item.revision, reason: form.get('reason') })
    if (result.ok) onChanged(publishing ? 'نظر منتشر شد.' : 'نظر رد شد.')
    else if (result.status === 409) onChanged(result.message)
    else { setBusy(false); setError(result.message) }
  }

  return (
    <Modal open title={publishing ? 'انتشار نظر' : 'رد نظر زبان‌آموز'} onClose={onClose}>
      <form className="p-form" onSubmit={submit}>
        {publishing ? <p className="p-modal-text">نظر «{item.displayName}» با همین متن، امتیاز و نام روی وب‌سایت نمایش داده می‌شود.</p>
          : <label className="p-field"><span>دلیل رد (اختیاری، قابل مشاهده برای زبان‌آموز)</span><textarea name="reason" rows={3} maxLength={300} /></label>}
        {error && <p className="err" role="alert">{error}</p>}
        <button type="submit" className={`btn ${publishing ? 'btn-primary' : 'btn-ghost'}`} disabled={busy}>{busy ? 'در حال ثبت…' : publishing ? 'انتشار روی وب‌سایت' : 'ثبت رد نظر'}</button>
      </form>
    </Modal>
  )
}
