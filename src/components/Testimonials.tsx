import { Link } from 'react-router-dom'
import type { TestimonialDTO } from '../content/types'
import { fa } from '../lib/fa'
import { useAutoplay, useCarouselPause, useReveal } from '../lib/hooks'
import { ChevronLeft, ChevronRight, Leaf, Star } from './Icons'
import SectionHead from './SectionHead'

export default function Testimonials({ items }: { items: TestimonialDTO[] }) {
  const ref = useReveal<HTMLElement>()
  const [paused, pauseHandlers] = useCarouselPause()
  const { index, go, next, prev } = useAutoplay(items.length, 6000, paused)
  const active = index % Math.max(items.length, 1)
  const visible = items.length > 1 ? [items[active], items[(active + 1) % items.length]] : items

  return (
    <section id="testimonials" className="section testi" ref={ref}>
      <div className="bg-shape shape-circle-navy shape-end" />
      <Leaf className="leaf leaf-testi" />
      <div className="container rv" {...pauseHandlers}>
        <div className="testi-top">
          <SectionHead tag="نظرات زبان‌آموزان" title="تجربهٔ زبان‌آموزان فرتاش" />
          {items.length > 1 && <div className="arrows">
            <button type="button" className="icon-btn ring" onClick={prev} aria-label="نظر قبلی"><ChevronRight /></button>
            <button type="button" className="icon-btn ring" onClick={next} aria-label="نظر بعدی"><ChevronLeft /></button>
          </div>}
        </div>
        {items.length ? <div className="testi-grid">
          {visible.map((item) => (
            <figure key={item.id} className="card quote">
              <div className="quote-top">
                <span className="stars" role="img" aria-label={`امتیاز ${fa(item.rating)} از ۵`}>{Array.from({ length: item.rating }, (_, i) => <Star key={i} width={20} height={20} />)}</span>
                <span className="qmark" aria-hidden="true">”</span>
              </div>
              <blockquote>{item.text}</blockquote>
              <figcaption><b>{item.displayName}</b></figcaption>
            </figure>
          ))}
        </div> : <p>هنوز نظری منتشر نشده است.</p>}
        {items.length > 1 && items.length <= 8 && <div className="dots" role="group" aria-label="انتخاب نظر">
          {items.map((item, i) => <button type="button" key={item.id} aria-current={i === active || undefined} aria-label={`نظر ${item.displayName}`} className={i === active ? 'on' : ''} onClick={() => go(i)} />)}
        </div>}
        <Link className="btn btn-ghost testi-submit" to="/panel/testimonials">ثبت تجربهٔ من</Link>
      </div>
    </section>
  )
}
