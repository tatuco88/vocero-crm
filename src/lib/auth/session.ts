import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { resolveMembership } from "@/server/auth/on-signup";
import { accesoDeTenant } from "@/server/auth/politica-organizaciones";

export type SessionContext = {
  userId: string;
  organizationId: string;
  role: string;
};

export class UnauthorizedError extends Error {
  constructor(message = "No autenticado") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class OrganizationSuspendedError extends Error {
  constructor() {
    super("La organización está suspendida");
    this.name = "OrganizationSuspendedError";
  }
}

/**
 * Sesión + organización activa para route handlers y server components.
 * Lanza UnauthorizedError si no hay sesión u organización.
 */
export async function requireSession(): Promise<SessionContext> {
  const session = await leerSesion(await headers());
  if (!session) throw new UnauthorizedError();
  const activeOrganizationId = session.session.activeOrganizationId;
  let membership = activeOrganizationId
    ? await resolveMembership(session.user.id, activeOrganizationId)
    : null;

  // Distinguir una membresía suspendida de una revocada. Una membresía
  // revocada no cambia de tenant silenciosamente; una suspendida puede ir al
  // selector para escoger otro negocio del que aún forme parte.
  if (activeOrganizationId && !membership) {
    const [active] = await getDb()
      .select({ status: schema.organization.status })
      .from(schema.member)
      .innerJoin(
        schema.organization,
        eq(schema.organization.id, schema.member.organizationId)
      )
      .where(
        and(
          eq(schema.member.userId, session.user.id),
          eq(schema.member.organizationId, activeOrganizationId)
        )
      )
      .limit(1);
    if (accesoDeTenant(Boolean(active), active?.status) === "suspendido") {
      throw new OrganizationSuspendedError();
    }
    throw new UnauthorizedError("La membresía activa ya no está disponible");
  }

  // Sesiones creadas antes de la selección explícita pueden no tener tenant
  // activo. En ese caso se activa la primera membresía vigente, igual que al
  // iniciar sesión. El valor se persiste en la sesión del servidor.
  if (!activeOrganizationId) {
    membership = await resolveMembership(session.user.id);
    if (membership) {
      await getDb()
        .update(schema.session)
        .set({ activeOrganizationId: membership.organizationId })
        .where(eq(schema.session.id, session.session.id));
    }
  }
  if (!membership) {
    throw new UnauthorizedError("Sesión sin organización activa");
  }
  return {
    userId: session.user.id,
    organizationId: membership.organizationId,
    role: membership.role,
  };
}

/** Igual que requireSession pero devuelve null en vez de lanzar. */
export async function getSessionOrNull(): Promise<SessionContext | null> {
  try {
    return await requireSession();
  } catch (err) {
    if (err instanceof OrganizationSuspendedError) throw err;
    if (!(err instanceof UnauthorizedError)) throw err;
    return null;
  }
}
