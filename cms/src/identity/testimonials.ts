import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import { commitTransaction, initTransaction, killTransaction, type Endpoint, type PayloadRequest } from 'payload'
import { can } from '../access/permissions'
import { writeAudit } from '../hooks/audit'
import { revalidateSite } from '../lib/revalidate'
import type { Testimonial } from '../payload-types'
import { body, fail, internal, json } from './util'

const statuses = ['pending', 'published', 'rejected'] as const
const memberFor = (req: PayloadRequest) => req.user?.collection === 'members' && req.user.active !== false ? req.user : null
const forbidden = () => fail(403, 'forbidden', 'دسترسی بررسی نظرها را ندارید.')
const conflict = () => fail(409, 'testimonial_changed', 'وضعیت نظر تغییر کرده است. آخرین وضعیت را دوباره بررسی کنید.')

function view(doc: Testimonial) {
  return {
    id: doc.id,
    displayName: doc.displayName,
    text: doc.text,
    rating: doc.rating,
    status: doc.status,
    revision: doc.revision,
    updatedAt: doc.updatedAt,
    reviewedAt: doc.reviewedAt ?? null,
    rejectionReason: doc.rejectionReason ?? null,
  }
}

const mine: Endpoint = { path: '/identity/testimonials', method: 'get', handler: internal(async (req) => {
  const member = memberFor(req)
  if (!member) return fail(401, 'unauthenticated', 'وارد حساب زبان‌آموز شوید.')
  const { docs: [doc] } = await req.payload.find({
    collection: 'testimonials', where: { member: { equals: member.id } }, depth: 0, limit: 1, overrideAccess: true, req,
  })
  return json({ displayName: member.name, testimonial: doc ? view(doc) : null })
}) }

const submit: Endpoint = { path: '/identity/testimonials', method: 'post', handler: internal(async (req) => {
  const member = memberFor(req)
  if (!member) return fail(401, 'unauthenticated', 'وارد حساب زبان‌آموز شوید.')
  const input = await body(req)
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  const rating = input.rating
  const revision = input.revision
  if (text.length < 20 || text.length > 600) return fail(400, 'invalid_text', 'نظر باید بین ۲۰ و ۶۰۰ نویسه باشد.')
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) return fail(400, 'invalid_rating', 'یک امتیاز از ۱ تا ۵ انتخاب کنید.')
  if (input.consent !== true || input.displayName !== member.name) return fail(400, 'consent_required', 'نام نمایشی و رضایت انتشار را تأیید کنید.')
  if (revision !== null && (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1)) return fail(400, 'bad_request', 'درخواست نامعتبر است.')

  // One row per member. An outdated submission cannot replace a newer review, even across separate tabs.
  const db = req.payload.db as unknown as PostgresAdapter
  const result = revision === null
    ? await db.drizzle.execute<{ id: number }>(sql`
        INSERT INTO "cms"."testimonials" ("member_id", "display_name", "text", "rating")
        VALUES (${member.id}, ${member.name}, ${text}, ${rating})
        ON CONFLICT ("member_id") DO NOTHING RETURNING "id"`)
    : await db.drizzle.execute<{ id: number }>(sql`
        UPDATE "cms"."testimonials"
        SET "display_name" = ${member.name}, "text" = ${text}, "rating" = ${rating},
            "status" = 'pending', "revision" = "revision" + 1, "updated_at" = now(),
            "reviewed_by_id" = NULL, "reviewed_at" = NULL, "rejection_reason" = NULL
        WHERE "member_id" = ${member.id} AND "status" = 'rejected' AND "revision" = ${revision}
        RETURNING "id"`)
  const id = result.rows[0]?.id
  if (!id) return conflict()
  const doc = await req.payload.findByID({ collection: 'testimonials', id, depth: 0, overrideAccess: true, req })
  return json({ testimonial: view(doc) }, revision === null ? 201 : 200)
}) }

const list: Endpoint = { path: '/identity/admin/testimonials', method: 'get', handler: internal(async (req) => {
  if (!can(req, 'content.publish')) return forbidden()
  const params = new URL(req.url ?? 'http://x').searchParams
  const status = statuses.find((value) => value === params.get('status')) ?? 'pending'
  const page = Number(params.get('page') ?? 1)
  if (!Number.isSafeInteger(page) || page < 1) return fail(400, 'bad_request', 'شمارهٔ صفحه نامعتبر است.')
  const result = await req.payload.find({
    collection: 'testimonials', where: { status: { equals: status } },
    page, limit: 20, sort: status === 'pending' ? ['updatedAt', 'id'] : ['-reviewedAt', '-id'], depth: 0, overrideAccess: true, req,
  })
  return json({ docs: result.docs.map(view), page, totalPages: result.totalPages })
}) }

const decide: Endpoint = { path: '/identity/admin/testimonials/:id', method: 'post', handler: internal(async (req) => {
  const reviewer = req.user
  if (reviewer?.collection !== 'staff' || !can(req, 'content.publish')) return forbidden()
  const id = Number(req.routeParams?.id)
  const input = await body(req)
  const { revision, decision } = input
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (!Number.isSafeInteger(id) || id < 1 || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1 || (decision !== 'published' && decision !== 'rejected')) {
    return fail(400, 'bad_request', 'درخواست نامعتبر است.')
  }
  if (reason.length > 300) return fail(400, 'invalid_reason', 'دلیل رد حداکثر ۳۰۰ نویسه است.')

  // A reviewer can decide on only the exact revision they opened. Save the decision and its audit row together.
  const transactionStarted = await initTransaction(req)
  try {
    const db = req.payload.db as unknown as PostgresAdapter
    const tx = db.sessions[await req.transactionID ?? '']?.db
    if (!tx) throw new Error('Testimonial moderation requires a database transaction')
    const result = await tx.execute<{ id: number }>(sql`
      UPDATE "cms"."testimonials"
      SET "status" = ${decision}, "reviewed_by_id" = ${reviewer.id}, "reviewed_at" = now(), "updated_at" = now(),
          "rejection_reason" = ${decision === 'rejected' && reason ? reason : null}
      WHERE "id" = ${id} AND "status" = 'pending' AND "revision" = ${revision}
      RETURNING "id"`)
    if (!result.rows.length) {
      if (transactionStarted) await commitTransaction(req)
      return conflict()
    }
    await writeAudit(req, {
      action: decision === 'published' ? 'publish' : 'reject', entity: 'testimonials', entityId: id,
      before: { status: 'pending', revision }, after: { status: decision, revision }, changed: ['status'],
    })
    if (transactionStarted) await commitTransaction(req)
  } catch (error) {
    if (transactionStarted) await killTransaction(req)
    throw error
  }
  if (decision === 'published') await revalidateSite(['home'])
  return json({ ok: true })
}) }

export const testimonialEndpoints = [mine, submit, list, decide]
