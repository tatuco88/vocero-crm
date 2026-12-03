import { canConfigure } from "@/lib/auth/roles";
import { apiError, withAuth } from "@/lib/api";
import {
  operationsForTenant,
  operationsWindow,
} from "@/server/operations/metrics";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store, private" };

export const GET = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) {
    return apiError(403, "forbidden", "Solo owner o admin pueden ver la operación del negocio");
  }
  const window = operationsWindow(new URL(req.url).searchParams.get("window"));
  if (!window) return apiError(422, "invalid_window", "La ventana debe ser 24h, 7d o 30d");
  try {
    return Response.json(
      await operationsForTenant(session.organizationId, window),
      { headers: noStore }
    );
  } catch {
    return apiError(503, "operations_unavailable", "No se pudieron leer las métricas operativas");
  }
});
