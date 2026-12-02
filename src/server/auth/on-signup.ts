import { and, count, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { HORAS_REACTIVACION_NUEVAS } from "@/server/inbox/reactivacion";

/** Etapas sembradas del pipeline (US2). */
const SEED_STAGES: { name: string; kind: "open" | "won" | "lost" }[] = [
  { name: "Nuevo", kind: "open" },
  { name: "En conversación", kind: "open" },
  { name: "Interesado", kind: "open" },
  { name: "Cliente", kind: "won" },
  { name: "Perdido", kind: "lost" },
];

export function etapasIniciales(organizationId: string) {
  return SEED_STAGES.map((stage, position) => ({
    id: newId("stage"),
    organizationId,
    name: stage.name,
    position,
    kind: stage.kind,
  }));
}

export function perfilInicial(organizationId: string) {
  return {
    id: newId("agentProfile"),
    organizationId,
    reactivateAfterHours: HORAS_REACTIVACION_NUEVAS,
  };
}

/**
 * Primer registro de la instancia: crea la organización, deja al usuario como
 * propietario y siembra pipeline + perfil del agente.
 *
 * Solo actúa si NO existe ninguna organización (las cuentas de equipo las crea
 * el propietario y reciben su membresía explícita). Un advisory lock evita que
 * dos registros simultáneos en instancia vacía creen dos organizaciones.
 */
export async function onUserCreated(userId: string, userName: string) {
  const db = getDb();
  await db.transaction(async (tx) => {
    // Lock transaccional de "primer arranque" (clave arbitraria fija):
    // dos registros simultáneos en instancia vacía → solo uno crea la org.
    await tx.execute(sql`select pg_advisory_xact_lock(874201)`);
    const [orgs] = await tx
      .select({ n: count() })
      .from(schema.organization);
    if ((orgs?.n ?? 0) > 0) return;

    const orgId = newId("organization");
    await tx.insert(schema.organization).values({
      id: orgId,
      name: userName ? `Negocio de ${userName}` : "Mi negocio",
      slug: "principal",
    });
    await tx.insert(schema.member).values({
      id: newId("member"),
      organizationId: orgId,
      userId,
      role: "owner",
    });
    // El primer propietario administra la instalación además de su negocio.
    // Este rol de plataforma no concede membresía en futuros clientes.
    await tx.insert(schema.instanceAdmin).values({ userId });
    await tx.insert(schema.pipelineStage).values(etapasIniciales(orgId));
    // 076: un negocio NUEVO nace con la IA que vuelve sola a las 24 h sin
    // respuesta del equipo; el de una instalación que actualiza, en «nunca».
    await tx.insert(schema.agentProfile).values(perfilInicial(orgId));
  });
}

/** Organización inicial de un usuario; Better Auth la guarda en la sesión. */
export async function resolveActiveOrganizationId(
  userId: string
): Promise<string | null> {
  return (await resolveMembership(userId))?.organizationId ?? null;
}

export async function resolveMembership(
  userId: string,
  organizationId?: string
): Promise<{ organizationId: string; role: string } | null> {
  const db = getDb();
  const conditions = [eq(schema.member.userId, userId), eq(schema.organization.status, "active")];
  if (organizationId) conditions.push(eq(schema.member.organizationId, organizationId));
  const rows = await db
    .select({
      organizationId: schema.member.organizationId,
      role: schema.member.role,
    })
    .from(schema.member)
    .innerJoin(
      schema.organization,
      eq(schema.organization.id, schema.member.organizationId)
    )
    .where(and(...conditions))
    .limit(1);
  return rows[0] ?? null;
}
