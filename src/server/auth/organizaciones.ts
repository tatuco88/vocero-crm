import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { getEnv } from "@/lib/env";
import { etapasIniciales, perfilInicial } from "@/server/auth/on-signup";
import { invitacionAceptable } from "@/server/auth/politica-organizaciones";

const INVITATION_TTL_MS = 48 * 60 * 60 * 1000;

export class InvitacionPendienteError extends Error {
  constructor() {
    super("Ya existe una invitación de propietario pendiente para este correo.");
    this.name = "InvitacionPendienteError";
  }
}

function tokenDeInvitacion(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function slugBase(name: string): string {
  const normalizado = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return normalizado || "negocio";
}

function activationUrl(token: string): string {
  const url = new URL("/invitaciones", getEnv().APP_BASE_URL);
  // El fragmento no viaja al servidor en la petición GET ni aparece en sus
  // access logs. La pantalla lo envía por POST solo para validar/aceptar.
  url.hash = `token=${token}`;
  return url.toString();
}

export async function consultarInvitacion(token: string) {
  const [invitation] = await getDb()
    .select({
      invitationId: schema.invitation.id,
      email: schema.invitation.email,
      expiresAt: schema.invitation.expiresAt,
      status: schema.invitation.status,
      organizationName: schema.organization.name,
      organizationStatus: schema.organization.status,
    })
    .from(schema.invitation)
    .innerJoin(
      schema.organization,
      eq(schema.organization.id, schema.invitation.organizationId)
    )
    .where(eq(schema.invitation.activationTokenHash, hashInvitationToken(token)))
    .limit(1);
  if (
    !invitation ||
    !invitacionAceptable(invitation, invitation.email)
  ) {
    return null;
  }
  return {
    invitationId: invitation.invitationId,
    email: invitation.email,
    expiresAt: invitation.expiresAt.toISOString(),
    organizationName: invitation.organizationName,
  };
}

export async function listarOrganizacionesDePlataforma() {
  const db = getDb();
  const organizations = await db
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      status: schema.organization.status,
      createdAt: schema.organization.createdAt,
    })
    .from(schema.organization)
    .orderBy(schema.organization.createdAt);
  const owners = await db
    .select({
      organizationId: schema.member.organizationId,
      email: schema.user.email,
    })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.user.id, schema.member.userId))
    .where(eq(schema.member.role, "owner"));
  const invitations = await db
    .select({
      organizationId: schema.invitation.organizationId,
      email: schema.invitation.email,
      status: schema.invitation.status,
      expiresAt: schema.invitation.expiresAt,
    })
    .from(schema.invitation)
    .where(eq(schema.invitation.role, "owner"))
    .orderBy(desc(schema.invitation.expiresAt));

  return organizations.map((organization) => ({
    ...organization,
    ownerEmail: owners.find((owner) => owner.organizationId === organization.id)?.email ?? null,
    invitation:
      invitations.find((invitation) => invitation.organizationId === organization.id) ??
      null,
  }));
}

export async function crearOrganizacionConInvitacion(params: {
  name: string;
  ownerEmail: string;
  inviterId: string;
}) {
  const db = getDb();
  const name = params.name.trim();
  const ownerEmail = params.ownerEmail.trim().toLowerCase();
  const organizationId = newId("organization");
  const token = tokenDeInvitacion();
  const invitationId = newId("invitation");
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
  const slug = `${slugBase(name)}-${randomBytes(3).toString("hex")}`;

  await db.transaction(async (tx) => {
    // Serializar altas evita que dos envíos simultáneos creen organizaciones
    // duplicadas para el mismo correo de propietario.
    await tx.execute(sql`select pg_advisory_xact_lock(874202)`);
    const [existingInvitation] = await tx
      .select({ id: schema.invitation.id })
      .from(schema.invitation)
      .innerJoin(
        schema.organization,
        eq(schema.organization.id, schema.invitation.organizationId)
      )
      .where(
        and(
          eq(schema.invitation.role, "owner"),
          eq(schema.invitation.status, "pending"),
          sql`lower(${schema.invitation.email}) = ${ownerEmail}`,
          gt(schema.invitation.expiresAt, new Date()),
          eq(schema.organization.status, "active")
        )
      )
      .limit(1);
    if (existingInvitation) throw new InvitacionPendienteError();

    await tx.insert(schema.organization).values({
      id: organizationId,
      name,
      slug,
      status: "active",
    });
    await tx.insert(schema.pipelineStage).values(etapasIniciales(organizationId));
    await tx.insert(schema.agentProfile).values(perfilInicial(organizationId));
    await tx.insert(schema.invitation).values({
      id: invitationId,
      activationTokenHash: hashInvitationToken(token),
      organizationId,
      email: ownerEmail,
      role: "owner",
      status: "pending",
      expiresAt,
      inviterId: params.inviterId,
    });
  });

  return {
    organization: { id: organizationId, name, status: "active" as const },
    invitation: { email: ownerEmail, expiresAt: expiresAt.toISOString() },
    activationUrl: activationUrl(token),
  };
}

export async function volverAEmitirInvitacion(organizationId: string) {
  const db = getDb();
  const [organization] = await db
    .select({ id: schema.organization.id, status: schema.organization.status })
    .from(schema.organization)
    .where(eq(schema.organization.id, organizationId))
    .limit(1);
  if (!organization) return { error: "not_found" as const };
  if (organization.status !== "active") return { error: "organization_suspended" as const };

  const [previous] = await db
    .select({
      id: schema.invitation.id,
      email: schema.invitation.email,
      status: schema.invitation.status,
      inviterId: schema.invitation.inviterId,
    })
    .from(schema.invitation)
    .where(
      and(
        eq(schema.invitation.organizationId, organizationId),
        eq(schema.invitation.role, "owner")
      )
    )
    .orderBy(desc(schema.invitation.expiresAt))
    .limit(1);
  if (!previous) return { error: "invitation_not_found" as const };
  if (previous.status === "accepted") return { error: "already_accepted" as const };

  const token = tokenDeInvitacion();
  const invitationId = newId("invitation");
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
  await db.transaction(async (tx) => {
    await tx
      .update(schema.invitation)
      .set({ status: "canceled" })
      .where(
        and(
          eq(schema.invitation.organizationId, organizationId),
          eq(schema.invitation.role, "owner"),
          eq(schema.invitation.status, "pending")
        )
      );
    await tx.insert(schema.invitation).values({
      id: invitationId,
      activationTokenHash: hashInvitationToken(token),
      organizationId,
      email: previous.email,
      role: "owner",
      status: "pending",
      expiresAt,
      inviterId: previous.inviterId,
    });
  });

  return {
    invitation: { email: previous.email, expiresAt: expiresAt.toISOString() },
    activationUrl: activationUrl(token),
  };
}

export async function cancelarInvitacionDeDuenio(organizationId: string) {
  const rows = await getDb()
    .update(schema.invitation)
    .set({ status: "canceled" })
    .where(
      and(
        eq(schema.invitation.organizationId, organizationId),
        eq(schema.invitation.role, "owner"),
        eq(schema.invitation.status, "pending")
      )
    )
    .returning({ id: schema.invitation.id });
  return rows.length;
}

export async function cambiarEstadoOrganizacion(
  organizationId: string,
  status: "active" | "suspended"
): Promise<boolean> {
  const rows = await getDb()
    .update(schema.organization)
    .set({ status })
    .where(eq(schema.organization.id, organizationId))
    .returning({ id: schema.organization.id });
  return rows.length === 1;
}
