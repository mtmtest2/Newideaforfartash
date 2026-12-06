import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TYPE "cms"."enum_service_requests_kind" AS ENUM ('placement', 'consultation', 'ticket');
    CREATE TYPE "cms"."enum_service_requests_status" AS ENUM ('open', 'answered', 'closed');
    CREATE TABLE "cms"."service_requests" (
      "id" serial PRIMARY KEY,
      "request_key" varchar NOT NULL UNIQUE,
      "kind" "cms"."enum_service_requests_kind" NOT NULL,
      "status" "cms"."enum_service_requests_status" DEFAULT 'open' NOT NULL,
      "member_id" integer REFERENCES "cms"."members" ("id") ON DELETE SET NULL,
      "contact_name" varchar,
      "phone" varchar,
      "email" varchar,
      "language" varchar,
      "contact_time" varchar,
      "department" varchar,
      "subject" varchar,
      "message" varchar,
      "reply" varchar,
      "revision" numeric DEFAULT 1 NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
    );
    CREATE INDEX "service_requests_member_idx" ON "cms"."service_requests" ("member_id", "created_at");
    CREATE INDEX "service_requests_status_idx" ON "cms"."service_requests" ("status", "created_at");
    CREATE INDEX "service_requests_created_at_idx" ON "cms"."service_requests" ("created_at");
    CREATE INDEX "service_requests_updated_at_idx" ON "cms"."service_requests" ("updated_at");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    LOCK TABLE "cms"."service_requests" IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM "cms"."service_requests") THEN
        RAISE EXCEPTION 'service requests down-migration blocked: requests exist';
      END IF;
    END $$;
    DROP TABLE "cms"."service_requests";
    DROP TYPE "cms"."enum_service_requests_status";
    DROP TYPE "cms"."enum_service_requests_kind";
  `)
}
