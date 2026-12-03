import { and, asc, eq, isNull, ne, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { scoped } from "@/lib/db/tenant";

export type Credentials = {
  id: string;
  organizationId: string;
  /** La Cuenta de WhatsApp (la del número). */
  wabaId: string;
  /** 065 — La Cuenta de mensajes (plantillas y pago), si se conoce. */
  messagingAccountId: string | null;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  status: "connected" | "reconnect_required";
  token: string;
};

export class CredentialsConflict extends Error {
  constructor(readonly code: "phone_in_use" | "account_in_use") {
    super(code === "phone_in_use"
      ? "Este número ya está conectado a otro negocio"
      : "Esta cuenta de WhatsApp ya está conectada a otro negocio");
    this.name = "CredentialsConflict";
  }
}

type Row = typeof schema.metaCredentials.$inferSelect;

function toCredentials(row: Row): Credentials {
  return {
    id: row.id,
    organizationId: row.organizationId,
    wabaId: row.wabaId,
    messagingAccountId: row.messagingAccountId,
    phoneNumberId: row.phoneNumberId,
    displayPhoneNumber: row.displayPhoneNumber,
    verifiedName: row.verifiedName,
    status: row.status,
    token: decryptSecret({
      cipher: row.tokenCipher,
      iv: row.tokenIv,
      tag: row.tokenTag,
    }),
  };
}

/** Resuelve la conexión por phone_number_id (enrutamiento del webhook). */
export async function getCredentialsByPhoneNumberId(
  phoneNumberId: string
): Promise<Credentials | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.metaCredentials)
    .where(eq(schema.metaCredentials.phoneNumberId, phoneNumberId))
    .limit(1);
  return rows[0] ? toCredentials(rows[0]) : null;
}

export async function getCredentialsById(
  organizationId: string,
  connectionId: string
): Promise<Credentials | null> {
  const [row] = await getDb()
    .select()
    .from(schema.metaCredentials)
    .where(scoped(schema.metaCredentials.organizationId, organizationId, eq(schema.metaCredentials.id, connectionId)))
    .limit(1);
  return row ? toCredentials(row) : null;
}

export async function getCredentialsByPhoneNumberIdAndOrg(
  organizationId: string,
  phoneNumberId: string
): Promise<Credentials | null> {
  const [row] = await getDb()
    .select()
    .from(schema.metaCredentials)
    .where(scoped(
      schema.metaCredentials.organizationId,
      organizationId,
      eq(schema.metaCredentials.phoneNumberId, phoneNumberId)
    ))
    .limit(1);
  return row ? toCredentials(row) : null;
}

/** Credenciales de la conversación; una fila antigua sin línea solo tiene fallback si es inequívoca. */
export async function getCredentialsForConversation(
  organizationId: string,
  phoneNumberId: string | null | undefined
): Promise<Credentials | null> {
  if (phoneNumberId) {
    return getCredentialsByPhoneNumberIdAndOrg(organizationId, phoneNumberId);
  }
  return getCredentialsByOrg(organizationId);
}

/** Resuelve la línea dueña de un media id de Graph ya guardado en un mensaje. */
export async function getCredentialsByMediaId(
  organizationId: string,
  waMediaId: string
): Promise<Credentials | null> {
  const [row] = await getDb()
    .select({ phoneNumberId: schema.conversation.phoneNumberId })
    .from(schema.mediaAsset)
    .innerJoin(
      schema.message,
      and(
        eq(schema.message.mediaAssetId, schema.mediaAsset.id),
        eq(schema.message.organizationId, schema.mediaAsset.organizationId)
      )
    )
    .innerJoin(
      schema.conversation,
      and(
        eq(schema.conversation.id, schema.message.conversationId),
        eq(schema.conversation.organizationId, schema.message.organizationId)
      )
    )
    .where(scoped(
      schema.mediaAsset.organizationId,
      organizationId,
      eq(schema.mediaAsset.waMediaId, waMediaId),
      eq(schema.conversation.channel, "whatsapp")
    ))
    .limit(1);
  return row ? getCredentialsForConversation(organizationId, row.phoneNumberId) : null;
}

export async function listCredentialsByOrg(organizationId: string): Promise<Credentials[]> {
  const rows = await getDb()
    .select()
    .from(schema.metaCredentials)
    .where(scoped(schema.metaCredentials.organizationId, organizationId))
    .orderBy(asc(schema.metaCredentials.createdAt), asc(schema.metaCredentials.phoneNumberId));
  return rows.map(toCredentials);
}

