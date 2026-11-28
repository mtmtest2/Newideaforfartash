// The real timetable from the supervisor (classes, cancellations, make-ups). Teachers can report a session as not held.
import { MySchedule } from '../../staff/school/mine'

export default function Schedule() {
  return <MySchedule as="teacher" />
}
