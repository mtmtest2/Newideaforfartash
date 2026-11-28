// Classes and their sessions (the school timetable). Managed by the supervisor and the owner from the website
// dashboards through /api/school/* — no REST/GraphQL endpoints and not shown in the Content Hub.
import type { CollectionConfig } from 'payload'
import { nobody } from '../access/permissions'

export const LANGS = [
  { value: 'en', label: 'انگلیسی' }, { value: 'de', label: 'آلمانی' }, { value: 'fr', label: 'فرانسوی' },
  { value: 'ar', label: 'عربی' }, { value: 'tr', label: 'ترکی استانبولی' },
]
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
export const COLORS = ['lime', 'navy', 'sky', 'rose', 'amber']
const hidden = { endpoints: false as const, graphQL: false as const, admin: { hidden: true }, access: { read: nobody, create: nobody, update: nobody, delete: nobody } }

export const Classes: CollectionConfig = {
  slug: 'classes',
  labels: { singular: 'کلاس', plural: 'کلاس‌ها' },
  ...hidden,
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'language', type: 'select', required: true, options: LANGS },
    { name: 'level', type: 'select', required: true, options: LEVELS },
    { name: 'teacher', type: 'relationship', relationTo: 'staff', required: true, index: true },
    { name: 'students', type: 'relationship', relationTo: 'members', hasMany: true },
    { name: 'capacity', type: 'number', required: true, min: 1, max: 60, defaultValue: 8 },
    { name: 'mode', type: 'select', required: true, defaultValue: 'online', options: ['online', 'in-person'] },
    { name: 'room', type: 'text' },
    { name: 'meetingUrl', type: 'text' },
    { name: 'startDate', type: 'text', required: true }, // YYYY-MM-DD, Tehran calendar day
    { name: 'endDate', type: 'text', required: true },
    {
      name: 'slots', type: 'array', fields: [
        { name: 'weekday', type: 'number', required: true, min: 0, max: 6 }, // 0 = Saturday
        { name: 'start', type: 'text', required: true }, // HH:mm Tehran
        { name: 'minutes', type: 'number', required: true, min: 15, max: 240 },
      ],
    },
    { name: 'status', type: 'select', required: true, defaultValue: 'active', index: true, options: ['active', 'paused', 'archived'] },
    { name: 'color', type: 'select', defaultValue: 'lime', options: COLORS },
    { name: 'notes', type: 'textarea' },
  ],
  timestamps: true,
}

export const ClassSessions: CollectionConfig = {
  slug: 'class-sessions',
  labels: { singular: 'جلسه', plural: 'جلسه‌ها' },
  ...hidden,
  fields: [
    { name: 'class', type: 'relationship', relationTo: 'classes', required: true, index: true },
    { name: 'startsAt', type: 'date', required: true, index: true },
    { name: 'endsAt', type: 'date', required: true, index: true },
    { name: 'status', type: 'select', required: true, defaultValue: 'scheduled', index: true, options: ['scheduled', 'cancelled'] },
    { name: 'kind', type: 'select', required: true, defaultValue: 'regular', options: ['regular', 'makeup', 'extra'] },
    { name: 'makeupFor', type: 'relationship', relationTo: 'class-sessions', index: true },
    { name: 'makeup', type: 'relationship', relationTo: 'class-sessions' },
    { name: 'cancelReason', type: 'text' },
    { name: 'cancelledBy', type: 'text' },
    { name: 'cancelledAt', type: 'date' },
    { name: 'movedFrom', type: 'date' },
    { name: 'topic', type: 'text' },
  ],
  timestamps: true,
}
