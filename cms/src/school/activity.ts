import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { Endpoint, PayloadRequest } from 'payload'
import { classDTO } from './endpoints'
import { body, fail, internal, json } from '../identity/util'

const dbFor = (req: PayloadRequest) => (req.payload.db as unknown as PostgresAdapter).drizzle
const invalid = (message = 'اطلاعات واردشده معتبر نیست.') => fail(400, 'bad_request', message)
const forbidden = () => fail(403, 'forbidden', 'به فعالیت‌های این کلاس دسترسی ندارید.')
const changed = (message = 'امکان ثبت وجود ندارد. وضعیت کلاس را دوباره بررسی کنید.') => fail(409, 'activity_changed', message)
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
const isId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 2147483647
const hasKey = (value: unknown): value is string => typeof value === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value)

function classAccess(req: PayloadRequest) {
  const user = req.user
  const classId = Number(req.routeParams?.id)
  const teacher = user?.collection === 'staff' && user.role === 'teacher'
  const reception = user?.collection === 'staff' && user.role === 'reception'
  if (!user || user.active === false || !isId(classId) || (!teacher && !reception && user.collection !== 'members')) return null
  const roster = sql`SELECT r.members_id FROM "cms"."classes_rels" r
    WHERE r.parent_id = ${classId} AND r.path = 'students'`
  const allowed = sql`SELECT c.id FROM "cms"."classes" c
    WHERE c.id = ${classId} AND c.status <> 'archived' ${reception ? sql`` : sql`AND ${teacher ? sql`c.teacher_id = ${user.id}` : sql`${user.id} IN (${roster})`}`}`
  return { classId, user, teacher, reception, allowed, roster }
}

const limit = 20
const read: Endpoint = { path: '/school/activity/:id', method: 'get', handler: internal(async (req) => {
  const access = classAccess(req)
  if (!access) return forbidden()
  const { allowed, classId, user, teacher, reception, roster } = access
  const db = dbFor(req)
  if (!(await db.execute(allowed)).rows.length) return forbidden()
  const params = new URL(req.url ?? 'http://x').searchParams
  const before = params.has('before') ? Number(params.get('before')) : null
  if (before !== null && !isId(before)) return invalid()
  switch (params.get('section')) {
    case 'messages': {
      const owner = user.collection === 'members' ? sql`member_id = ${user.id}` : sql`staff_id = ${user.id}`
      const [result, settings] = await Promise.all([
        db.execute<{ id: number }>(sql`
          SELECT id, author, text, created_at AS "createdAt", edited_at AS "editedAt", deleted_at AS "deletedAt",
                 COALESCE(${owner}, false) AS own
          FROM "cms"."class_messages" WHERE class_id IN (${allowed})
            ${reception ? sql`` : sql`AND deleted_at IS NULL`}
            ${before === null ? sql`` : sql`AND id < ${before}`}
          ORDER BY id DESC LIMIT ${limit + 1}`),
        db.execute<{ locked: boolean }>(sql`SELECT locked FROM "cms"."class_group_settings" WHERE class_id = ${classId} AND class_id IN (${allowed})`),
      ])
      return json({ docs: result.rows.slice(0, limit), more: result.rows.length > limit, locked: settings.rows[0]?.locked ?? false })
    }
    case 'tasks': {
      if (reception) return forbidden()
      const inScope = teacher ? sql`a.member_id IN (${roster})` : sql`a.member_id = ${user.id}`
      const result = await db.execute<{ id: number }>(sql`
        WITH tasks AS (
          SELECT id, title, instructions, due_at, max_score FROM "cms"."class_tasks"
          WHERE class_id IN (${allowed}) ${before === null ? sql`` : sql`AND id < ${before}`}
          ORDER BY id DESC LIMIT ${limit + 1}
        )
        SELECT t.id, t.title, t.instructions, t.due_at AS "dueAt", t.max_score AS "maxScore",
          COALESCE((SELECT json_agg(json_build_object(
            'memberId', a.member_id, 'student', m.name, 'answer', a.answer,
            'score', a.score, 'feedback', a.feedback, 'updatedAt', a.updated_at
          ) ORDER BY a.updated_at DESC)
          FROM "cms"."class_task_answers" a JOIN "cms"."members" m ON m.id = a.member_id
          WHERE a.task_id = t.id AND ${inScope}), '[]'::json) AS answers
        FROM tasks t ORDER BY t.id DESC`)
      return json({ docs: result.rows.slice(0, limit), more: result.rows.length > limit })
    }
    case 'attendance': {
      const session = params.has('session') ? Number(params.get('session')) : null
      if (session !== null && !isId(session)) return invalid()
      const sessions = await db.execute(sql`
        SELECT s.id, s.starts_at AS "startsAt", s.kind FROM "cms"."class_sessions" s
        WHERE s.class_id IN (${allowed}) AND s.status <> 'cancelled' AND s.starts_at <= now()
          ${before === null ? sql`` : sql`AND s.id < ${before}`}
        ORDER BY s.id DESC LIMIT ${limit + 1}`)
      const rows = session === null ? [] : (await db.execute(sql`
        SELECT m.id, m.name, a.status FROM "cms"."members" m
        JOIN "cms"."class_sessions" s ON s.id = ${session} AND s.class_id IN (${allowed})
          AND s.status <> 'cancelled' AND s.starts_at <= now()
        LEFT JOIN "cms"."class_attendance" a ON a.session_id = s.id AND a.member_id = m.id
        WHERE m.id IN (${roster}) ${teacher || reception ? sql`` : sql`AND m.id = ${user.id}`}
        ORDER BY m.name, m.id`)).rows
      return json({ sessions: sessions.rows.slice(0, limit), more: sessions.rows.length > limit, rows, session })
    }
    default: return invalid()
  }
}) }

