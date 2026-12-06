import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useTeacher } from '../panel/session'
import { ensureStaff, logoutStaff } from '../auth/client'
import Shell, { Skeleton, type NavItem } from '../panel/Shell'
import { Icon } from '../panel/ui'
import { TeacherContext, type TeacherCtx } from './context'

const Home = lazy(() => import('./pages/Home'))
const Classes = lazy(() => import('./pages/Classes'))
const Schedule = lazy(() => import('./pages/Schedule'))
const Activity = lazy(() => import('../staff/school/activity'))
const Profile = lazy(() => import('./pages/Profile'))

const TABS = ['/teacher', '/teacher/classes', '/teacher/assignments', '/teacher/messages']

export default function TeacherPanel() {
  const session = useTeacher()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    let live = true, id = 0
    void ensureStaff('teacher').then((u) => {
      if (!live) return
      if (!u) { navigate(`/staff/login/teacher?next=${encodeURIComponent(pathname)}`, { replace: true }); return }
      setNow(new Date())
      id = window.setInterval(() => setNow(new Date()), 60000)
    })
    return () => { live = false; window.clearInterval(id) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { if (now && !session) navigate('/staff/login/teacher', { replace: true }) }, [session, now, navigate])

  const ctx: TeacherCtx | null = session && now ? { session } : null

  const nav: NavItem[] = [
    { to: '/teacher', label: 'پیشخوان', icon: Icon.dashboard, end: true },
    { to: '/teacher/classes', label: 'کلاس‌های من', short: 'کلاس‌ها', icon: Icon.users },
    { to: '/teacher/schedule', label: 'برنامهٔ تدریس', icon: Icon.calendar },
    { to: '/teacher/assignments', label: 'تکالیف و نمره‌دهی', short: 'نمره‌دهی', icon: Icon.tasks },
    { to: '/teacher/attendance', label: 'حضور و غیاب', icon: Icon.checklist },
    { to: '/teacher/messages', label: 'گروه‌های کلاس', short: 'گروه‌ها', icon: Icon.chat },
    { to: '/teacher/profile', label: 'پروفایل و تنظیمات', icon: Icon.user },
  ]

  const logout = () => { void logoutStaff('teacher').then(() => navigate('/staff/login/teacher', { replace: true })) }

  return (
    <Shell nav={nav} tabs={TABS} user={session ? { name: `استاد ${session.name}`, role: 'استاد' } : null}
      profileHref="/teacher/profile" appName="پنل استاد فرتاش" notices={null} noticeKey="fartash-seen-teacher" now={now} onLogout={logout}>
      {ctx ? (
        <TeacherContext.Provider value={ctx}>
          <Suspense fallback={<Skeleton />}>
            <Routes>
              <Route index element={<Home />} />
              <Route path="classes" element={<Classes />} />
              <Route path="schedule" element={<Schedule />} />
              <Route path="assignments" element={<Activity as="teacher" section="tasks" />} />
              <Route path="attendance" element={<Activity as="teacher" section="attendance" />} />
              <Route path="messages" element={<Activity as="teacher" section="messages" />} />
              <Route path="profile" element={<Profile onLogout={logout} />} />
              <Route path="*" element={<Navigate to="/teacher" replace />} />
            </Routes>
          </Suspense>
        </TeacherContext.Provider>
      ) : <Skeleton />}
    </Shell>
  )
}

