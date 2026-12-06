import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE "cms"."class_group_settings" (
      class_id integer PRIMARY KEY REFERENCES "cms"."classes" (id),
      locked boolean NOT NULL DEFAULT false,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE "cms"."class_messages"
      ADD COLUMN edited_at timestamptz,
      ADD COLUMN deleted_by integer REFERENCES "cms"."staff" (id) ON DELETE SET NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    LOCK TABLE "cms"."class_group_settings", "cms"."class_messages" IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM "cms"."class_group_settings")
        OR EXISTS (SELECT 1 FROM "cms"."class_messages" WHERE edited_at IS NOT NULL OR deleted_by IS NOT NULL) THEN
        RAISE EXCEPTION 'class group moderation down-migration blocked: activity exists';
      END IF;
    END $$;
    ALTER TABLE "cms"."class_messages" DROP COLUMN edited_at, DROP COLUMN deleted_by;
    DROP TABLE "cms"."class_group_settings";
  `)
}
