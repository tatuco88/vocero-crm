CREATE TABLE "instance_admin" (
	"user_id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "instance_admin" ADD CONSTRAINT "instance_admin_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization" ADD CONSTRAINT "organization_status_check" CHECK ("organization"."status" in ('active', 'suspended'));
--> statement-breakpoint
-- Solo se promueve al propietario si hay exactamente un owner identificable en `principal`.
INSERT INTO "instance_admin" ("user_id")
SELECT m."user_id"
FROM "member" m
INNER JOIN "organization" o ON o."id" = m."organization_id"
WHERE o."slug" = 'principal'
  AND m."role" = 'owner'
  AND 1 = (
    SELECT count(*)
    FROM "member" m2
    INNER JOIN "organization" o2 ON o2."id" = m2."organization_id"
    WHERE o2."slug" = 'principal'
      AND m2."role" = 'owner'
  )
ON CONFLICT DO NOTHING;
