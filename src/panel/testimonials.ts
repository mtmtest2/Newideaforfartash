import type { TestimonialDTO } from '../content/types'

export const TESTIMONIAL_STATUS = {
  pending: { label: 'در انتظار بررسی', tone: 'warn' },
  published: { label: 'منتشر شده', tone: 'ok' },
  rejected: { label: 'رد شده', tone: 'muted' },
} as const

export type TestimonialStatus = keyof typeof TESTIMONIAL_STATUS
export type PrivateTestimonial = TestimonialDTO & {
  status: TestimonialStatus
  revision: number
  updatedAt: string
  reviewedAt: string | null
  rejectionReason: string | null
}
