import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fa } from '../../lib/fa'
import { atTehran, fDayTime, ymdOf } from '../../lib/tehran'
import { Skeleton } from '../../panel/Shell'
import { spost } from './api'
import { useMyClasses, type ClassRole } from './overview'
import { useSchool } from './ui'

type Section = 'messages' | 'tasks' | 'attendance'
type Page<T> = { docs: T[]; more: boolean }
type Message = { id: number; author: string; text: string; createdAt: string; editedAt: string | null; deletedAt: string | null; own: boolean }
type MessagePage = Page<Message> & { locked: boolean }
type Answer = { memberId: number; student: string; answer: string; score: number | null; feedback: string | null; updatedAt: string }
type Task = { id: number; title: string; instructions: string; dueAt: string; maxScore: number; answers: Answer[] }
const attendanceLabels = { present: 'حاضر', absent: 'غایب', late: 'با تأخیر', excused: 'غیبت موجه' } as const
type Attendance = { session: number | null; sessions: { id: number; startsAt: string }[]; more: boolean; rows: { id: number; name: string; status: keyof typeof attendanceLabels | null }[] }

export default function ClassActivity({ as, section }: { as: ClassRole; section: Section }) {
  const { data, error, reload } = useMyClasses(as)
  const [query, setQuery] = useSearchParams()
  if (error) return <ErrorCard error={error} reload={reload} />
  if (!data) return <Skeleton />
  if (!data.classes.length) return <div className="p-page"><p className="p-card p-muted">هنوز کلاسی ندارید.</p></div>
  const id = data.classes.find((c) => c.id === Number(query.get('class')))?.id ?? data.classes[0].id
  return (
    <div className="p-page">
      <div className="p-toolbar"><label className="p-field"><span>کلاس</span><select value={id} onChange={(e) => setQuery({ class: e.target.value }, { replace: true })}>
        {data.classes.map((c) => <option value={c.id} key={c.id}>{c.title} {c.level}</option>)}
      </select></label></div>
      <ActivityPages key={id} id={id} as={as} section={section} />
    </div>
  )
}

function ErrorCard({ error, reload }: { error: string; reload: () => void }) {
  return <section className="p-card"><p className="err" role="alert">{error}</p><button className="btn btn-ghost" onClick={reload}>تلاش دوباره</button></section>
}

function ActivityPages(props: { id: number; as: ClassRole; section: Section }) {
  const [cursors, setCursors] = useState<number[]>([])
  return <ActivityContent key={cursors.length} {...props} before={cursors.at(-1)} canBack={cursors.length > 0}
    next={(id) => setCursors((prev) => [...prev, id])} back={() => setCursors((prev) => prev.slice(0, -1))} />
}

