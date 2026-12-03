CREATE TABLE "tenant_rate_limit" (
	"organization_id" text NOT NULL,
	"scope" text NOT NULL,
	"tokens_milli" integer NOT NULL,
	"updated_at_ms" bigint NOT NULL,
	"last_allowed" boolean NOT NULL,
	CONSTRAINT "tenant_rate_limit_pk" PRIMARY KEY("organization_id","scope"),
	CONSTRAINT "tenant_rate_limit_tokens_check" CHECK ("tenant_rate_limit"."tokens_milli" >= 0)
);
--> statement-breakpoint
ALTER TABLE "tenant_rate_limit" ADD CONSTRAINT "tenant_rate_limit_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_org_created_idx" ON "message" USING btree ("organization_id","created_at");