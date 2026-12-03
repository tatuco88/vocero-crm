import { apiError } from "@/lib/api";
import { requireInstanceAdmin } from "@/server/auth/plataforma";
import {
  operationsForPlatform,
  operationsWindow,
} from "@/server/operations/metrics";
import { alertasRuntime, runtimeOperations } from "@/server/operations/runtime";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store, private" };

export async function GET(req: Request) {
  const admin = await requireInstanceAdmin();
  if (!admin.ok) return admin.response;
  const window = operationsWindow(new URL(req.url).searchParams.get("window"));
  if (!window) return apiError(422, "invalid_window", "La ventana debe ser 24h, 7d o 30d");
  try {
    const [operations, runtime] = await Promise.all([
      operationsForPlatform(window),
      runtimeOperations(),
    ]);
    return Response.json(
      { ...operations, runtime, alerts: alertasRuntime(runtime) },
      { headers: noStore }
    );
  } catch {
    return apiError(503, "operations_unavailable", "No se pudo leer el estado operativo de la instalación");
  }
}
