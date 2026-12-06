import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "cms"."teachers" ADD COLUMN staff_account_id integer REFERENCES "cms"."staff" (id) ON DELETE SET NULL;
    ALTER TABLE "cms"."_teachers_v" ADD COLUMN version_staff_account_id integer REFERENCES "cms"."staff" (id) ON DELETE SET NULL;
    CREATE UNIQUE INDEX teachers_staff_account_idx ON "cms"."teachers" (staff_account_id);
    CREATE INDEX _teachers_v_version_staff_account_idx ON "cms"."_teachers_v" (version_staff_account_id);
    CREATE TABLE "cms"."teacher_introductions" (
      teacher_id integer NOT NULL REFERENCES "cms"."teachers" (id) ON DELETE CASCADE,
      staff_id integer NOT NULL REFERENCES "cms"."staff" (id) ON DELETE CASCADE,
      introduction varchar NOT NULL,
      revision integer NOT NULL DEFAULT 1,
      PRIMARY KEY (teacher_id, staff_id)
    );
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    LOCK TABLE "cms"."teachers", "cms"."_teachers_v", "cms"."teacher_introductions" IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM "cms"."teacher_introductions")
        OR EXISTS (SELECT 1 FROM "cms"."teachers" WHERE staff_account_id IS NOT NULL)
        OR EXISTS (SELECT 1 FROM "cms"."_teachers_v" WHERE version_staff_account_id IS NOT NULL) THEN
        RAISE EXCEPTION 'teacher introduction down-migration blocked: links or introductions exist';
      END IF;
    END $$;
    DROP TABLE "cms"."teacher_introductions";
    ALTER TABLE "cms"."_teachers_v" DROP COLUMN version_staff_account_id;
    ALTER TABLE "cms"."teachers" DROP COLUMN staff_account_id;
  `)
}
