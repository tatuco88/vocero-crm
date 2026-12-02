import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { apiError } from "@/lib/api";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { getDb, schema } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await leerSesion(await headers());
  if (!session) return apiError(401, "unauthorized", "No autenticado");
  const organizations = await getDb()
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      status: schema.organization.status,
      role: schema.member.role,
    })
    .from(schema.member)
    .innerJoin(
      schema.organization,
      eq(schema.organization.id, schema.member.organizationId)
    )
    .where(eq(schema.member.userId, session.user.id));
  return Response.json(
    {
      activeOrganizationId: session.session.activeOrganizationId ?? null,
      organizations,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
