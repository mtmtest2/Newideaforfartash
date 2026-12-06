import { Link } from 'react-router-dom'
import { Empty, Icon } from '../ui'

export default function Payments() {
  return <div className="p-page"><section className="p-card">
    <Empty icon={Icon.wallet(28)} title="پرداخت‌ها و فاکتورها" text="پرداخت آنلاین و دریافت فاکتور از پنل هنوز فعال نشده است." />
    <Link className="btn btn-ghost" to="/panel/support">پیگیری امور مالی از پشتیبانی</Link>
  </section></div>
}
