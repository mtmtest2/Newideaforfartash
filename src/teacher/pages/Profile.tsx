import { useState, type FormEvent } from 'react'
import { authApi } from '../../auth/client'
import { fa } from '../../lib/fa'
import { formatDate } from '../../lib/jalali'
import { ThemeSection } from '../../panel/pages/Profile'
import { updateTeacher } from '../../panel/session'
import { Icon, initials } from '../../panel/ui'
import { ChangePassword } from '../../staff/parts'
import { spost } from '../../staff/school/api'
import { useSchool } from '../../staff/school/ui'
import { useTeacherPanel } from '../context'

type Intro = { text: string | null; revision: number }
type ProfileData = { profile: (Intro & { slug: string }) | null }
const introPath = '/teacher-intro'

export default function Profile({ onLogout }: { onLogout: () => void }) {
  const { session } = useTeacherPanel()
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const [busy, setBusy] = useState(false)
  const { data, error, reload, setData } = useSchool<ProfileData>(introPath, 'teacher')

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim()
    setBusy(true)
    const result = await authApi.profile('staff', name, 'teacher')
    setBusy(false)
    if (!result.ok) { setMessage({ ok: false, text: result.message }); return }
    updateTeacher({ name: result.data.user.name })
    setMessage({ ok: true, text: 'نام حساب ذخیره شد.' })
  }

  return (
    <div className="p-page p-profile">
      <section className="p-card p-profile-head">
        <span className="p-avatar p-avatar-lg" aria-hidden="true">{initials(session.name)}</span>
        <div><h2>استاد {session.name}</h2><p className="p-muted">همکاری با فرتاش از {formatDate(new Date(session.joined))}</p></div>
      </section>
      <form className="p-card p-form" onSubmit={saveAccount}>
        <h2 className="p-section-title">اطلاعات حساب</h2>
        <div className="p-form-grid">
          <label className="p-field"><span>نام و نام‌خانوادگی</span><input name="name" defaultValue={session.name} autoComplete="name" required maxLength={80} /></label>
          <label className="p-field"><span>شمارهٔ موبایل</span><input value={fa(session.phone)} readOnly dir="ltr" className="ltr-in" /></label>
        </div>
        {message && <p className={message.ok ? 'ok' : 'err'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'در حال ثبت…' : 'ذخیرهٔ نام حساب'}</button>
      </form>
      {error ? <section className="p-card"><p className="err" role="alert">{error}</p><button className="btn btn-ghost" onClick={reload}>تلاش دوباره</button></section>
        : data?.profile ? <Introduction key={data.profile.slug} profile={data.profile}
          onSaved={(intro) => setData({ profile: { ...data.profile!, ...intro } })} reload={reload} />
          : <section className="p-card"><h2 className="p-section-title">معرفی کوتاه در وب‌سایت</h2>
            <p className="p-muted">{data ? 'برای ویرایش معرفی، پشتیبانی باید حساب شما را به پروفایل عمومی استاد وصل کند.' : 'در حال بررسی اتصال پروفایل…'}</p>
          </section>}
      <ChangePassword aud="staff" role="teacher" />
      <ThemeSection />
      <button type="button" className="btn btn-ghost p-logout" onClick={onLogout}>{Icon.logout(20)} خروج از حساب کاربری</button>
    </div>
  )
}

function Introduction({ profile, onSaved, reload }: { profile: Intro & { slug: string }; onSaved: (intro: Intro) => void; reload: () => void }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const text = new FormData(event.currentTarget).get('intro')
    setBusy(true)
    const result = await spost<Intro>(introPath, 'teacher', { text, revision: profile.revision })
    setBusy(false)
    if (!result.ok) {
      setMessage({ ok: false, text: result.message })
      if (result.status === 409) reload()
      return
    }
    onSaved(result.data)
    setMessage({ ok: true, text: result.data.text ? 'معرفی در صفحهٔ عمومی استاد ذخیره شد.' : 'معرفی کوتاه از صفحهٔ عمومی برداشته شد.' })
  }
  return (
    <form className="p-card p-form" onSubmit={submit}>
      <h2 className="p-section-title">معرفی کوتاه در وب‌سایت</h2>
      <label className="p-field"><span>متن معرفی</span>
        <textarea name="intro" key={profile.revision} defaultValue={profile.text ?? ''} maxLength={1000} rows={5} />
        <small className="p-muted">این متن در صفحهٔ عمومی استاد نمایش داده می‌شود. برای برداشتن معرفی کوتاه، کادر را خالی و ذخیره کنید.</small>
      </label>
      {message && <p className={message.ok ? 'ok' : 'err'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      <div className="p-btn-row"><button className="btn btn-primary" disabled={busy}>{busy ? 'در حال ثبت…' : 'ذخیرهٔ معرفی عمومی'}</button>
        <a className="btn btn-ghost" href={`/teachers/${encodeURIComponent(profile.slug)}`}>صفحهٔ عمومی</a></div>
    </form>
  )
}
