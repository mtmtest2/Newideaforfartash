import { ClassOverview } from '../../staff/school/overview'
import { usePanel } from '../context'

export default function Dashboard() {
  return <ClassOverview as="member" name={usePanel().session.name} />
}
