import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { ensureStaff, logoutStaff } from '../auth/client'
import { useReception } from '../panel/session'
import Shell, { Skeleton, type NavItem } from '../panel/Shell'
import { Icon } from '../panel/ui'
import { EnrolledClasses } from '../staff/school/overview'

const Activity = lazy(() => import('../staff/school/activity'))
const Account = lazy(() => import('../staff/Account'))
const nav: NavItem[] = [
  { to: '/reception', label: 'پیشخوان', icon: Icon.dashboard, end: true },
  { to: '/reception/classes', label: 'همهٔ کلاس‌ها', short: 'کلاس‌ها', icon: Icon.users },
  { to: '/reception/groups', label: 'گروه‌های کلاس', short: 'گروه‌ها', icon: Icon.chat },
  { to: '/reception/attendance', label: 'حضور و غیاب', icon: Icon.checklist },
  { to: '/reception/account', label: 'حساب من', short: 'حساب', icon: Icon.user },
]

export default function ReceptionPanel() {
  const session = useReception()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    let live = true
    void ensureStaff('reception').then((user) => {
      if (!live) return
      if (user) setNow(new Date())
      else navigate(`/staff/login/reception?next=${encodeURIComponent(pathname)}`, { replace: true })
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { if (now && !session) navigate('/staff/login/reception', { replace: true }) }, [session, now, navigate])
  const logout = () => { void logoutStaff('reception').then(() => navigate('/staff/login/reception', { replace: true })) }

  return (
    <Shell nav={nav} tabs={nav.filter((item) => !item.to.endsWith('/attendance')).map((item) => item.to)}
      user={session ? { name: session.name, role: 'پذیرش فرتاش' } : null} profileHref="/reception/account"
      appName="پنل پذیرش فرتاش" notices={null} noticeKey="fartash-seen-reception" now={now} onLogout={logout}>
      {session && now ? <Suspense fallback={<Skeleton />}>
        <Routes>
          <Route index element={<div className="p-page"><section className="p-card">
            <h2 className="p-section-title">سلام، {session.name}</h2><div className="p-btn-row">
              <Link className="btn btn-primary" to="/reception/classes">همهٔ کلاس‌ها</Link>
              <Link className="btn btn-ghost" to="/reception/groups">گروه‌های کلاس</Link>
            </div>
          </section></div>} />
          <Route path="classes" element={<EnrolledClasses as="reception" />} />
          <Route path="groups" element={<Activity as="reception" section="messages" />} />
          <Route path="attendance" element={<Activity as="reception" section="attendance" />} />
          <Route path="account" element={<Account />} />
          <Route path="*" element={<Navigate to="/reception" replace />} />
        </Routes>
      </Suspense> : <Skeleton />}
    </Shell>
  )
}
