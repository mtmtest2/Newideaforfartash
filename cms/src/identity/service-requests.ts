import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import { commitTransaction, initTransaction, killTransaction, type Endpoint, type PayloadRequest, type Where } from 'payload'
import { can } from '../access/permissions'
import { writeAudit } from '../hooks/audit'
import type { ServiceRequest } from '../payload-types'
import { body, cleanName, fail, hmac, internal, json, normalizePhone } from './util'

const contactTimes = ['صبح', 'ظهر', 'عصر']
const departments = ['آموزش', 'مالی', 'فنی']
const kinds = ['placement', 'consultation', 'ticket'] as const
const statuses = ['open', 'answered', 'closed'] as const
const memberFor = (req: PayloadRequest) => req.user?.collection === 'members' && req.user.active !== false ? req.user : null
const signIn = () => fail(401, 'unauthenticated', 'وارد حساب زبان‌آموز شوید.')
const forbidden = () => fail(403, 'forbidden', 'به صندوق درخواست‌ها دسترسی ندارید.')
const invalid = (message = 'درخواست نامعتبر است.') => fail(400, 'bad_request', message)
const dbFor = (req: PayloadRequest) => req.payload.db as unknown as PostgresAdapter
const field = (value: unknown) => typeof value === 'string' ? value.trim() : ''

function requestKey(value: unknown, scope: string) {
  return typeof value === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value)
    ? hmac('service-request', scope + ':' + value.toLowerCase()) : null
}

function ticket(doc: ServiceRequest) {
  return { id: doc.id, status: doc.status, department: doc.department, subject: doc.subject, message: doc.message,
    reply: doc.reply, createdAt: doc.createdAt, updatedAt: doc.updatedAt }
}

const lead: Endpoint = { path: '/identity/requests', method: 'post', handler: internal(async (req) => {
  const input = await body(req)
  const { kind } = input
  if (kind !== 'placement' && kind !== 'consultation') return invalid()
  const key = requestKey(input.requestId, kind)
  if (!key) return invalid()
  const name = cleanName(input.name)
  const phone = normalizePhone(input.phone)
  const email = kind === 'consultation' ? field(input.email) : ''
  const language = kind === 'placement' ? field(input.lang) : ''
  const time = kind === 'placement' ? field(input.time) : ''
  if (name.length < 2) return invalid('نام و نام‌خانوادگی را وارد کنید.')
  if (!phone) return invalid('شمارهٔ موبایل معتبر وارد کنید.')
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return invalid('ایمیل معتبر وارد کنید.')
  if (kind === 'placement' && (!language || language.length > 80 || !contactTimes.includes(time))) return invalid('زبان و زمان تماس را انتخاب کنید.')
  await dbFor(req).drizzle.execute(sql`
    INSERT INTO "cms"."service_requests" ("request_key", "kind", "contact_name", "phone", "email", "language", "contact_time")
    VALUES (${key}, ${kind}, ${name}, ${phone}, ${email || null}, ${language || null}, ${time || null})
    ON CONFLICT ("request_key") DO NOTHING`)
  return json({ ok: true }, 201)
}) }

const createTicket: Endpoint = { path: '/identity/tickets', method: 'post', handler: internal(async (req) => {
  const member = memberFor(req)
  if (!member) return signIn()
  const input = await body(req)
  const key = requestKey(input.requestId, 'member:' + member.id)
  if (!key) return invalid()
  const department = field(input.department), subject = field(input.subject), message = field(input.message)
  if (!departments.includes(department)) return invalid('واحد پشتیبانی را انتخاب کنید.')
  if (subject.length < 1 || subject.length > 120) return invalid('موضوع باید بین ۱ تا ۱۲۰ نویسه باشد.')
  if (message.length < 10 || message.length > 1500) return invalid('توضیح باید بین ۱۰ تا ۱۵۰۰ نویسه باشد.')
  await dbFor(req).drizzle.execute(sql`
    INSERT INTO "cms"."service_requests" ("request_key", "kind", "member_id", "department", "subject", "message")
    VALUES (${key}, 'ticket', ${member.id}, ${department}, ${subject}, ${message})
    ON CONFLICT ("request_key") DO NOTHING`)
  return json({ ok: true }, 201)
}) }

