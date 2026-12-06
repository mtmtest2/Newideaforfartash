import { ClassOverview } from '../../staff/school/overview'
import { useTeacherPanel } from '../context'

export default function Home() {
  return <ClassOverview as="teacher" name={useTeacherPanel().session.name} />
}
