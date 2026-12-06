// Client for /api/school/* (timetable). `as` names whose session is used: supervisor, owner, support, teacher or member.
import { api } from '../../auth/client'

export type As = 'supervisor' | 'owner' | 'support' | 'teacher' | 'member' | 'reception'
export type SlotT = { weekday: number; start: string; minutes: number }
export type ClassT = {
  id: number; title: string; language: string; languageLabel: string; level: string; teacher: { id: number; name: string }
  capacity: number; count: number; mode: 'online' | 'in-person'; room: string | null; startDate: string; endDate: string
  slots: SlotT[]; status: 'active' | 'paused' | 'archived'; color: string; notes?: string; meetingUrl?: string | null
  next?: string | null; pendingMakeups?: number; weeklyMinutes?: number
}
export type SessionT = {
  id: number; classId: number; title: string; level: string; color: string; teacherName: string; startsAt: string; endsAt: string
  state: 'scheduled' | 'live' | 'held' | 'cancelled'; kind: 'regular' | 'makeup' | 'extra'; makeupFor: number | null; makeup: number | null
  cancelReason: string | null; cancelledBy: string | null; movedFrom: string | null; mode?: string; room?: string | null; students?: number
}
export type Student = { id: number; name: string; username: string; phone: string | null; createdAt?: string; classes?: { id: number; title: string; level: string }[] }
export type Conflict = { start: string; end: string; className: string; who: string }
export type Meta = { teachers: { id: number; name: string }[]; languages: { value: string; label: string }[]; levels: string[]; colors: string[]; rooms: string[]; canManage: boolean }
export type Suggestion = { start: string; end: string; score: number; missing: number }
export type Reports = {
  weeks: { start: string; label: string; held: number; makeup: number; cancelled: number }[]
  signups: { start: string; label: string; count: number }[]
  occupancy: { id: number; title: string; teacher: string; count: number; capacity: number }[]
  totals: { activeClasses: number; members: number; enrolled: number; seats: number; taken: number; held4: number; cancelled4: number; cancelRate4: number }
}
export type TeacherLoad = { id: number; name: string; classes: number; students: number; weeklyMinutes: number; next7: number; held30: number; cancelled30: number; heldMinutes30: number }

export const url = (path: string, as: As, q: Record<string, string | number | undefined> = {}) => {
  const p = new URLSearchParams({ as })
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v))
  return `/api/school${path}?${p}`
}
export const sget = <T,>(path: string, as: As, q?: Record<string, string | number | undefined>) => api<T>(url(path, as, q))
export const spost = <T,>(path: string, as: As, body: unknown) => api<T>(url(path, as), body)