const myTickets: Endpoint = { path: '/identity/tickets', method: 'get', handler: internal(async (req) => {
  const member = memberFor(req)
  if (!member) return signIn()
  const page = Number(new URL(req.url ?? 'http://x').searchParams.get('page') ?? 1)
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return invalid()
  const result = await req.payload.find({
    collection: 'service-requests', where: { member: { equals: member.id }, kind: { equals: 'ticket' } },
    page, limit: 20, sort: ['-createdAt', '-id'], depth: 0, overrideAccess: true, req,
  })
  return json({ docs: result.docs.map(ticket), totalPages: result.totalPages })
}) }

const list: Endpoint = { path: '/identity/admin/requests', method: 'get', handler: internal(async (req) => {
  if (!can(req, 'accounts.members')) return forbidden()
  const params = new URL(req.url ?? 'http://x').searchParams
  const kind = kinds.find((k) => k === params.get('kind'))
  const status = statuses.find((s) => s === params.get('status')) ?? 'open'
  const page = Number(params.get('page') ?? 1)
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return invalid()
  const where: Where = { status: { equals: status } }
  if (kind) where.kind = { equals: kind }
  const result = await req.payload.find({
    collection: 'service-requests', where, page, limit: 20, sort: status === 'open' ? ['createdAt', 'id'] : ['-updatedAt', '-id'],
    depth: 1, overrideAccess: true, req,
  })
  return json({ docs: result.docs.map((doc) => ({
    ...ticket(doc), kind: doc.kind, revision: doc.revision,
    contactName: doc.contactName ?? (typeof doc.member === 'object' ? doc.member?.name : null),
    phone: doc.phone ?? null, email: doc.email ?? null, language: doc.language ?? null, contactTime: doc.contactTime ?? null,
  })), totalPages: result.totalPages })
}) }

const update: Endpoint = { path: '/identity/admin/requests/:id', method: 'post', handler: internal(async (req) => {
  if (!can(req, 'accounts.members')) return forbidden()
  const id = Number(req.routeParams?.id)
  const { action, revision, reply: rawReply } = await body(req)
  const reply = field(rawReply)
  if (!Number.isSafeInteger(id) || id < 1 || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) return invalid()
  if ((action !== 'answer' && action !== 'close') || (action === 'answer' && (reply.length < 2 || reply.length > 1500))) return invalid('پاسخ باید بین ۲ تا ۱۵۰۰ نویسه باشد.')
  const status = action === 'answer' ? 'answered' : 'closed'
  const started = await initTransaction(req)
  try {
    const tx = dbFor(req).sessions[await req.transactionID ?? '']?.db
    if (!tx) throw new Error('Service request updates require a database transaction')
    const result = await tx.execute<{ id: number }>(sql`
      UPDATE "cms"."service_requests"
      SET "status" = ${status}, "revision" = "revision" + 1, "updated_at" = now(),
          "reply" = CASE WHEN ${action} = 'answer' THEN ${reply} ELSE "reply" END
      WHERE "id" = ${id} AND "revision" = ${revision}
        AND (${action} = 'close' AND "status" IN ('open', 'answered')
          OR ${action} = 'answer' AND "kind" = 'ticket' AND "status" = 'open')
      RETURNING "id"`)
    if (result.rows.length) await writeAudit(req, {
      action: 'update', entity: 'service-requests', entityId: id, after: { status }, changed: ['status'],
    })
    if (started) await commitTransaction(req)
    if (!result.rows.length) return fail(409, 'request_changed', 'وضعیت درخواست تغییر کرده است. فهرست را دوباره بررسی کنید.')
    return json({ ok: true })
  } catch (error) {
    if (started) await killTransaction(req)
    throw error
  }
}) }

export const serviceRequestEndpoints = [lead, createTicket, myTickets, list, update]
