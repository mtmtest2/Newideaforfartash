import type { CollectionConfig } from 'payload'
import { nobody } from '../access/permissions'

export const Testimonials: CollectionConfig = {
  slug: 'testimonials',
  labels: { singular: 'نظر زبان‌آموز', plural: 'نظرهای زبان‌آموزان' },
  admin: { hidden: true },
  endpoints: false,
  graphQL: false,
  lockDocuments: false,
  access: { read: nobody, create: nobody, update: nobody, delete: nobody },
  fields: [
    { name: 'member', type: 'relationship', relationTo: 'members', required: true, unique: true },
    { name: 'displayName', type: 'text', required: true, maxLength: 80 },
    { name: 'text', type: 'textarea', required: true, minLength: 20, maxLength: 600 },
    { name: 'rating', type: 'number', required: true, min: 1, max: 5 },
    { name: 'status', type: 'select', options: ['pending', 'published', 'rejected'], required: true, defaultValue: 'pending', index: true },
    { name: 'revision', type: 'number', required: true, defaultValue: 1 },
    { name: 'reviewedBy', type: 'relationship', relationTo: 'staff' },
    { name: 'reviewedAt', type: 'date' },
    { name: 'rejectionReason', type: 'textarea', maxLength: 300 },
  ],
}
