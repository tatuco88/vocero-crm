import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { getDb, schema } from "@/lib/db";

export const dynamic = "force-dynamic";

const schemaBody = z.object({ organizationId: z.string().min(1) });

export async function POST(req: Request) {
  const session = await leerSesion(await headers());
  if (!session) return apiError(401, "unauthorized", "No autenticado");
  const body = await parseBody(req, schemaBody);
  if (!body.ok) return body.response;

  const [membership] = await getDb()
    .select({ organizationId: schema.member.organizationId })
    .from(schema.member)
    .innerJoin(
      schema.organization,
      eq(schema.organization.id, schema.member.organizationId)
    )
    .where(
      and(
        eq(schema.member.userId, session.user.id),
        eq(schema.member.organizationId, body.data.organizationId),
        eq(schema.organization.status, "active")
      )
    )
    .limit(1);
  if (!membership) return apiError(403, "forbidden", "No tienes acceso a esa organización");

  await getDb()
    .update(schema.session)
    .set({ activeOrganizationId: membership.organizationId })
    .where(
      and(
        eq(schema.session.id, session.session.id),
        eq(schema.session.userId, session.user.id)
      )
    );
  return Response.json(
    { activeOrganizationId: membership.organizationId },
    { headers: { "Cache-Control": "no-store" } }
  );
}
