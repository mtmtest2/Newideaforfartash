import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_classes_language" AS ENUM('en', 'de', 'fr', 'ar', 'tr');
  CREATE TYPE "cms"."enum_classes_level" AS ENUM('A1', 'A2', 'B1', 'B2', 'C1', 'C2');
  CREATE TYPE "cms"."enum_classes_mode" AS ENUM('online', 'in-person');
  CREATE TYPE "cms"."enum_classes_status" AS ENUM('active', 'paused', 'archived');
  CREATE TYPE "cms"."enum_classes_color" AS ENUM('lime', 'navy', 'sky', 'rose', 'amber');
  CREATE TYPE "cms"."enum_class_sessions_status" AS ENUM('scheduled', 'cancelled');
  CREATE TYPE "cms"."enum_class_sessions_kind" AS ENUM('regular', 'makeup', 'extra');
  CREATE TABLE "cms"."classes_slots" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"weekday" numeric NOT NULL,
  	"start" varchar NOT NULL,
  	"minutes" numeric NOT NULL
  );
  
  CREATE TABLE "cms"."classes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"language" "cms"."enum_classes_language" NOT NULL,
  	"level" "cms"."enum_classes_level" NOT NULL,
  	"teacher_id" integer NOT NULL,
  	"capacity" numeric DEFAULT 8 NOT NULL,
  	"mode" "cms"."enum_classes_mode" DEFAULT 'online' NOT NULL,
  	"room" varchar,
  	"meeting_url" varchar,
  	"start_date" varchar NOT NULL,
  	"end_date" varchar NOT NULL,
  	"status" "cms"."enum_classes_status" DEFAULT 'active' NOT NULL,
  	"color" "cms"."enum_classes_color" DEFAULT 'lime',
  	"notes" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."classes_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"members_id" integer
  );
  
  CREATE TABLE "cms"."class_sessions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"class_id" integer NOT NULL,
  	"starts_at" timestamp(3) with time zone NOT NULL,
  	"ends_at" timestamp(3) with time zone NOT NULL,
  	"status" "cms"."enum_class_sessions_status" DEFAULT 'scheduled' NOT NULL,
  	"kind" "cms"."enum_class_sessions_kind" DEFAULT 'regular' NOT NULL,
  	"makeup_for_id" integer,
  	"makeup_id" integer,
  	"cancel_reason" varchar,
  	"cancelled_by" varchar,
  	"cancelled_at" timestamp(3) with time zone,
  	"moved_from" timestamp(3) with time zone,
  	"topic" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "classes_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "class_sessions_id" integer;
  ALTER TABLE "cms"."classes_slots" ADD CONSTRAINT "classes_slots_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."classes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."classes" ADD CONSTRAINT "classes_teacher_id_staff_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "cms"."staff"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."classes_rels" ADD CONSTRAINT "classes_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "cms"."classes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."classes_rels" ADD CONSTRAINT "classes_rels_members_fk" FOREIGN KEY ("members_id") REFERENCES "cms"."members"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."class_sessions" ADD CONSTRAINT "class_sessions_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "cms"."classes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."class_sessions" ADD CONSTRAINT "class_sessions_makeup_for_id_class_sessions_id_fk" FOREIGN KEY ("makeup_for_id") REFERENCES "cms"."class_sessions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."class_sessions" ADD CONSTRAINT "class_sessions_makeup_id_class_sessions_id_fk" FOREIGN KEY ("makeup_id") REFERENCES "cms"."class_sessions"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "classes_slots_order_idx" ON "cms"."classes_slots" USING btree ("_order");
  CREATE INDEX "classes_slots_parent_id_idx" ON "cms"."classes_slots" USING btree ("_parent_id");
  CREATE INDEX "classes_teacher_idx" ON "cms"."classes" USING btree ("teacher_id");
  CREATE INDEX "classes_status_idx" ON "cms"."classes" USING btree ("status");
  CREATE INDEX "classes_updated_at_idx" ON "cms"."classes" USING btree ("updated_at");
  CREATE INDEX "classes_created_at_idx" ON "cms"."classes" USING btree ("created_at");
  CREATE INDEX "classes_rels_order_idx" ON "cms"."classes_rels" USING btree ("order");
  CREATE INDEX "classes_rels_parent_idx" ON "cms"."classes_rels" USING btree ("parent_id");
  CREATE INDEX "classes_rels_path_idx" ON "cms"."classes_rels" USING btree ("path");
  CREATE INDEX "classes_rels_members_id_idx" ON "cms"."classes_rels" USING btree ("members_id");
  CREATE INDEX "class_sessions_class_idx" ON "cms"."class_sessions" USING btree ("class_id");
  CREATE INDEX "class_sessions_starts_at_idx" ON "cms"."class_sessions" USING btree ("starts_at");
  CREATE INDEX "class_sessions_ends_at_idx" ON "cms"."class_sessions" USING btree ("ends_at");
  CREATE INDEX "class_sessions_status_idx" ON "cms"."class_sessions" USING btree ("status");
  CREATE INDEX "class_sessions_makeup_for_idx" ON "cms"."class_sessions" USING btree ("makeup_for_id");
  CREATE INDEX "class_sessions_makeup_idx" ON "cms"."class_sessions" USING btree ("makeup_id");
  CREATE INDEX "class_sessions_updated_at_idx" ON "cms"."class_sessions" USING btree ("updated_at");
  CREATE INDEX "class_sessions_created_at_idx" ON "cms"."class_sessions" USING btree ("created_at");
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_classes_fk" FOREIGN KEY ("classes_id") REFERENCES "cms"."classes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_class_sessions_fk" FOREIGN KEY ("class_sessions_id") REFERENCES "cms"."class_sessions"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_classes_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("classes_id");
  CREATE INDEX "payload_locked_documents_rels_class_sessions_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("class_sessions_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // rolling back would delete every class and session: refuse once there is data (restore a backup instead)
  await db.execute(sql`DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM "cms"."classes") THEN RAISE EXCEPTION 'school down-migration blocked: classes exist'; END IF; END $$;`)
  await db.execute(sql`
   ALTER TABLE "cms"."classes_slots" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."classes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."classes_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."class_sessions" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."classes_slots" CASCADE;
  DROP TABLE "cms"."classes" CASCADE;
  DROP TABLE "cms"."classes_rels" CASCADE;
  DROP TABLE "cms"."class_sessions" CASCADE;
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_classes_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_class_sessions_fk";
  
  DROP INDEX "cms"."payload_locked_documents_rels_classes_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_class_sessions_id_idx";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "classes_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "class_sessions_id";
  DROP TYPE "cms"."enum_classes_language";
  DROP TYPE "cms"."enum_classes_level";
  DROP TYPE "cms"."enum_classes_mode";
  DROP TYPE "cms"."enum_classes_status";
  DROP TYPE "cms"."enum_classes_color";
  DROP TYPE "cms"."enum_class_sessions_status";
  DROP TYPE "cms"."enum_class_sessions_kind";`)
}
