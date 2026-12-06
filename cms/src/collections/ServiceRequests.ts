import type { CollectionConfig } from 'payload'
import { nobody } from '../access/permissions'

export const ServiceRequests: CollectionConfig = {
  slug: 'service-requests',
  admin: { hidden: true },
  endpoints: false,
  graphQL: false,
  lockDocuments: false,
  access: { read: nobody, create: nobody, update: nobody, delete: nobody },
  fields: [
    { name: 'requestKey', type: 'text', required: true, unique: true },
    { name: 'kind', type: 'select', required: true, options: ['placement', 'consultation', 'ticket'] },
    { name: 'status', type: 'select', required: true, options: ['open', 'answered', 'closed'], defaultValue: 'open', index: true },
    { name: 'member', type: 'relationship', relationTo: 'members', index: true },
    { name: 'contactName', type: 'text' },
    { name: 'phone', type: 'text' },
    { name: 'email', type: 'email' },
    { name: 'language', type: 'text' },
    { name: 'contactTime', type: 'text' },
    { name: 'department', type: 'text' },
    { name: 'subject', type: 'text' },
    { name: 'message', type: 'textarea' },
    { name: 'reply', type: 'textarea' },
    { name: 'revision', type: 'number', required: true, defaultValue: 1 },
  ],
}
