import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { requireInstanceAdmin } from "@/server/auth/plataforma";
import {
  crearOrganizacionConInvitacion,
  InvitacionPendienteError,
  listarOrganizacionesDePlataforma,
} from "@/server/auth/organizaciones";

export const dynamic = "force-dynamic";

const schemaAlta = z.object({
  name: z.string().trim().min(2).max(120),
  ownerEmail: z.string().trim().email().max(320),
});

const noStore = { "Cache-Control": "no-store, private" };

export async function GET() {
  const admin = await requireInstanceAdmin();
  if (!admin.ok) return admin.response;
  return Response.json(
    { organizations: await listarOrganizacionesDePlataforma() },
    { headers: noStore }
  );
}

export async function POST(req: Request) {
  const admin = await requireInstanceAdmin();
  if (!admin.ok) return admin.response;
  const body = await parseBody(req, schemaAlta);
  if (!body.ok) return body.response;
  try {
    const result = await crearOrganizacionConInvitacion({
      ...body.data,
      inviterId: admin.userId,
    });
    // El enlace contiene el token secreto y solo aparece en esta respuesta.
    return Response.json(result, { status: 201, headers: noStore });
  } catch (err) {
    if (err instanceof InvitacionPendienteError) {
      return apiError(409, "invitation_exists", err.message);
    }
    const code =
      (err as { code?: string })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") {
      return apiError(409, "organization_conflict", "No se pudo crear la organización con esos datos");
    }
    console.error("[platform] no se pudo crear la organización");
    return apiError(500, "internal", "No se pudo crear la organización");
  }
}
