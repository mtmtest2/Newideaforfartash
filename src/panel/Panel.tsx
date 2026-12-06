import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { PanelContext, type PanelCtx } from './context'
import { useSession } from './session'
import { ensureMember, logoutMember } from '../auth/client'
import Shell, { Skeleton, type NavItem } from './Shell'
import { Icon } from './ui'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Courses = lazy(() => import('./pages/Courses'))
const Schedule = lazy(() => import('./pages/Schedule'))
const Activity = lazy(() => import('../staff/school/activity'))
const Recordings = lazy(() => import('./pages/Recordings'))
const Certificates = lazy(() => import('./pages/Certificates'))
const Payments = lazy(() => import('./pages/Payments'))
const Support = lazy(() => import('./pages/Support'))
const Testimonial = lazy(() => import('./pages/Testimonial'))
const Profile = lazy(() => import('./pages/Profile'))

const TABS = ['/panel', '/panel/courses', '/panel/schedule', '/panel/assignments']

export default function Panel() {
  const session = useSession()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [ready, setReady] = useState<Date | null>(null)

  useEffect(() => {
    let live = true
    void ensureMember().then((u) => {
      if (!live) return
      if (!u) { navigate(`/login?next=${encodeURIComponent(pathname)}`, { replace: true }); return }
      setReady(new Date())
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { if (ready && !session) navigate('/login', { replace: true }) }, [session, ready, navigate])
  const ctx: PanelCtx | null = session && ready ? { session } : null

  const nav: NavItem[] = [
    { to: '/panel', label: 'داشبورد', icon: Icon.dashboard, end: true },
    { to: '/panel/courses', label: 'دوره‌های من', short: 'دوره‌ها', icon: Icon.courses },
    { to: '/panel/schedule', label: 'برنامهٔ کلاس‌ها', short: 'برنامه', icon: Icon.calendar },
    { to: '/panel/assignments', label: 'تکالیف و آزمون‌ها', short: 'تکالیف', icon: Icon.tasks },
    { to: '/panel/attendance', label: 'حضور و غیاب', icon: Icon.checklist },
    { to: '/panel/messages', label: 'گروه‌های کلاس', short: 'گروه‌ها', icon: Icon.chat },
    { to: '/panel/recordings', label: 'جلسات ضبط‌شده', icon: Icon.video },
    { to: '/panel/certificates', label: 'گواهی‌ها', icon: Icon.award },
    { to: '/panel/payments', label: 'پرداخت‌ها', icon: Icon.wallet },
    { to: '/panel/support', label: 'پشتیبانی', icon: Icon.support },
    { to: '/panel/testimonials', label: 'نظر من دربارهٔ فرتاش', icon: Icon.chat },
    { to: '/panel/profile', label: 'پروفایل و تنظیمات', icon: Icon.user },
  ]

  const logout = () => { void logoutMember().then(() => navigate('/', { replace: true })) }

  return (
    <Shell nav={nav} tabs={TABS} user={session ? { name: session.name, role: 'زبان‌آموز' } : null}
      profileHref="/panel/profile" appName="پنل فرتاش" notices={null} noticeKey="fartash-seen-student" now={ready} onLogout={logout}>
      {ctx ? (
        <PanelContext.Provider value={ctx}>
          <Suspense fallback={<Skeleton />}>
            <Routes>
              <Route index element={<Dashboard />} />
              <Route path="courses" element={<Courses />} />
              <Route path="schedule" element={<Schedule />} />
              <Route path="assignments" element={<Activity as="member" section="tasks" />} />
              <Route path="attendance" element={<Activity as="member" section="attendance" />} />
              <Route path="messages" element={<Activity as="member" section="messages" />} />
              <Route path="recordings" element={<Recordings />} />
              <Route path="certificates" element={<Certificates />} />
              <Route path="payments" element={<Payments />} />
              <Route path="support" element={<Support />} />
              <Route path="testimonials" element={<Testimonial />} />
              <Route path="profile" element={<Profile onLogout={logout} />} />
              <Route path="*" element={<Navigate to="/panel" replace />} />
            </Routes>
          </Suspense>
        </PanelContext.Provider>
      ) : <Skeleton />}
    </Shell>
  )
}
