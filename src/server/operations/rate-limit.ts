import { sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

export type TenantBudgetScope =
  | "bot_api"
  | "api_v1"
  | "api_v1_send"
  | "agent_simulate";

export type TenantBudgetResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

/**
 * Consume un token de un presupuesto compartido por tenant. El upsert y el
 * refill viven en una sola sentencia: dos réplicas nunca leen el mismo saldo
 * y lo consumen las dos. `scope` y `organizationId` los fija el servidor.
 */
export async function consumeTenantBudget(
  organizationId: string,
  scope: TenantBudgetScope,
  opts: { windowMs: number; max: number; nowMs?: number }
): Promise<TenantBudgetResult> {
  if (!organizationId) throw new Error("Presupuesto sin organización");
  if (!Number.isInteger(opts.windowMs) || opts.windowMs <= 0) {
    throw new Error("Ventana de presupuesto inválida");
  }
  if (!Number.isInteger(opts.max) || opts.max < 1 || opts.max > 1_000_000) {
    throw new Error("Capacidad de presupuesto inválida");
  }

  const capacityMilli = opts.max * 1000;
  const nowMs = opts.nowMs ?? Date.now();
  const refill = sql`LEAST(
    ${capacityMilli},
    ${schema.tenantRateLimit.tokensMilli} +
      GREATEST(0, (${nowMs}::bigint - ${schema.tenantRateLimit.updatedAtMs}) * ${capacityMilli} / ${opts.windowMs})
  )`;
  const [row] = await getDb()
    .insert(schema.tenantRateLimit)
    .values({
      organizationId,
      scope,
      tokensMilli: capacityMilli - 1000,
      updatedAtMs: nowMs,
      lastAllowed: true,
    })
    .onConflictDoUpdate({
      target: [schema.tenantRateLimit.organizationId, schema.tenantRateLimit.scope],
      set: {
        tokensMilli: sql`CASE WHEN ${refill} >= 1000 THEN (${refill} - 1000)::integer ELSE ${refill}::integer END`,
        updatedAtMs: sql`GREATEST(${schema.tenantRateLimit.updatedAtMs}, ${nowMs})`,
        lastAllowed: sql<boolean>`${refill} >= 1000`,
      },
    })
    .returning({
      tokensMilli: schema.tenantRateLimit.tokensMilli,
      allowed: schema.tenantRateLimit.lastAllowed,
    });

  if (!row) throw new Error("PostgreSQL no devolvió el presupuesto actualizado");
  const retryAfterSeconds = row.allowed
    ? 0
    : Math.max(1, Math.ceil(
        ((1000 - row.tokensMilli) * opts.windowMs) / capacityMilli
      ));
  return {
    allowed: row.allowed,
    remaining: Math.floor(row.tokensMilli / 1000),
    retryAfterSeconds,
  };
}
