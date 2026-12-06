import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { Endpoint, PayloadRequest } from 'payload'
import { body, fail, internal, json } from '../identity/util'
import { revalidateSite } from '../lib/revalidate'

const dbFor = (req: PayloadRequest) => (req.payload.db as unknown as PostgresAdapter).drizzle
const teacherFor = (req: PayloadRequest) => req.user?.collection === 'staff' && req.user.role === 'teacher' && req.user.active !== false ? req.user : null
const forbid = () => fail(403, 'forbidden', 'به ویرایش معرفی استاد دسترسی ندارید.')
const activeProfile = sql`t._status = 'published' AND t.profile_state = 'active'`

type Intro = { text: string | null; revision: number }

export async function publicIntroduction(req: PayloadRequest, teacherId: number, staffId: number | null | undefined) {
  if (!staffId) return null
  const result = await dbFor(req).execute<{ text: string }>(sql`
    SELECT introduction AS text FROM "cms"."teacher_introductions"
    WHERE teacher_id = ${teacherId} AND staff_id = ${staffId}`)
  return result.rows[0]?.text || null
}

const read: Endpoint = { path: '/school/teacher-intro', method: 'get', handler: internal(async (req) => {
  const teacher = teacherFor(req)
  if (!teacher) return forbid()
  const result = await dbFor(req).execute<Intro & { slug: string }>(sql`
    SELECT t.slug, i.introduction AS text, COALESCE(i.revision, 0) AS revision
    FROM "cms"."teachers" t LEFT JOIN "cms"."teacher_introductions" i ON i.teacher_id = t.id AND i.staff_id = t.staff_account_id
    WHERE t.staff_account_id = ${teacher.id} AND ${activeProfile}`)
  return json({ profile: result.rows[0] ?? null })
}) }

const save: Endpoint = { path: '/school/teacher-intro', method: 'post', handler: internal(async (req) => {
  const teacher = teacherFor(req)
  if (!teacher) return forbid()
  const input = await body(req)
  const text = typeof input.text === 'string' ? input.text.trim() : null
  const revision = input.revision
  if (text === null || text.length > 1000 || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) {
    return fail(400, 'bad_request', 'متن معرفی باید حداکثر ۱۰۰۰ نویسه باشد.')
  }
  const db = dbFor(req)
  const result = revision === 0 ? await db.execute<Intro>(sql`
    INSERT INTO "cms"."teacher_introductions" (teacher_id, staff_id, introduction)
    SELECT t.id, ${teacher.id}, ${text} FROM "cms"."teachers" t WHERE t.staff_account_id = ${teacher.id} AND ${activeProfile}
    ON CONFLICT (teacher_id, staff_id) DO NOTHING RETURNING introduction AS text, revision`)
    : await db.execute<Intro>(sql`
    UPDATE "cms"."teacher_introductions" i
    SET introduction = ${text}, revision = i.revision + 1
    FROM "cms"."teachers" t WHERE t.id = i.teacher_id AND i.staff_id = t.staff_account_id
      AND t.staff_account_id = ${teacher.id} AND ${activeProfile} AND i.revision = ${revision}
    RETURNING i.introduction AS text, i.revision`)
  if (!result.rows.length) return fail(409, 'profile_changed', 'اتصال یا متن پروفایل تغییر کرده است. آخرین وضعیت را بررسی کنید.')
  await revalidateSite(['teachers'])
  return json(result.rows[0])
}) }

export const teacherIntroEndpoints = [read, save]
