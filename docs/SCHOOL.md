# Classes and timetable (supervisor, owner, teacher, student)

## Who does what
| Role | What they can do |
|---|---|
| Supervisor (`/supervisor`) | Create, edit, pause and archive classes; put students into classes; build the weekly timetable; move sessions; add extra sessions; record "not held"; schedule make-ups; see teacher load |
| Owner (`/owner`) | Everything the supervisor does, plus reports, the full event log, security and staff accounts |
| Support | Read classes and the timetable (no changes) |
| Teacher (`/teacher/schedule`) | Own classes and sessions; can report a session as "not held" (from 2 days ago onwards) |
| Student (`/panel/schedule`) | Own classes and sessions, cancellations, make-ups, and the online class link |

## Data (`cms.classes`, `cms.class_sessions`; migration `20261128_192152_school`)
- **Class** fields:
  - title, language, level, teacher (an active `teacher` staff account), students, capacity, mode (online / in-person + room), meeting link (`https://` only);
  - start and end date (Tehran calendar days), weekly slots (weekday, Saturday = 0, start HH:mm, minutes);
  - status (active / paused / archived), color.
- **Session** fields: startsAt and endsAt (UTC), status (scheduled / cancelled), kind (regular / makeup / extra), makeupFor ↔ makeup, cancel reason / by / at, movedFrom.
- **Shown state**: held = scheduled and already ended; live = in progress.
- Times are entered and shown in Tehran time (UTC+03:30, no DST) on the Jalali calendar, whatever the viewer's time zone.

## Rules (enforced on the server)
- **Conflicts**: nothing is saved if a new or changed timetable, enrolment, moved session, extra session or make-up overlaps another scheduled session of:
  - the same teacher;
  - any of the class's students;
  - the same room, for in-person classes.

  The answer lists each clash (time, class, who).
- **Capacity**: enrolment can't exceed capacity, and capacity can't go below the current enrolment.
- **Timetable changes**: the future regular sessions are rebuilt (up to 26 weeks ahead). Past, cancelled, moved, make-up and extra sessions are kept.
- **Pause**: removes the future regular sessions.
- **Archive**: removes every future session.
- **Not held**: needs a reason. The session goes to the make-up queue until a make-up is scheduled. If the make-up is cancelled too, the original returns to the queue.

## Make-up suggestions
For a session that was not held, the system searches:
- the next 14 days, 08:00–22:00 Tehran time, on a 30-minute grid, for a slot of the same length;
- for times when the teacher, every student and (in person) the room are free.

Ranking, in order:
1. Closest to the class's usual time of day.
2. Sooner.
3. Fridays last.

The list shows up to 6 times, at most 2 per day and at least 90 minutes apart. If fewer than 3 fully free times exist, the best "teacher free" times are added with the number of students who would miss them. A custom time can always be chosen and is checked the same way.

## Reports (owner / supervisor)
- Sessions per week for the last 8 weeks (held / make-up / not held).
- Sign-ups per week.
- Class occupancy.
- Per-teacher load and the not-held rate over 30 days.
- Totals: active classes, enrolment, seats, and the cancellation rate over the last 4 weeks.

No money figures: there is no payment gateway yet.

## API
`/api/school/*` in the CMS. It is called only by the website server (internal key) and blocked at Caddy. The browser calls
`/api/school/*?as=<role>` on the website, and the server uses that role's session cookie.

Tests: `cms/tests/school.mjs` (42 checks). They cover role limits, IDOR, `as` spoofing, CSRF, conflicts, capacity, make-ups and archiving.
