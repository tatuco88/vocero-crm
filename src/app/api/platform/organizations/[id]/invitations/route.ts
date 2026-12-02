import { apiError } from "@/lib/api";
import { requireInstanceAdmin } from "@/server/auth/plataforma";
import {
  cancelarInvitacionDeDuenio,
  volverAEmitirInvitacion,
} from "@/server/auth/organizaciones";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store, private" };

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireInstanceAdmin();
  if (!admin.ok) return admin.response;
  const { id } = await context.params;
  const result = await volverAEmitirInvitacion(id);
  if (result.error === "not_found") {
    return apiError(404, "not_found", "Organización no encontrada");
  }
  if (result.error === "invitation_not_found") {
    return apiError(409, "invitation_not_found", "No hay una invitación de propietario que volver a emitir");
  }
  if (result.error === "already_accepted") {
    return apiError(409, "already_accepted", "El propietario ya aceptó la invitación");
  }
  if (result.error === "organization_suspended") {
    return apiError(409, "organization_suspended", "Reactiva la organización antes de emitir una invitación");
  }
  return Response.json(result, { headers: noStore });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireInstanceAdmin();
  if (!admin.ok) return admin.response;
  const { id } = await context.params;
  const canceled = await cancelarInvitacionDeDuenio(id);
  return Response.json({ canceled }, { headers: noStore });
}
