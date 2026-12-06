import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import test from 'node:test'

const web = process.env.WEB || 'http://localhost:3000'
const username = process.env.TEST_SUPPORT_USERNAME
const password = process.env.TEST_SUPPORT_PASSWORD
const inbox = '/api/auth/admin/requests'
const tickets = '/api/auth/tickets'
const requests = '/api/auth/requests'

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

async function member(suffix) {
  const agent = client()
  const key = randomBytes(5).toString('hex')
  assert.equal((await agent('/api/auth/register', {
    name: `زبان‌آموز آزمایشی ${suffix}`, username: `desk.${key}`, password: `Review-${key}-local`,
  })).status, 201)
  return agent
}

test('public requests reach support once and private ticket replies persist', { skip: !username || !password }, async () => {
  const visitor = client(), support = client()
  assert.equal((await support('/api/auth/staff/login', { username, password })).status, 200)
  const nonce = randomBytes(5).toString('hex')
  const placement = { kind: 'placement', requestId: randomUUID(), name: `تعیین سطح ${nonce}`, phone: '۰۹۱۲۳۴۵۶۷۸۹', lang: 'انگلیسی', time: 'عصر' }
  assert.equal((await visitor(requests, { ...placement, phone: '۱۲۳' })).status, 400)
  const twoAttempts = await Promise.all([visitor(requests, placement), visitor(requests, placement)])
  assert.deepEqual(twoAttempts.map((r) => r.status), [201, 201])
  const consult = { kind: 'consultation', requestId: randomUUID(), name: `مشاوره ${nonce}`, phone: '09123456789', email: 'local@example.test' }
  assert.equal((await visitor(requests, consult)).status, 201)
  const list = (kind, status = 'open') => support(`${inbox}?role=support&kind=${kind}&status=${status}`)
  const act = (item, action, reply) => support(`${inbox}/${item.id}?role=support`, { action, revision: item.revision, reply })
  const { docs: placements } = (await list('placement')).data
  const matching = placements.filter((item) => item.contactName === placement.name)
  assert.equal(matching.length, 1)
  assert.equal(matching[0].phone, '09123456789')
  assert.equal(matching[0].language, 'انگلیسی')
  assert.equal((await act(matching[0], 'close')).status, 200)
  const savedConsult = (await list('consultation')).data.docs.find((item) => item.contactName === consult.name)
  assert.equal(savedConsult.email, 'local@example.test')
  assert.equal((await act(savedConsult, 'close')).status, 200)
  assert.equal((await visitor(inbox)).status, 401)

  const author = await member('اول'), other = await member('دوم')
  const input = { requestId: randomUUID(), department: 'فنی', subject: `تیکت ${nonce}`, message: 'درخواست آزمایشی برای بررسی ذخیره در سرور' }
  assert.equal((await visitor(tickets, input)).status, 401)
  assert.equal((await author(tickets, input)).status, 201)
  assert.equal((await author(tickets, input)).status, 201)
  const mine = (await author(tickets)).data.docs
  assert.equal(mine.length, 1)
  assert.equal(mine[0].subject, input.subject)
  assert.deepEqual((await other(tickets)).data.docs, [])
  assert.equal((await author(inbox)).status, 401)
  const item = (await list('ticket')).data.docs.find((t) => t.id === mine[0].id)
  const reply = 'پاسخ آزمایشی پشتیبان'
  const race = await Promise.all([act(item, 'answer', reply), act(item, 'answer', reply)])
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409])
  const answered = (await list('ticket', 'answered')).data.docs.find((t) => t.id === item.id)
  assert.equal((await act(answered, 'close')).status, 200)
  const closed = (await author(tickets)).data.docs[0]
  assert.equal(closed.status, 'closed')
  assert.equal(closed.reply, reply)
  assert.ok(!('contactName' in closed))
})
