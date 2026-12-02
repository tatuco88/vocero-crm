import { count, eq } from "drizzle-orm";
import { hashInvitationToken } from "@/server/auth/organizaciones";
import { getDb, schema } from "@/lib/db";
import { invitacionAceptable } from "@/server/auth/politica-organizaciones";

/**
 * Registro público cerrado tras la primera organización (FR-060), salvo la
 * variable de escape ALLOW_SIGNUP=true. Las cuentas de equipo las crea el
 * propietario (bypass interno del gate).
 */
export async function isPublicSignupAllowed(
  invitationToken?: string,
  email?: string
): Promise<boolean> {
  if (process.env.ALLOW_SIGNUP === "true") return true;
  const db = getDb();
  const rows = await db.select({ n: count() }).from(schema.organization);
  if ((rows[0]?.n ?? 0) === 0) return true;
  if (!invitationToken || !email) return false;

  const [invitation] = await db
    .select({
      email: schema.invitation.email,
      status: schema.invitation.status,
      expiresAt: schema.invitation.expiresAt,
      organizationStatus: schema.organization.status,
    })
    .from(schema.invitation)
    .innerJoin(
      schema.organization,
      eq(schema.organization.id, schema.invitation.organizationId)
    )
    .where(eq(schema.invitation.activationTokenHash, hashInvitationToken(invitationToken)))
    .limit(1);
  return Boolean(invitation && invitacionAceptable(invitation, email));
}
