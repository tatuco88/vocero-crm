DROP INDEX "conversation_org_contact_real_uq";--> statement-breakpoint
DROP INDEX "meta_credentials_org_uq";--> statement-breakpoint
DROP INDEX "template_org_name_lang_uq";--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "phone_number_id" text;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "phone_number" text;--> statement-breakpoint
ALTER TABLE "template" ADD COLUMN "account_id" text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
-- La instancia anterior admitía una sola línea por organización: preservarla
-- en todos los chats existentes antes de abrir la cardinalidad.
UPDATE "conversation" AS c
SET "phone_number_id" = mc."phone_number_id",
    "phone_number" = mc."display_phone_number"
FROM "meta_credentials" AS mc
WHERE c."organization_id" = mc."organization_id"
  AND c."channel" = 'whatsapp'
  AND c."phone_number_id" IS NULL;--> statement-breakpoint
-- Las plantillas existentes viven en la cuenta conectada antes de esta fase.
UPDATE "template" AS t
SET "account_id" = COALESCE(NULLIF(mc."messaging_account_id", ''), mc."waba_id")
FROM "meta_credentials" AS mc
WHERE t."organization_id" = mc."organization_id";--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_org_contact_wa_line_uq" ON "conversation" USING btree ("organization_id","contact_id","phone_number_id") WHERE "conversation"."is_test" = false and "conversation"."channel" = 'whatsapp' and "conversation"."phone_number_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_org_contact_wa_unassigned_uq" ON "conversation" USING btree ("organization_id","contact_id") WHERE "conversation"."is_test" = false and "conversation"."channel" = 'whatsapp' and "conversation"."phone_number_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_org_contact_other_uq" ON "conversation" USING btree ("organization_id","contact_id") WHERE "conversation"."is_test" = false and "conversation"."channel" <> 'whatsapp';--> statement-breakpoint
CREATE INDEX "conversation_org_phone_idx" ON "conversation" USING btree ("organization_id","phone_number_id");--> statement-breakpoint
CREATE INDEX "meta_credentials_org_idx" ON "meta_credentials" USING btree ("organization_id","phone_number_id");--> statement-breakpoint
CREATE UNIQUE INDEX "template_org_account_name_lang_uq" ON "template" USING btree ("organization_id","account_id","name","language");
