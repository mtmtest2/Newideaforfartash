import { Empty, Icon } from '../ui'

export default function Recordings() {
  return <div className="p-page"><section className="p-card">
    <Empty icon={Icon.video(28)} title="جلسات ضبط‌شده" text="پخش ضبط جلسات در پنل هنوز فعال نشده است." />
  </section></div>
}
