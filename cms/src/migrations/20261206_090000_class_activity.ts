import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE "cms"."class_tasks" (
      id serial PRIMARY KEY,
      class_id integer NOT NULL REFERENCES "cms"."classes" (id),
      request_key uuid NOT NULL UNIQUE,
      title varchar NOT NULL,
      instructions varchar NOT NULL,
      due_at timestamptz NOT NULL,
      max_score smallint NOT NULL CHECK (max_score BETWEEN 1 AND 100),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX class_tasks_class_idx ON "cms"."class_tasks" (class_id, id DESC);

    CREATE TABLE "cms"."class_task_answers" (
      task_id integer NOT NULL REFERENCES "cms"."class_tasks" (id),
      member_id integer NOT NULL REFERENCES "cms"."members" (id),
      answer varchar NOT NULL,
      score numeric(5,2) CHECK (score >= 0),
      feedback varchar,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (task_id, member_id)
    );

    CREATE TABLE "cms"."class_messages" (
      id serial PRIMARY KEY,
      class_id integer NOT NULL REFERENCES "cms"."classes" (id),
      request_key uuid NOT NULL UNIQUE,
      member_id integer REFERENCES "cms"."members" (id) ON DELETE SET NULL,
      staff_id integer REFERENCES "cms"."staff" (id) ON DELETE SET NULL,
      author varchar NOT NULL,
      text varchar NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      deleted_at timestamptz
    );
    CREATE INDEX class_messages_class_idx ON "cms"."class_messages" (class_id, id DESC);

    CREATE TABLE "cms"."class_attendance" (
      session_id integer NOT NULL REFERENCES "cms"."class_sessions" (id),
      member_id integer NOT NULL REFERENCES "cms"."members" (id),
      status varchar NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
      marked_by integer REFERENCES "cms"."staff" (id) ON DELETE SET NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (session_id, member_id)
    );
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    LOCK TABLE "cms"."class_tasks", "cms"."class_task_answers", "cms"."class_messages", "cms"."class_attendance" IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM "cms"."class_tasks") OR EXISTS (SELECT 1 FROM "cms"."class_messages")
        OR EXISTS (SELECT 1 FROM "cms"."class_attendance") THEN
        RAISE EXCEPTION 'class activity down-migration blocked: activity exists';
      END IF;
    END $$;
    DROP TABLE "cms"."class_attendance", "cms"."class_messages", "cms"."class_task_answers", "cms"."class_tasks";
  `)
}