export async function getCredentialsByAccountId(
  organizationId: string,
  accountId: string
): Promise<Credentials | null> {
  const rows = await getDb()
    .select()
    .from(schema.metaCredentials)
    .where(scoped(
      schema.metaCredentials.organizationId,
      organizationId,
      or(
        eq(schema.metaCredentials.wabaId, accountId),
        eq(schema.metaCredentials.messagingAccountId, accountId)
      )
    ))
    .orderBy(asc(schema.metaCredentials.createdAt), asc(schema.metaCredentials.phoneNumberId));
  const matching = rows.filter((row) =>
    (row.messagingAccountId || row.wabaId) === accountId
  );
  const selected = matching.find((row) => row.status === "connected") ?? matching[0];
  return selected ? toCredentials(selected) : null;
}

/**
 * La cuenta donde viven las plantillas: la de mensajes si se conoce (065);
 * si no, la de WhatsApp, como antes del split de 2026.
 */
export function cuentaDePlantillas(
  creds: Pick<Credentials, "wabaId" | "messagingAccountId">
): string {
  return creds.messagingAccountId || creds.wabaId;
}

/**
 * Resuelve la conexión por el `entry.id` de un evento a nivel cuenta (ej.
 * plantillas). 065: puede venir de la Cuenta de WhatsApp o de la de mensajes.
 */
export async function getCredentialsByWabaId(
  wabaId: string
): Promise<Credentials | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.metaCredentials)
    .where(
      or(
        eq(schema.metaCredentials.wabaId, wabaId),
        eq(schema.metaCredentials.messagingAccountId, wabaId)
      )
    )
    .orderBy(asc(schema.metaCredentials.createdAt), asc(schema.metaCredentials.phoneNumberId));
  const organizations = new Set(rows.map((row) => row.organizationId));
  if (organizations.size !== 1) return null;
  return rows[0] ? toCredentials(rows[0]) : null;
}

export async function getCredentialsByOrg(
  organizationId: string
): Promise<Credentials | null> {
  const rows = await getDb()
    .select({ id: schema.metaCredentials.id })
    .from(schema.metaCredentials)
    .where(scoped(schema.metaCredentials.organizationId, organizationId))
    .orderBy(asc(schema.metaCredentials.createdAt), asc(schema.metaCredentials.phoneNumberId))
    .limit(2);
  if (rows.length !== 1 || !rows[0]) return null;
  const [row] = await getDb()
    .select()
    .from(schema.metaCredentials)
    .where(scoped(schema.metaCredentials.organizationId, organizationId, eq(schema.metaCredentials.id, rows[0].id)))
    .limit(1);
  return row ? toCredentials(row) : null;
}

