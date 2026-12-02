import { conSesion } from "@/server/http/compartido";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { urlSaludCerebro } from "@/server/brains/config";
import { isAiConfiguredFor } from "@/lib/ai/provider";
import { isBotKeyConfigured } from "@/server/bot/auth";
import {
  botLastSeenAt,
  computeBrainStatus,
  getBrainHealth,
} from "@/server/bot/status";
import { estadoDelDespacho } from "@/server/dispatch/estado";
import { puedeUsarCerebroGlobal } from "@/server/auth/politica-organizaciones";


/**
 * «Quién responde a tus clientes»: el cerebro conectado, el despacho (021), el
 * interruptor y los avisos `sin_cerebro` y `apagado` (036). Ver
 * `server/bot/status.ts`.
 */
export const GET = conSesion(async (session) => {
  const db = getDb();
  const [rows, organization, health, aiConfigured, dispatch] = await Promise.all([
    db
      .select({ enabled: schema.agentProfile.enabled })
      .from(schema.agentProfile)
      .where(scoped(schema.agentProfile.organizationId, session.organizationId))
      .limit(1),
    db
      .select({ slug: schema.organization.slug })
      .from(schema.organization)
      .where(scoped(schema.organization.id, session.organizationId))
      .limit(1),
    getBrainHealth(urlSaludCerebro() ?? undefined),
    isAiConfiguredFor(session.organizationId),
    estadoDelDespacho(session.organizationId),
  ]);
  const status = computeBrainStatus({
    aiConfigured,
    agentEnabled: rows[0]?.enabled ?? false,
    // Hasta la fase 3, la llave, el destino y el health global pertenecen
    // únicamente a `principal`; no se muestran como disponibles a otro tenant.
    botKeyConfigured: puedeUsarCerebroGlobal(organization[0]?.slug) && isBotKeyConfigured(),
    lastSeenAt: puedeUsarCerebroGlobal(organization[0]?.slug) ? botLastSeenAt() : null,
    health: puedeUsarCerebroGlobal(organization[0]?.slug) ? health : null,
    dispatch,
    now: new Date(),
  });
  return Response.json(status, { headers: { "cache-control": "no-store" } });
});
