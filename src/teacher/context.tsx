import { createContext, useContext } from 'react'
import type { TeacherSession } from '../panel/session'

export type TeacherCtx = { session: TeacherSession }
export const TeacherContext = createContext<TeacherCtx | null>(null)
export const useTeacherPanel = () => {
  const c = useContext(TeacherContext)
  if (!c) throw new Error('useTeacherPanel outside the teacher panel')
  return c
}
