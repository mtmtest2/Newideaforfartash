import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const web = process.env.WEB || 'http://localhost:3000'
const file = process.env.TEST_CLASS_FIXTURES

function client() {
  let cookie
  return async (path, body) => {
    const headers = {}
    if (cookie) headers.cookie = cookie
    if (process.env.TEST_CLIENT_IP) headers['x-forwarded-for'] = process.env.TEST_CLIENT_IP
    if (body !== undefined) Object.assign(headers, { origin: web, 'content-type': 'application/json' })
    const response = await fetch(web + path, { method: body === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(body) })
    if (response.headers.getSetCookie().length) cookie = response.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    return { status: response.status, data: await response.json() }
  }
}

async function login(account, kind) {
  const agent = client()
  assert.equal((await agent(`/api/auth/${kind === 'staff' ? 'staff/' : ''}login`, account)).status, 200)
  return agent
}

test('class work is shared only with the assigned class and the reception role', { skip: !file }, async () => {
  const fixtures = JSON.parse(await readFile(file, 'utf8'))
  const classId = fixtures.class_id
  const member = await login(fixtures.member, 'member')
  const teacher = await login(fixtures.teacher, 'staff')
  const reception = await login(fixtures.reception, 'staff')
  const unaffiliated = client()
  const token = randomBytes(5).toString('hex')
  const visitor = { name: 'زبان‌آموز خارج از کلاس', username: `class.${token}`, password: `Fixture-${token}-review` }
  assert.equal((await unaffiliated('/api/auth/register', visitor)).status, 201)
  const path = (as) => `/api/school/activity/${classId}?as=${as}`
  const asTeacher = path('teacher'), asMember = path('member'), asReception = path('reception')
  assert.equal((await unaffiliated(asMember + '&section=messages')).status, 403)
  assert.equal((await reception(asReception + '&section=tasks')).status, 403)
  assert.ok((await teacher('/api/school/mine?as=teacher')).data.classes.some((c) => c.id === classId))
  assert.ok((await member('/api/school/mine?as=member')).data.classes.some((c) => c.id === classId))
  assert.ok((await reception('/api/school/reception-classes?as=reception')).data.classes.some((c) => c.id === classId))

  const message = { action: 'message', key: randomUUID(), text: `پیام مشترک کلاس ${token}` }
  assert.equal((await teacher(asTeacher, message)).status, 201)
  assert.equal((await teacher(asTeacher, message)).status, 201)
  const messages = (await member(asMember + '&section=messages')).data.docs.filter((m) => m.text === message.text)
  assert.equal(messages.length, 1)
  assert.equal((await member(asMember, { action: 'edit-message', id: messages[0].id, text: 'ویرایش توسط عضو دیگر' })).status, 409)
  assert.equal((await teacher(asTeacher, { action: 'edit-message', id: messages[0].id, text: message.text + ' ویرایش' })).status, 200)
  assert.equal((await member(asMember, { action: 'lock-group', locked: true })).status, 403)
  assert.equal((await reception(asReception, { action: 'lock-group', locked: true })).status, 200)
  assert.equal((await member(asMember, { ...message, key: randomUUID() })).status, 409)
  assert.equal((await reception(asReception, { action: 'lock-group', locked: false })).status, 200)
  assert.equal((await member(asMember, { action: 'remove-message', id: messages[0].id })).status, 403)
  assert.equal((await reception(asReception, { action: 'remove-message', id: messages[0].id })).status, 200)
  assert.ok(!(await member(asMember + '&section=messages')).data.docs.some((m) => m.id === messages[0].id))
  assert.equal((await reception(asReception, { action: 'restore-message', id: messages[0].id })).status, 200)
  assert.ok((await member(asMember + '&section=messages')).data.docs.some((m) => m.id === messages[0].id))
  assert.equal((await reception(asReception, { action: 'remove-message', id: messages[0].id })).status, 200)

  const task = { action: 'task', key: randomUUID(), title: `تکلیف ${token}`, instructions: 'پاسخ را به شکل متن وارد کنید.',
    maxScore: 20, dueAt: new Date(Date.now() + 86400000).toISOString() }
  assert.equal((await member(asMember, task)).status, 403)
  assert.equal((await teacher(asTeacher, task)).status, 201)
  const tasks = async (agent, url) => (await agent(url + '&section=tasks')).data.docs.find((t) => t.title === task.title)
  const t = await tasks(member, asMember)
  const answer = { action: 'submit', task: t.id, answer: 'پاسخ زبان‌آموز از پنل واقعی' }
  assert.equal((await unaffiliated(asMember, answer)).status, 403)
  assert.equal((await member(asMember, answer)).status, 200)
  const firstAnswer = (await tasks(teacher, asTeacher)).answers[0]
  const grade = { action: 'grade', task: t.id, member: firstAnswer.memberId, score: 18.5, feedback: 'بازخورد استاد', version: firstAnswer.updatedAt }
  assert.equal((await member(asMember, { ...answer, answer: 'ویرایش پاسخ پیش از نمره‌دهی' })).status, 200)
  assert.equal((await teacher(asTeacher, grade)).status, 409)
  const updatedAnswer = (await tasks(teacher, asTeacher)).answers[0]
  assert.equal((await teacher(asTeacher, { ...grade, version: updatedAnswer.updatedAt })).status, 200)
  const graded = (await tasks(member, asMember)).answers[0]
  assert.equal(graded.score, 18.5)
  assert.equal(graded.feedback, grade.feedback)
  assert.equal((await member(asMember, answer)).status, 409)

  const attendance = (await teacher(asTeacher + '&section=attendance')).data
  assert.ok(attendance.sessions.length, 'the local fixture needs a past class session')
  const session = attendance.sessions[0].id
  const mark = { action: 'attendance', session, member: firstAnswer.memberId, status: 'present' }
  assert.equal((await member(asMember, mark)).status, 403)
  assert.equal((await teacher(asTeacher, mark)).status, 200)
  const { rows } = (await member(asMember + `&section=attendance&session=${session}`)).data
  assert.equal(rows.length, 1)
  assert.equal(rows[0].status, 'present')
})

test('only the linked teacher can update the public introduction', { skip: !file || !process.env.TEST_TEACHER_SLUG }, async () => {
  const fixtures = JSON.parse(await readFile(file, 'utf8'))
  const teacher = await login(fixtures.teacher, 'staff')
  const reception = await login(fixtures.reception, 'staff')
  const path = '/api/school/teacher-intro'
  const teacherUrl = path + '?as=teacher'
  const profile = (await teacher(teacherUrl)).data.profile
  assert.equal(profile.slug, process.env.TEST_TEACHER_SLUG)
  const text = `معرفی کوتاه و عمومی <strong>آزمایشی</strong> ${randomBytes(4).toString('hex')}`
  assert.equal((await reception(path + '?as=reception', { text, revision: profile.revision })).status, 403)
  const saved = await teacher(teacherUrl, { text, revision: profile.revision })
  assert.equal(saved.status, 200)
  assert.equal((await teacher(teacherUrl, { text, revision: profile.revision })).status, 409)
  const publicPath = '/teachers/' + profile.slug
  const view = (await client()('/__data?path=' + encodeURIComponent(publicPath))).data.data
  assert.equal(view.introduction, text)
  assert.ok(!('staffAccount' in view))
  const html = await (await fetch(web + publicPath)).text()
  assert.ok(html.includes('&lt;strong&gt;آزمایشی&lt;/strong&gt;'))
  assert.equal((await teacher(teacherUrl, { text: profile.text ?? '', revision: saved.data.revision })).status, 200)
})
