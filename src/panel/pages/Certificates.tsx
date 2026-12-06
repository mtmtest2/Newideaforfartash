import { Link } from 'react-router-dom'
import { Empty, Icon } from '../ui'

export default function Certificates() {
  return <div className="p-page"><section className="p-card">
    <Empty icon={Icon.award(28)} title="گواهی‌ها" text="صدور گواهی از پنل هنوز فعال نشده است." />
    <Link className="btn btn-ghost" to="/panel/support">پیگیری گواهی از پشتیبانی</Link>
  </section></div>
}
