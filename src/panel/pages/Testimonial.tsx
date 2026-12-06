import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../auth/client'
import { fa } from '../../lib/fa'
import { useLoad } from '../../staff/parts'
import { Skeleton } from '../Shell'
import { TESTIMONIAL_STATUS, type PrivateTestimonial } from '../testimonials'
import { Chip } from '../ui'

const path = '/api/auth/testimonials'
type Entry = { displayName: string; testimonial: PrivateTestimonial | null }

export default function TestimonialPage() {
  const { data, error, reload } = useLoad<Entry>(path)
  return (
    <div className="p-page">
      {error ? <section className="p-card"><p className="err" role="alert">{error}</p><button className="btn btn-ghost" onClick={reload}>تلاش دوباره</button></section>
        : data ? <TestimonialForm key={`${data.displayName}-${data.testimonial?.revision}-${data.testimonial?.status}`} entry={data} reload={reload} /> : <Skeleton />}
    </div>
  )
}

function TestimonialForm({ entry, reload }: { entry: Entry; reload: () => void }) {
  const [testimonial, setTestimonial] = useState(entry.testimonial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const status = testimonial && TESTIMONIAL_STATUS[testimonial.status]
  const editable = !testimonial || testimonial.status === 'rejected'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    const result = await api<{ testimonial: PrivateTestimonial }>(path, {
      displayName: entry.displayName,
      text: String(form.get('text') ?? '').trim(),
      rating: Number(form.get('rating')),
      consent: form.has('consent'),
      revision: testimonial?.revision ?? null,
    })
    setBusy(false)
    if (result.ok) setTestimonial(result.data.testimonial)
    else {
      setError(result.message)
      if (result.status === 409 || result.error === 'consent_required') reload()
    }
  }

  return (
    <section className="p-card p-testimonial">
      <header className="p-card-head"><h2>{testimonial ? 'وضعیت نظر' : 'ثبت تجربه'}</h2>{status && <Chip tone={status.tone}>{status.label}</Chip>}</header>
      {testimonial?.status === 'rejected' && <p role="status" className="p-form-note">{testimonial.rejectionReason ? `دلیل رد: ${testimonial.rejectionReason}` : 'نظر قبلی تأیید نشد.'} می‌توانید آن را ویرایش و دوباره ارسال کنید.</p>}
      {editable ? (
        <form className="p-form" onSubmit={submit}>
          <label className="p-field"><span>نظر شما</span><textarea name="text" rows={5} minLength={20} maxLength={600} required defaultValue={testimonial?.text} aria-describedby="testimonial-length" /></label>
          <small className="p-muted" id="testimonial-length">۲۰ تا ۶۰۰ نویسه</small>
          <fieldset className="p-review-rating">
            <legend>امتیاز تجربهٔ شما از ۵</legend>
            <div>{[1, 2, 3, 4, 5].map((rating) => <label key={rating}><input type="radio" name="rating" value={rating} required defaultChecked={testimonial?.rating === rating} /><span>{fa(rating)}</span></label>)}</div>
          </fieldset>
          <label className="sc-check p-review-consent"><input type="checkbox" name="consent" required /><span>موافقم در صورت تأیید پشتیبانی، متن و امتیاز نظر با نام «{entry.displayName}» روی وب‌سایت منتشر شود.</span></label>
          {error && <p className="err" role="alert">{error}</p>}
          <div className="p-btn-row"><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'در حال ارسال…' : 'ارسال برای بررسی'}</button></div>
        </form>
      ) : testimonial && <>
        <p className="p-form-note" role="status">{testimonial.status === 'pending' ? 'نظر شما ثبت شد و پس از تأیید پشتیبانی منتشر می‌شود.' : 'نظر شما روی وب‌سایت منتشر شده است.'}</p>
        <div className="p-answer"><b>{fa(testimonial.rating)} از ۵</b><p>{testimonial.text}</p></div>
        {testimonial.status === 'published' ? <Link className="btn btn-ghost" to="/#testimonials">مشاهدهٔ نظرها در وب‌سایت</Link> : <button className="btn btn-ghost" type="button" onClick={reload}>بررسی آخرین وضعیت</button>}
      </>}
    </section>
  )
}
