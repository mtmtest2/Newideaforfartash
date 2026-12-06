import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test from 'node:test'

const web = process.env.WEB || 'http://localhost:3000'
const supportUsername = process.env.TESTIMONIAL_SUPPORT_USERNAME
const supportPassword = process.env.TESTIMONIAL_SUPPORT_PASSWORD
const memberPath = '/api/auth/testimonials'
const staffPath = '/api/auth/admin/testimonials'

function client() {
  let cookie = ''
  return async (path, body) => {
    const ip = process.env.TESTIMONIAL_TEST_CLIENT_IP
    const headers = {
      ...(cookie ? { cookie } : {}),
      ...(ip ? { 'x-forwarded-for': ip } : {}),
      ...(body === undefined ? {} : { origin: web, 'content-type': 'application/json' }),
    }
    const res = await fetch(web + path, { headers, method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : JSON.stringify(body) })
    if (res.headers.getSetCookie().length) cookie = res.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ')
    return { status: res.status, data: await res.json() }
  }
}

async function register(name) {
  const session = client()
  const random = randomBytes(6).toString('hex')
  const result = await session('/api/auth/register', { name, username: `review.${random}`, password: `Local-fixture-${random}-pass` })
  assert.equal(result.status, 201)
  return session
}

test('testimonial decisions apply to a single revision and only approved text enters the public feed', {
  skip: !supportUsername || !supportPassword,
}, async () => {
  const staff = client()
  assert.equal((await staff('/api/auth/staff/login', { username: supportUsername, password: supportPassword })).status, 200)
  const token = randomBytes(6).toString('hex')
  const displayName = `زبان‌آموز نمونه ${token}`
  const author = await register(displayName)
  const other = await register(`زبان‌آموز دوم ${token}`)
  const input = { displayName, text: `تجربهٔ آزمایشی ثبت نظر، متن اولیه ${token}`, rating: 4, consent: true, revision: null }
  const moderation = (id, decision, revision, reason) => staff(`${staffPath}/${id}?role=support`, { decision, revision, reason })
  const list = (status) => staff(`${staffPath}?role=support&status=${status}`)
  const publicList = async () => (await client()('/__data?path=%2F')).data.data.testimonials

  assert.equal((await client()(memberPath, input)).status, 401)
  assert.equal((await author(`${staffPath}?role=support`)).status, 401)
  assert.equal((await author(memberPath, { ...input, consent: false })).status, 400)
  assert.equal((await author(memberPath, { ...input, rating: 6 })).status, 400)
  const twoSubmissions = await Promise.all([author(memberPath, input), author(memberPath, input)])
  assert.deepEqual(twoSubmissions.map((x) => x.status).sort(), [201, 409])
  const { id, revision } = twoSubmissions.find((x) => x.status === 201).data.testimonial
  assert.equal((await other(memberPath)).data.testimonial, null)
  assert.ok((await list('pending')).data.docs.some((item) => item.id === id))
  assert.ok(!(await publicList()).some((item) => item.id === id))

  const reason = 'لطفاً تجربهٔ مشخص‌تری توضیح دهید.'
  assert.equal((await moderation(id, 'rejected', revision, reason)).status, 200)
  assert.ok((await list('rejected')).data.docs.some((item) => item.id === id))
  assert.ok(!(await publicList()).some((item) => item.id === id))
  assert.equal((await author(memberPath)).data.testimonial.rejectionReason, reason)

  const text = `تجربهٔ آزمایشی اصلاح‌شده دربارهٔ کلاس ${token}`
  const revised = await author(memberPath, { ...input, text, revision })
  assert.equal(revised.status, 200)
  assert.equal(revised.data.testimonial.revision, revision + 1)
  assert.equal(revised.data.testimonial.rejectionReason, null)
  assert.equal((await moderation(id, 'published', revision)).status, 409)
  assert.ok(!(await publicList()).some((item) => item.id === id))
  const decisions = await Promise.all([moderation(id, 'published', revision + 1), moderation(id, 'published', revision + 1)])
  assert.deepEqual(decisions.map((x) => x.status).sort(), [200, 409])
  assert.equal((await author(memberPath)).data.testimonial.status, 'published')
  assert.ok((await list('published')).data.docs.some((item) => item.id === id))
  assert.deepEqual((await publicList()).find((item) => item.id === id), { id, displayName, text, rating: 4 })
})