const write: Endpoint = { path: '/school/activity/:id', method: 'post', handler: internal(async (req) => {
  const access = classAccess(req)
  if (!access) return forbidden()
  const { allowed, classId, user, teacher, reception, roster } = access
  const db = dbFor(req)
  if (!(await db.execute(allowed)).rows.length) return forbidden()
  const input = await body(req)
  switch (input.action) {
    case 'message': {
      const message = text(input.text)
      if (!hasKey(input.key) || !message || message.length > 1500) return invalid('پیام باید بین ۱ تا ۱۵۰۰ نویسه باشد.')
      const result = await db.execute(sql`
        INSERT INTO "cms"."class_messages" (class_id, request_key, member_id, staff_id, author, text)
        SELECT c.id, ${input.key}, ${user.collection === 'members' ? user.id : null}, ${user.collection === 'staff' ? user.id : null}, ${user.name}, ${message}
        FROM (${allowed}) c LEFT JOIN "cms"."class_group_settings" g ON g.class_id = c.id
        WHERE NOT COALESCE(g.locked, false) ON CONFLICT (request_key) DO NOTHING RETURNING id`)
      const existing = result.rows.length || (await db.execute(sql`
        SELECT id FROM "cms"."class_messages" WHERE request_key = ${input.key} AND class_id IN (${allowed})
        AND ${user.collection === 'members' ? sql`member_id = ${user.id}` : sql`staff_id = ${user.id}`}`)).rows.length
      return existing ? json({ ok: true }, 201) : changed('ارسال پیام در این گروه بسته است.')
    }
    case 'edit-message': {
      const updated = text(input.text)
      if (!isId(input.id) || !updated || updated.length > 1500) return invalid('پیام باید بین ۱ تا ۱۵۰۰ نویسه باشد.')
      const result = await db.execute(sql`
        UPDATE "cms"."class_messages" m SET text = ${updated}, edited_at = now()
        WHERE m.id = ${input.id} AND m.class_id IN (${allowed}) AND m.deleted_at IS NULL
          AND ${user.collection === 'members' ? sql`m.member_id = ${user.id}` : sql`m.staff_id = ${user.id}`}
          AND NOT EXISTS (SELECT 1 FROM "cms"."class_group_settings" g WHERE g.class_id = m.class_id AND g.locked)
        RETURNING id`)
      return result.rows.length ? json({ ok: true }) : changed('امکان ویرایش این پیام وجود ندارد.')
    }
    case 'remove-message':
    case 'restore-message': {
      if (!reception) return forbidden()
      if (!isId(input.id)) return invalid()
      const removal = input.action === 'remove-message'
      await db.execute(sql`
        UPDATE "cms"."class_messages" SET ${removal ? sql`deleted_at = now(), deleted_by = ${user.id}` : sql`deleted_at = NULL, deleted_by = NULL`}
        WHERE id = ${input.id} AND class_id IN (${allowed}) AND deleted_at IS ${removal ? sql`NULL` : sql`NOT NULL`}`)
      return json({ ok: true })
    }
    case 'lock-group': {
      if (!reception) return forbidden()
      if (typeof input.locked !== 'boolean') return invalid()
      const result = await db.execute(sql`
        INSERT INTO "cms"."class_group_settings" (class_id, locked)
        SELECT id, ${input.locked} FROM (${allowed}) class
        ON CONFLICT (class_id) DO UPDATE SET locked = EXCLUDED.locked, updated_at = now() RETURNING class_id`)
      return result.rows.length ? json({ ok: true }) : changed()
    }
    case 'task': {
      if (!teacher) return forbidden()
      const title = text(input.title), instructions = text(input.instructions), max = Number(input.maxScore)
      const due = Date.parse(text(input.dueAt))
      if (!hasKey(input.key) || !title || title.length > 100 || !instructions || instructions.length > 1500
        || !Number.isInteger(max) || max < 1 || max > 100 || !Number.isFinite(due) || due <= Date.now()) {
        return invalid('عنوان، توضیح، مهلت آینده و نمرهٔ کل بین ۱ تا ۱۰۰ لازم است.')
      }
      await db.execute(sql`
        INSERT INTO "cms"."class_tasks" (class_id, request_key, title, instructions, due_at, max_score)
        SELECT c.id, ${input.key}, ${title}, ${instructions}, ${new Date(due).toISOString()}, ${max}
        FROM (${allowed}) c ON CONFLICT (request_key) DO NOTHING`)
      return json({ ok: true }, 201)
    }
    case 'submit': {
      if (teacher || reception) return forbidden()
      const { task } = input
      const answer = text(input.answer)
      if (!isId(task) || !answer || answer.length > 1500) return invalid('پاسخ باید بین ۱ تا ۱۵۰۰ نویسه باشد.')
      const result = await db.execute(sql`
        INSERT INTO "cms"."class_task_answers" (task_id, member_id, answer)
        SELECT t.id, ${user.id}, ${answer} FROM "cms"."class_tasks" t
        WHERE t.id = ${task} AND t.class_id IN (${allowed}) AND t.due_at >= now()
        ON CONFLICT (task_id, member_id) DO UPDATE SET answer = EXCLUDED.answer, updated_at = clock_timestamp()
        WHERE "class_task_answers".score IS NULL RETURNING member_id`)
      return result.rows.length ? json({ ok: true }) : changed('مهلت ارسال پایان یافته یا پاسخ نمره گرفته است.')
    }
    case 'grade': {
      if (!teacher) return forbidden()
      const { task, member, score, version } = input
      const feedback = text(input.feedback)
      if (!isId(task) || !isId(member) || typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100
        || Math.abs(score * 100 - Math.round(score * 100)) > 1e-8 || feedback.length > 1500 || !Number.isFinite(Date.parse(text(version)))) return invalid()
      const result = await db.execute(sql`
        UPDATE "cms"."class_task_answers" a SET score = ${score}, feedback = ${feedback}, updated_at = clock_timestamp()
        FROM "cms"."class_tasks" t WHERE a.task_id = t.id AND t.id = ${task}
          AND t.class_id IN (${allowed}) AND a.member_id = ${member} AND a.member_id IN (${roster})
          AND t.max_score >= ${score}::numeric AND a.updated_at = ${text(version)}::timestamptz
        RETURNING a.member_id`)
      return result.rows.length ? json({ ok: true }) : changed('پاسخ تغییر کرده است یا نمره از سقف تکلیف بیشتر است.')
    }
    case 'attendance': {
      if (!teacher) return forbidden()
      const { session, member, status } = input
      if (!isId(session) || !isId(member) || !['present', 'absent', 'late', 'excused'].includes(String(status))) return invalid()
      const result = await db.execute(sql`
        INSERT INTO "cms"."class_attendance" (session_id, member_id, status, marked_by)
        SELECT s.id, ${member}, ${status}, ${user.id} FROM "cms"."class_sessions" s
        WHERE s.id = ${session} AND s.class_id = ${classId} AND s.class_id IN (${allowed})
          AND s.status <> 'cancelled' AND s.starts_at <= now() AND ${member} IN (${roster})
        ON CONFLICT (session_id, member_id) DO UPDATE SET status = EXCLUDED.status, marked_by = EXCLUDED.marked_by, updated_at = now()
        RETURNING member_id`)
      return result.rows.length ? json({ ok: true }) : changed()
    }
    default: return invalid()
  }
}) }

const receptionClasses: Endpoint = { path: '/school/reception-classes', method: 'get', handler: internal(async (req) => {
  if (req.user?.collection !== 'staff' || req.user.role !== 'reception' || req.user.active === false) return forbidden()
  const classes = await req.payload.find({
    collection: 'classes', where: { status: { not_equals: 'archived' } },
    limit: 500, pagination: false, sort: 'title', depth: 1, overrideAccess: true, req,
  })
  return json({ classes: classes.docs.map((c) => ({ ...classDTO(c), meetingUrl: c.meetingUrl ?? null })) })
}) }

export const classActivityEndpoints = [receptionClasses, read, write]
