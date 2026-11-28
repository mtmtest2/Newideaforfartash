// Tehran time (UTC+03:30, no DST since 2022) and Jalali ⇄ Gregorian conversion, independent of the viewer's time zone.
// Timetable data is ISO UTC; everything shown or picked is Tehran wall-clock time on the Jalali calendar.
import { fa } from './fa'

export const DAY = 864e5
const OFF = 210 * 60000
export const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']
export const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
export const WD_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']

/* ---------- Jalali calendar (jalaali algorithm, Borkowski) ---------- */
const div = (a: number, b: number) => ~~(a / b)
const mod = (a: number, b: number) => a - ~~(a / b) * b
const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178]
function jalCal(jy: number) {
  const gy = jy + 621
  let leapJ = -14, jp = BREAKS[0], jump = 0
  for (let i = 1; i < BREAKS.length; i++) {
    const jm = BREAKS[i]; jump = jm - jp
    if (jy < jm) break
    leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4); jp = jm
  }
  let n = jy - jp
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4)
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150
  const march = 20 + leapJ - leapG
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33
  let leap = mod(mod(n + 1, 33) - 1, 4)
  if (leap === -1) leap = 4
  return { leap, gy, march }
}
const g2d = (gy: number, gm: number, gd: number) => {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408
  return d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752
}
const d2g = (jdn: number) => {
  let j = 4 * jdn + 139361631
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908
  const i = div(mod(j, 1461), 4) * 5 + 308
  const gd = div(mod(i, 153), 5) + 1, gm = mod(div(i, 153), 12) + 1
  return { gy: div(j, 1461) - 100100 + div(8 - gm, 6), gm, gd }
}
const j2d = (jy: number, jm: number, jd: number) => { const r = jalCal(jy); return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1 }
const d2j = (jdn: number) => {
  const g = d2g(jdn)
  let jy = g.gy - 621
  const r = jalCal(jy)
  let k = jdn - g2d(g.gy, 3, r.march)
  if (k >= 0) { if (k <= 185) return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 }; k -= 186 }
  else { jy -= 1; k += 179; if (r.leap === 1) k += 1 }
  return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 }
}
export const toJalali = (gy: number, gm: number, gd: number) => d2j(g2d(gy, gm, gd))
export const toGregorian = (jy: number, jm: number, jd: number) => d2g(j2d(jy, jm, jd))
export const jMonthLength = (jy: number, jm: number) => (jm <= 6 ? 31 : jm <= 11 ? 30 : jalCal(jy).leap === 0 ? 30 : 29)

/* ---------- Tehran wall clock ---------- */
export const tParts = (ms: number) => {
  const d = new Date(ms + OFF)
  const gy = d.getUTCFullYear(), gm = d.getUTCMonth() + 1, gd = d.getUTCDate()
  const j = toJalali(gy, gm, gd)
  return { gy, gm, gd, jy: j.jy, jm: j.jm, jd: j.jd, wd: (d.getUTCDay() + 1) % 7, h: d.getUTCHours(), min: d.getUTCMinutes() }
}
export const ymd = (gy: number, gm: number, gd: number) => `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`
export const ymdOf = (ms: number) => { const p = tParts(ms); return ymd(p.gy, p.gm, p.gd) }
export const dayStart = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) - OFF }
export const todayStart = (ms = Date.now()) => dayStart(ymdOf(ms))
export const weekStart = (ms = Date.now()) => { const d = todayStart(ms); return d - tParts(d + 12 * 3600e3).wd * DAY }
/** Tehran date (YYYY-MM-DD Gregorian) + "HH:mm" → UTC ms. */
export const atTehran = (date: string, time: string) => { const [h, m] = time.split(':').map(Number); return dayStart(date) + (h * 60 + m) * 60000 }
export const minuteOfDay = (ms: number) => { const p = tParts(ms); return p.h * 60 + p.min }
export const sameTehranDay = (a: number, b: number) => ymdOf(a) === ymdOf(b)

/* ---------- formatting ---------- */
const t = (ms: number) => tParts(ms)
export const fTime = (iso: string | number) => { const p = t(typeof iso === 'number' ? iso : Date.parse(iso)); return fa(`${String(p.h).padStart(2, '0')}:${String(p.min).padStart(2, '0')}`) }
export const fDate = (iso: string | number, year = false) => { const p = t(typeof iso === 'number' ? iso : Date.parse(iso)); return `${fa(p.jd)} ${MONTHS[p.jm - 1]}${year ? ` ${fa(p.jy)}` : ''}` }
export const fDay = (iso: string | number) => { const p = t(typeof iso === 'number' ? iso : Date.parse(iso)); return `${WEEKDAYS[p.wd]} ${fa(p.jd)} ${MONTHS[p.jm - 1]}` }
export const fDayTime = (iso: string | number) => `${fDay(iso)}، ساعت ${fTime(iso)}`
export const fYmd = (s: string) => fDate(dayStart(s) + 12 * 3600e3, true)
export const fMinutes = (m: number) => (m % 60 ? (m >= 60 ? `${fa(Math.floor(m / 60))} ساعت و ${fa(m % 60)} دقیقه` : `${fa(m)} دقیقه`) : `${fa(m / 60)} ساعت`)
export const fHours = (m: number) => `${fa(Math.round((m / 60) * 10) / 10)} ساعت`
export const relDay = (ms: number, now = Date.now()) => {
  const d = Math.round((todayStart(ms) - todayStart(now)) / DAY)
  return d === 0 ? 'امروز' : d === 1 ? 'فردا' : d === -1 ? 'دیروز' : d > 1 && d < 7 ? WEEKDAYS[t(ms).wd] : fDate(ms)
}
