import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TYPE "cms"."enum_testimonials_status" AS ENUM ('pending', 'published', 'rejected');
    CREATE TABLE "cms"."testimonials" (
      "id" serial PRIMARY KEY,
      "member_id" integer NOT NULL REFERENCES "cms"."members" ("id"),
      "display_name" varchar NOT NULL,
      "text" varchar NOT NULL,
      "rating" numeric NOT NULL CHECK ("rating" IN (1, 2, 3, 4, 5)),
      "status" "cms"."enum_testimonials_status" DEFAULT 'pending' NOT NULL,
      "revision" numeric DEFAULT 1 NOT NULL,
      "reviewed_by_id" integer REFERENCES "cms"."staff" ("id") ON DELETE SET NULL,
      "reviewed_at" timestamp(3) with time zone,
      "rejection_reason" varchar,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE UNIQUE INDEX "testimonials_member_idx" ON "cms"."testimonials" ("member_id");
    CREATE INDEX "testimonials_status_idx" ON "cms"."testimonials" ("status", "reviewed_at");
    CREATE INDEX "testimonials_updated_at_idx" ON "cms"."testimonials" ("updated_at");
    CREATE INDEX "testimonials_created_at_idx" ON "cms"."testimonials" ("created_at");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    LOCK TABLE "cms"."testimonials" IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM "cms"."testimonials") THEN
        RAISE EXCEPTION 'testimonials down-migration blocked: testimonials exist';
      END IF;
    END $$;
    DROP TABLE "cms"."testimonials";
    DROP TYPE "cms"."enum_testimonials_status";
  `)
}
