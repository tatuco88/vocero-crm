import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { apiError } from "@/lib/api";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { consumeTenantBudget } from "@/server/operations/rate-limit";
import { markBotSeen } from "@/server/bot/status";
import { organizacionPorLlaveCerebro } from "@/server/brains/connection";
import { puedeUsarCerebroGlobal } from "@/server/auth/politica-organizaciones";

/**
 * Auth de `/api/bot/*`: la llave del cerebro selecciona su organización. El
 * navegador nunca manda el tenant como autoridad; cada endpoint recibe el ID
 * que devolvió esta puerta.
 */

export const BOT_API_BUDGET = { windowMs: 60_000, max: 1200 };
export const BOT_AUTH_FAILURES = { windowMs: 60_000, max: 30 };

function llaveDe(req: Request): string | null {
  const directa = req.headers.get("x-api-key");
  if (directa) return directa;
  const auth = req.headers.get("authorization");
  const match = auth ? /^Bearer\s+(.+)$/i.exec(auth.trim()) : null;
  return match?.[1] ?? null;
}

function rechazo(req: Request): Response {
  const ip = clientIp(req.headers);
  const fails = checkRateLimit(`bot-api-fail:${ip}`, BOT_AUTH_FAILURES);
  return fails.allowed
    ? apiError(401, "unauthorized", "No autorizado")
    : apiError(429, "rate_limited", "Demasiados intentos fallidos");
}

export function withBotAuth<Args extends unknown[]>(
  handler: (req: Request, organizationId: string, ...args: Args) => Promise<Response>
): (req: Request, ...args: Args) => Promise<Response> {
  return async (req, ...args) => {
    const organizationId = await organizacionPorLlaveCerebro(llaveDe(req) ?? "");
    if (!organizationId) return rechazo(req);

    // «Quién responde»: se marca tras autenticar, antes del presupuesto. Un
    // cerebro frenado por 429 sigue siendo el que contesta esa organización.
    markBotSeen(organizationId);
    let limit;
    try {
      limit = await consumeTenantBudget(organizationId, "bot_api", BOT_API_BUDGET);
    } catch {
      return apiError(503, "rate_limit_unavailable", "No se pudo validar el límite de solicitudes");
    }
    if (!limit.allowed) {
      const response = apiError(429, "rate_limited", "Demasiadas solicitudes");
      response.headers.set("Retry-After", String(limit.retryAfterSeconds));
      return response;
    }
    return handler(req, organizationId, ...args);
  };
}

/** Estado de la llave de servicio de esta organización, sin exponerla. */
export async function isBotKeyConfigured(organizationId: string): Promise<boolean> {
  const rows = await getDb()
    .select({ keyHash: schema.brainConnection.keyHash, revokedAt: schema.brainConnection.revokedAt })
    .from(schema.brainConnection)
    .where(scoped(schema.brainConnection.organizationId, organizationId))
    .limit(1);
  if (rows[0]) return Boolean(rows[0].keyHash && !rows[0].revokedAt);
  if (!puedeUsarCerebroGlobal(await slugDe(organizationId))) return false;
  const key = process.env.BOT_API_KEY;
  return Boolean(key && key.length >= 16);
}

async function slugDe(organizationId: string): Promise<string | null> {
  const [row] = await getDb()
    .select({ slug: schema.organization.slug })
    .from(schema.organization)
    .where(scoped(schema.organization.id, organizationId))
    .limit(1);
  return row?.slug ?? null;
}

/**
 * API v1/OAuth de instalación conserva su contexto legado en `principal`.
 * `/api/bot/*` ya no usa esta función: resuelve por la llave individual.
 */
let cachedOrgId: string | null = null;

export async function resolveInstanceOrg(): Promise<string | null> {
  const db = getDb();
  if (cachedOrgId) {
    const [cached] = await db
      .select({ id: schema.organization.id, slug: schema.organization.slug })
      .from(schema.organization)
      .where(and(eq(schema.organization.id, cachedOrgId), eq(schema.organization.status, "active")))
      .limit(1);
    if (cached && puedeUsarCerebroGlobal(cached.slug)) return cached.id;
    cachedOrgId = null;
  }
  const rows = await db
    .select({ id: schema.organization.id, slug: schema.organization.slug })
    .from(schema.organization)
    .where(and(eq(schema.organization.slug, "principal"), eq(schema.organization.status, "active")))
    .limit(1);
  const principal = rows.find((organization) => puedeUsarCerebroGlobal(organization.slug));
  cachedOrgId = principal?.id ?? null;
  return cachedOrgId;
}

/** Solo para tests. */
export function resetInstanceOrgCache(): void {
  cachedOrgId = null;
}