export async function saveCredentials(input: {
  organizationId: string;
  wabaId: string;
  /** 065 — `undefined` conserva la guardada; `null` la borra. */
  messagingAccountId?: string | null;
  phoneNumberId: string;
  token: string;
  displayPhoneNumber?: string | null;
  verifiedName?: string | null;
}): Promise<void> {
  const db = getDb();
  const enc = encryptSecret(input.token);
  const lockIds = [
    `phone:${input.phoneNumberId}`,
    `waba:${input.wabaId}`,
    ...(input.messagingAccountId ? [`account:${input.messagingAccountId}`] : []),
  ].sort();
  await db.transaction(async (tx) => {
    for (const lockId of lockIds) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lockId}))`);
    }

    const [existingPhone] = await tx
      .select()
      .from(schema.metaCredentials)
      .where(eq(schema.metaCredentials.phoneNumberId, input.phoneNumberId))
      .limit(1);
    if (existingPhone && existingPhone.organizationId !== input.organizationId) {
      throw new CredentialsConflict("phone_in_use");
    }

    const accountTerms = [eq(schema.metaCredentials.wabaId, input.wabaId)];
    if (input.messagingAccountId) {
      accountTerms.push(eq(schema.metaCredentials.messagingAccountId, input.messagingAccountId));
    }
    const accountRows = await tx
      .select({ organizationId: schema.metaCredentials.organizationId, wabaId: schema.metaCredentials.wabaId })
      .from(schema.metaCredentials)
      .where(or(...accountTerms));
    if (accountRows.some((row) => row.organizationId !== input.organizationId)) {
      throw new CredentialsConflict("account_in_use");
    }

    const sameWaba = await tx
      .select({ id: schema.metaCredentials.id, messagingAccountId: schema.metaCredentials.messagingAccountId })
      .from(schema.metaCredentials)
      .where(and(
        eq(schema.metaCredentials.organizationId, input.organizationId),
        eq(schema.metaCredentials.wabaId, input.wabaId)
      ));
    const otherWabaLines = sameWaba.filter((row) => row.id !== existingPhone?.id);
    const accounts = new Set(otherWabaLines.map((row) => row.messagingAccountId).filter((value): value is string => Boolean(value)));
    if (
      input.messagingAccountId !== undefined &&
      ((input.messagingAccountId && accounts.size > 0 && !accounts.has(input.messagingAccountId)) ||
        (input.messagingAccountId === null && accounts.size > 0))
    ) {
      throw new CredentialsConflict("account_in_use");
    }
    const messagingAccountId = input.messagingAccountId !== undefined
      ? input.messagingAccountId
      : existingPhone?.messagingAccountId ?? [...accounts][0] ?? null;
    const values = {
      wabaId: input.wabaId,
      messagingAccountId,
      phoneNumberId: input.phoneNumberId,
      displayPhoneNumber: input.displayPhoneNumber ?? null,
      verifiedName: input.verifiedName ?? null,
      tokenCipher: enc.cipher,
      tokenIv: enc.iv,
      tokenTag: enc.tag,
      status: "connected" as const,
      updatedAt: new Date(),
    };

    if (existingPhone) {
      await tx
        .update(schema.metaCredentials)
        .set(values)
        .where(and(
          eq(schema.metaCredentials.id, existingPhone.id),
          eq(schema.metaCredentials.organizationId, input.organizationId)
        ));
    } else {
      await tx.insert(schema.metaCredentials).values({
        id: newId("credentials"),
        organizationId: input.organizationId,
        ...values,
        createdAt: new Date(),
      });
    }

    // Instancias que desconectaron su única línea antes de esta fase pudieron
    // conservar plantillas sin account_id de Meta. Al volver a tener una sola
    // línea se asocian a esa cuenta; con varias ya no sería seguro adivinar.
    const orgLines = await tx
      .select({ id: schema.metaCredentials.id })
      .from(schema.metaCredentials)
      .where(eq(schema.metaCredentials.organizationId, input.organizationId))
      .limit(2);
    if (orgLines.length === 1) {
      await tx
        .update(schema.conversation)
        .set({
          phoneNumberId: input.phoneNumberId,
          phoneNumber: input.displayPhoneNumber ?? null,
          updatedAt: new Date(),
        })
        .where(and(
          eq(schema.conversation.organizationId, input.organizationId),
          eq(schema.conversation.channel, "whatsapp"),
          eq(schema.conversation.isTest, false),
          isNull(schema.conversation.phoneNumberId)
        ));
      await tx
        .update(schema.template)
        .set({ accountId: messagingAccountId || input.wabaId, updatedAt: new Date() })
        .where(and(
          eq(schema.template.organizationId, input.organizationId),
          eq(schema.template.accountId, "legacy")
        ));
    }
  });
}

/**
 * Desconectar el número: borra las credenciales cifradas de la organización.
 *
 * No toca conversaciones, contactos ni leads — son de la organización, no de
 * la conexión. Idempotente: sin fila, no hay nada que borrar.
 */
export async function desconectarCredencial(
  organizationId: string,
  connectionId: string
): Promise<Credentials | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.metaCredentials)
    .where(scoped(schema.metaCredentials.organizationId, organizationId, eq(schema.metaCredentials.id, connectionId)))
    .limit(1);
  if (!row) return null;
  await db
    .delete(schema.metaCredentials)
    .where(scoped(schema.metaCredentials.organizationId, organizationId, eq(schema.metaCredentials.id, connectionId)));
  return toCredentials(row);
}

/** Conserva el webhook de cuenta cuando otro número sigue usando esa cuenta. */
export async function tieneOtraLineaDeLaCuenta(credentials: Credentials): Promise<boolean> {
  const terms = [eq(schema.metaCredentials.wabaId, credentials.wabaId)];
  if (credentials.messagingAccountId) {
    terms.push(eq(schema.metaCredentials.messagingAccountId, credentials.messagingAccountId));
  }
  const [row] = await getDb()
    .select({ id: schema.metaCredentials.id })
    .from(schema.metaCredentials)
    .where(and(or(...terms), ne(schema.metaCredentials.id, credentials.id)))
    .limit(1);
  return Boolean(row);
}

/** Marca la conexión como vencida (token inválido detectado en runtime). */
export async function markReconnectRequired(
  organizationId: string,
  phoneNumberId: string
): Promise<void> {
  const db = getDb();
  await db
    .update(schema.metaCredentials)
    .set({ status: "reconnect_required", updatedAt: new Date() })
    .where(scoped(
      schema.metaCredentials.organizationId,
      organizationId,
      eq(schema.metaCredentials.phoneNumberId, phoneNumberId)
    ));
}

/** Últimos 4 caracteres del token para mostrar en UI (jamás el token). */
export function tokenLast4(token: string): string {
  return token.slice(-4);
}