function ActivityContent({ as, id, section, before, canBack, next, back }: {
  as: ClassRole; id: number; section: Section; before?: number; canBack: boolean; next: (id: number) => void; back: () => void
}) {
  const path = `/activity/${id}`
  const [session, setSession] = useState<number>()
  const { data, error, reload } = useSchool<MessagePage | Page<Task> | Attendance>(path, as, { section, before, session })
  useEffect(() => {
    if (section !== 'messages' || canBack) return
    const refresh = () => { if (!document.hidden) reload() }
    const timer = window.setInterval(refresh, 12000)
    document.addEventListener('visibilitychange', refresh)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [section, canBack, reload])
  if (error) return <ErrorCard error={error} reload={reload} />
  if (!data) return <Skeleton />
  const teacher = as === 'teacher'
  const common = { path, as, reload }
  const last = ('sessions' in data ? data.sessions : data.docs).at(-1)?.id
  return (
    <>
      {section === 'messages' && <GroupMessages data={data as MessagePage} {...common} latest={!canBack} />}
      {section === 'tasks' && <>
        {teacher && !canBack && <ActivityForm {...common} label="ثبت تکلیف" build={(form) => {
          const due = atTehran(String(form.get('date')), String(form.get('time')))
          return { action: 'task', title: form.get('title'), instructions: form.get('instructions'),
            maxScore: form.get('score'), dueAt: Number.isFinite(due) ? new Date(due).toISOString() : '' }
        }}>
          <label className="p-field"><span>عنوان تکلیف</span><input name="title" required maxLength={100} /></label>
          <label className="p-field"><span>توضیحات تکلیف</span><textarea name="instructions" required maxLength={1500} rows={3} /></label>
          <div className="p-form-grid">
            <label className="p-field"><span>تاریخ مهلت (میلادی)</span><input type="date" name="date" min={ymdOf(Date.now())} dir="ltr" required /></label>
            <label className="p-field"><span>ساعت مهلت (تهران)</span><input type="time" name="time" dir="ltr" required /></label>
            <label className="p-field"><span>نمرهٔ کل</span><input type="number" name="score" min="1" max="100" defaultValue="20" required /></label>
          </div>
        </ActivityForm>}
        {(data as Page<Task>).docs.length ? <ul className="p-review-list">{(data as Page<Task>).docs.map((t) =>
          <li className="p-card p-testimonial p-request" key={t.id}>
            <header className="p-card-head"><h2>{t.title}</h2></header>
            <p className="p-muted">مهلت {fDayTime(t.dueAt)} • نمرهٔ کل {fa(t.maxScore)}</p>
            <p className="p-request-text">{t.instructions}</p>
            {t.answers.map((a) => <div className="p-answer" key={a.memberId}>
              <b>{teacher ? a.student : 'پاسخ شما'}</b><p className="p-request-text">{a.answer}</p>
              {a.score !== null && <p>نمرهٔ {fa(a.score)} از {fa(t.maxScore)}</p>}
              {a.feedback && <p className="p-request-text">{a.feedback}</p>}
              {teacher && <ActivityForm key={a.updatedAt} {...common} embedded label="ثبت نمره" build={(form) => ({
                action: 'grade', task: t.id, member: a.memberId, score: Number(form.get('score')), feedback: form.get('feedback'), version: a.updatedAt,
              })}>
                <label className="p-field"><span>نمره</span><input type="number" name="score" min="0" max={t.maxScore} step="0.01" defaultValue={a.score ?? ''} required /></label>
                <label className="p-field"><span>بازخورد</span><textarea name="feedback" rows={2} maxLength={1500} defaultValue={a.feedback ?? ''} /></label>
              </ActivityForm>}
            </div>)}
            {!teacher && (t.answers[0]?.score ?? null) === null && Date.parse(t.dueAt) > Date.now() &&
              <ActivityForm key={t.answers[0]?.updatedAt ?? 'new'} {...common} embedded label="ثبت پاسخ" build={(form) => ({ action: 'submit', task: t.id, answer: form.get('answer') })}>
                <label className="p-field"><span>پاسخ نوشتاری</span><textarea name="answer" rows={3} required maxLength={1500} defaultValue={t.answers[0]?.answer ?? ''} /></label>
              </ActivityForm>}
          </li>)}</ul> : <p className="p-card p-muted">هنوز تکلیفی برای این کلاس ثبت نشده است.</p>}
      </>}
      {'sessions' in data && (
        <section className="p-card p-form">
          {data.sessions.length > 0 ? <label className="p-field"><span>جلسه</span>
            <select value={session ?? ''} onChange={(e) => setSession(Number(e.target.value) || undefined)}>
              <option value="">یک جلسه انتخاب کنید</option>{data.sessions.map((s) => <option key={s.id} value={s.id}>{fDayTime(s.startsAt)}</option>)}
            </select>
          </label> : <p className="p-muted">جلسهٔ قابل ثبت وجود ندارد.</p>}
          {session && session === data.session && data.rows.map((r) => teacher
            ? <ActivityForm key={`${session}-${r.id}-${r.status}`} {...common} embedded label="ثبت حضور" build={(form) => ({
              action: 'attendance', session, member: r.id, status: form.get('status'),
            })}>
              <label className="p-field"><span>{r.name}</span><select name="status" required defaultValue={r.status ?? ''}>
                <option value="">وضعیت را انتخاب کنید</option>{Object.entries(attendanceLabels).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
              </select></label>
            </ActivityForm>
            : <p key={r.id}>{as === 'reception' && <b>{r.name} • </b>}{r.status ? attendanceLabels[r.status] : 'حضور این جلسه هنوز ثبت نشده است.'}</p>)}
        </section>
      )}
      {(canBack || data.more) && <div className="p-btn-row p-review-pages">
        <button className="btn btn-ghost" disabled={!canBack} onClick={back}>صفحهٔ قبل</button>
        <button className="btn btn-ghost" disabled={!data.more || !last} onClick={() => { if (last) next(last) }}>موارد قدیمی‌تر</button>
      </div>}
    </>
  )
}

function GroupMessages({ data, path, as, latest, reload }: {
  data: MessagePage; path: string; as: ClassRole; latest: boolean; reload: () => void
}) {
  const [editing, setEditing] = useState<number | null>(null)
  const common = { path, as, reload }
  return (
    <>
      {as === 'reception' && <ActivityForm {...common} label={data.locked ? 'باز کردن گروه' : 'بستن ارسال پیام'}
        build={() => ({ action: 'lock-group', locked: !data.locked })} />}
      {data.locked ? <p className="p-card p-muted">ارسال و ویرایش پیام در این گروه بسته است.</p>
        : latest && <ActivityForm {...common} label="ارسال پیام" build={(form) => ({ action: 'message', text: form.get('text') })}>
          <label className="p-field"><span>پیام گروه کلاس</span><textarea name="text" required maxLength={1500} rows={3} /></label>
        </ActivityForm>}
      {data.docs.length ? <ul className="p-review-list">{data.docs.map((message) => (
        <li className="p-card p-request" key={message.id}>
          <header className="p-card-head"><b>{message.author}</b><small className="p-muted">{fDayTime(message.createdAt)}{message.editedAt && ' • ویرایش‌شده'}</small></header>
          {message.deletedAt && <p className="p-muted">پیام از گروه حذف شده است.</p>}
          <p className="p-request-text">{message.text}</p>
          {message.own && !message.deletedAt && !data.locked && (editing === message.id
            ? <ActivityForm {...common} embedded label="ذخیرهٔ پیام" reload={() => { setEditing(null); reload() }}
              build={(form) => ({ action: 'edit-message', id: message.id, text: form.get('text') })}>
              <label className="p-field"><span>ویرایش پیام</span><textarea name="text" required maxLength={1500} rows={3} defaultValue={message.text} /></label>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>انصراف</button>
            </ActivityForm> : <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(message.id)}>ویرایش پیام</button>)}
          {as === 'reception' && <ActivityForm {...common} embedded label={message.deletedAt ? 'بازگرداندن پیام' : 'حذف پیام'}
            confirm={message.deletedAt ? undefined : 'این پیام از گروه حذف شود؟'}
            build={() => ({ action: message.deletedAt ? 'restore-message' : 'remove-message', id: message.id })} />}
        </li>
      ))}</ul> : <p className="p-card p-muted">هنوز پیامی در گروه کلاس ثبت نشده است.</p>}
    </>
  )
}

function ActivityForm({ path, as, label, build, reload, embedded, confirm, children }: {
  path: string; as: ClassRole; label: string; build: (form: FormData) => Record<string, unknown>; reload: () => void; embedded?: boolean; confirm?: string; children?: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const attempt = useRef<{ data: string; key: string } | null>(null)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || (confirm && !window.confirm(confirm))) return
    const form = event.currentTarget
    const input = build(new FormData(form))
    setBusy(true)
    setMessage(undefined)
    const data = JSON.stringify(input)
    if (attempt.current?.data !== data) attempt.current = { data, key: crypto.randomUUID() }
    const result = await spost(path, as, { ...input, key: attempt.current.key })
    setBusy(false)
    if (result.ok) {
      attempt.current = null
      if (!embedded) form.reset()
      setMessage({ ok: true, text: 'ذخیره شد.' })
      reload()
    } else {
      setMessage({ ok: false, text: result.message })
      if (result.status === 409) reload()
    }
  }
  return <form className={`p-form${embedded ? '' : ' p-card'}`} onSubmit={submit}>
    {children}
    {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'ok' : 'err'}>{message.text}</p>}
    <div className="p-btn-row"><button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'در حال ثبت…' : label}</button></div>
  </form>
}
