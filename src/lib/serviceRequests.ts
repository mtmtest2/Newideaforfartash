import { useRef, useState } from 'react'
import { api } from '../auth/client'

export const REQUEST_KIND = { placement: 'تعیین سطح', consultation: 'مشاوره', ticket: 'تیکت پشتیبانی' } as const
export const REQUEST_STATUS = {
  open: { label: 'در حال بررسی', tone: 'warn' },
  answered: { label: 'پاسخ داده شد', tone: 'ok' },
  closed: { label: 'بسته‌شده', tone: 'muted' },
} as const

export type Ticket = {
  id: number
  status: keyof typeof REQUEST_STATUS
  department: string | null
  subject: string | null
  message: string | null
  reply: string | null
  createdAt: string
  updatedAt: string
}
export type RequestItem = Ticket & {
  kind: keyof typeof REQUEST_KIND
  revision: number
  contactName: string | null
  phone: string | null
  email: string | null
  language: string | null
  contactTime: string | null
}
export type RequestPage<T> = { docs: T[]; totalPages: number }

export function useRequestSubmit(path: '/api/auth/requests' | '/api/auth/tickets') {
  const active = useRef(false)
  const attempt = useRef<{ data: string; key: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function send(input: Record<string, unknown>) {
    if (active.current) return false
    active.current = true
    setBusy(true)
    setErr('')
    const data = JSON.stringify(input)
    if (attempt.current?.data !== data) attempt.current = { data, key: crypto.randomUUID() }
    const result = await api<{ ok: boolean }>(path, { ...input, requestId: attempt.current.key })
    active.current = false
    setBusy(false)
    if (!result.ok || !result.data.ok) {
      setErr(result.ok ? 'ثبت درخواست تأیید نشد. دوباره امتحان کنید.' : result.message)
      return false
    }
    attempt.current = null
    return true
  }
  return { busy, err, setErr, send }
}
