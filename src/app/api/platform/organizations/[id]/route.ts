import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { requireInstanceAdmin } from "@/server/auth/plataforma";
import { cambiarEstadoOrganizacion } from "@/server/auth/organizaciones";

export const dynamic = "force-dynamic";

const schemaEstado = z.object({ status: z.enum(["active", "suspended"]) });

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireInstanceAdmin();
  if (!admin.ok) return admin.response;
  const body = await parseBody(req, schemaEstado);
  if (!body.ok) return body.response;
  const { id } = await context.params;
  const updated = await cambiarEstadoOrganizacion(id, body.data.status);
  if (!updated) return apiError(404, "not_found", "Organización no encontrada");
  return Response.json({ id, status: body.data.status }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
