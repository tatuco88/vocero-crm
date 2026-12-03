import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { leerConfigDespacho, urlSaludCerebro, type ConfigDespacho } from "@/server/brains/config";

const PREFIJO_LLAVE = "vbk_";
const MIN_KEY_LENGTH = 16;
const ULTIMA_ACTUALIZACION = globalThis as unknown as {
  __voceroUltimoUsoCerebro?: Map<string, number>;
};

export type FuenteConexionCerebro = "organization" | "legacy";

export type ConexionCerebroPublica = {
  dispatchUrl: string | null;
  healthUrl: string | null;
  keyConfigured: boolean;
  keyPrefix: string | null;
  keyLast4: string | null;
  source: FuenteConexionCerebro;
  updatedAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

export type ConfigCerebro = ConfigDespacho & {
  healthUrl: string | null;
  source: FuenteConexionCerebro | null;
};

export type LlaveCerebroGenerada = {
  apiKey: string;
  hash: string;
  prefix: string;
  last4: string;
  cipher: string;
  iv: string;
  tag: string;
};

export function hashLlaveCerebro(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function generarLlaveCerebro(): LlaveCerebroGenerada {
  const apiKey = PREFIJO_LLAVE + randomBytes(30).toString("base64url");
  const encrypted = encryptSecret(apiKey);
  return {
    apiKey,
    hash: hashLlaveCerebro(apiKey),
    prefix: apiKey.slice(0, 12),
    last4: apiKey.slice(-4),
    cipher: encrypted.cipher,
    iv: encrypted.iv,
    tag: encrypted.tag,
  };
}

export function compararSecreto(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Devuelve una URL normalizada o null; nunca admite credenciales ni fragmentos. */
export function normalizarUrlCerebro(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.hash
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

function metadatosDe(value: string | null | undefined) {
  if (!value || value.length < MIN_KEY_LENGTH) {
    return { keyConfigured: false, keyPrefix: null, keyLast4: null };
  }
  return {
    keyConfigured: true,
    keyPrefix: value.slice(0, 12),
    keyLast4: value.slice(-4),
  };
}

function publicaDeFila(
  row: typeof schema.brainConnection.$inferSelect
): ConexionCerebroPublica {
  return {
    dispatchUrl: row.dispatchUrl,
    healthUrl: row.healthUrl,
    keyConfigured: Boolean(row.keyHash && row.keyCipher && !row.revokedAt),
    keyPrefix: row.keyHash && !row.revokedAt ? row.keyPrefix : null,
    keyLast4: row.keyHash && !row.revokedAt ? row.keyLast4 : null,
    source: "organization",
    updatedAt: row.updatedAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
  };
}

function legadoVisible(): Omit<ConexionCerebroPublica, "source" | "updatedAt" | "lastUsedAt" | "revokedAt"> | null {
  const dispatchUrl = normalizarUrlCerebro(process.env.BRAIN_DISPATCH_URL);
  const healthUrl = normalizarUrlCerebro(process.env.BRAIN_HEALTH_URL);
  const legacyKey = process.env.BOT_API_KEY;
  const key = metadatosDe(legacyKey);
  if (!dispatchUrl && !healthUrl && !key.keyConfigured) return null;
  return { dispatchUrl, healthUrl, ...key };
}

async function organizationSlug(organizationId: string): Promise<string | null> {
  const [row] = await getDb()
    .select({ slug: schema.organization.slug })
    .from(schema.organization)
    .where(scoped(schema.organization.id, organizationId))
    .limit(1);
  return row?.slug ?? null;
}

export async function getConexionCerebroPublica(
  organizationId: string
): Promise<ConexionCerebroPublica | null> {
  const [row] = await getDb()
    .select()
    .from(schema.brainConnection)
    .where(scoped(schema.brainConnection.organizationId, organizationId))
    .limit(1);
  if (row) return publicaDeFila(row);

  if ((await organizationSlug(organizationId)) !== "principal") return null;
  const legado = legadoVisible();
  return legado ? { ...legado, source: "legacy", updatedAt: null, lastUsedAt: null, revokedAt: null } : null;
}

async function filaDeOrganizacion(organizationId: string) {
  const [row] = await getDb()
    .select()
    .from(schema.brainConnection)
    .where(scoped(schema.brainConnection.organizationId, organizationId))
    .limit(1);
  return row ?? null;
}

function configVacia(): ConfigCerebro {
  return {
    active: false,
    host: null,
    problem: null,
    healthUrl: null,
    source: null,
  };
}

function configDeSecret(
  dispatchUrl: string | null,
  healthUrl: string | null,
  secret: string | null,
  source: FuenteConexionCerebro
): ConfigCerebro {
  const config = leerConfigDespacho({
    BRAIN_DISPATCH_URL: dispatchUrl ?? undefined,
    BOT_API_KEY: secret ?? undefined,
  });
  let health = healthUrl?.trim() || null;
  if (!health) {
    health = urlSaludCerebro({
      BRAIN_DISPATCH_URL: dispatchUrl ?? undefined,
      BOT_API_KEY: secret ?? undefined,
    });
  }
  return { ...config, healthUrl: config.active ? health : null, source };
}

export async function leerConfigCerebro(organizationId: string): Promise<ConfigCerebro> {
  const row = await filaDeOrganizacion(organizationId);
  if (row) {
    let secret: string | null = null;
    if (row.keyCipher && row.keyIv && row.keyTag && row.keyHash && !row.revokedAt) {
      try {
        secret = decryptSecret({ cipher: row.keyCipher, iv: row.keyIv, tag: row.keyTag });
      } catch {
        // Una llave ilegible se comporta como no configurada; no se registra ni
        // se imprime el ciphertext para proteger el secreto y permitir alertar.
        secret = null;
      }
    }
    return configDeSecret(row.dispatchUrl, row.healthUrl, secret, "organization");
  }

  if ((await organizationSlug(organizationId)) !== "principal") return configVacia();
  const legacy = leerConfigDespacho();
  if (!legacy.active) {
    const health = process.env.BRAIN_HEALTH_URL?.trim() || null;
    if (!legacy.host && !legacy.problem && !health) return configVacia();
    return { ...legacy, healthUrl: health, source: "legacy" };
  }
  return {
    ...legacy,
    healthUrl: urlSaludCerebro(),
    source: "legacy",
  };
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

async function bloqueoPorOrganizacion<T>(
  organizationId: string,
  run: (tx: Tx) => Promise<T>
): Promise<T> {
  return getDb().transaction(async (tx) => {
    // Serializa alta/rotación por tenant incluso cuando todavía no hay fila que
    // pueda bloquearse con FOR UPDATE. Las colisiones de hash solo serializan.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${organizationId}))`);
    return run(tx);
  });
}

async function filaBloqueada(tx: Tx, organizationId: string) {
  const [row] = await tx
    .select()
    .from(schema.brainConnection)
    .where(scoped(schema.brainConnection.organizationId, organizationId))
    .limit(1);
  return row ?? null;
}

async function guardarFila(
  tx: Tx,
  organizationId: string,
  values: Omit<typeof schema.brainConnection.$inferInsert, "id" | "organizationId">
) {
  const [row] = await tx
    .insert(schema.brainConnection)
    .values({ id: newId("brainConnection"), organizationId, ...values })
    .onConflictDoUpdate({
      target: schema.brainConnection.organizationId,
      set: values,
    })
    .returning();
  if (!row) throw new Error("No se pudo guardar la conexión del cerebro");
  return row;
}

function secretosDeLlave(llave: LlaveCerebroGenerada) {
  return {
    keyCipher: llave.cipher,
    keyIv: llave.iv,
    keyTag: llave.tag,
    keyHash: llave.hash,
    keyPrefix: llave.prefix,
    keyLast4: llave.last4,
  };
}

/** Actualiza URLs. Una llave vigente se conserva; la llave heredada se importa cifrada. */
export async function guardarConexionCerebro(input: {
  organizationId: string;
  dispatchUrl: string;
  healthUrl: string | null;
}): Promise<{ connection: ConexionCerebroPublica; apiKey: string | null }> {
  const dispatchUrl = normalizarUrlCerebro(input.dispatchUrl);
  const healthUrl = normalizarUrlCerebro(input.healthUrl);
  if (!dispatchUrl) throw new Error("La URL de despacho debe ser HTTP(S), sin credenciales ni fragmento");
  if (input.healthUrl?.trim() && !healthUrl) {
    throw new Error("La URL de salud debe ser HTTP(S), sin credenciales ni fragmento");
  }

  return bloqueoPorOrganizacion(input.organizationId, async (tx) => {
    const current = await filaBloqueada(tx, input.organizationId);
    let values: Omit<typeof schema.brainConnection.$inferInsert, "id" | "organizationId"> = {
      dispatchUrl,
      healthUrl,
      keyCipher: current?.keyCipher ?? null,
      keyIv: current?.keyIv ?? null,
      keyTag: current?.keyTag ?? null,
      keyHash: current?.keyHash ?? null,
      keyPrefix: current?.keyPrefix ?? null,
      keyLast4: current?.keyLast4 ?? null,
      updatedAt: new Date(),
      lastUsedAt: current?.lastUsedAt ?? null,
      revokedAt: null,
    };
    let apiKey: string | null = null;
    let secretIsUsable = Boolean(
      current?.keyCipher && current.keyIv && current.keyTag && current.keyHash && !current.revokedAt
    );
    if (secretIsUsable && current) {
      try {
        decryptSecret({ cipher: current.keyCipher!, iv: current.keyIv!, tag: current.keyTag! });
      } catch {
        secretIsUsable = false;
      }
    }
    if (!secretIsUsable) {
      const [organization] = await tx
        .select({ slug: schema.organization.slug })
        .from(schema.organization)
        .where(scoped(schema.organization.id, input.organizationId))
        .limit(1);
      const legacy = !current && organization?.slug === "principal"
        ? process.env.BOT_API_KEY
        : undefined;
      if (legacy && legacy.length >= MIN_KEY_LENGTH) {
        const encrypted = encryptSecret(legacy);
        values = {
          ...values,
          keyCipher: encrypted.cipher,
          keyIv: encrypted.iv,
          keyTag: encrypted.tag,
          keyHash: hashLlaveCerebro(legacy),
          keyPrefix: legacy.slice(0, 12),
          keyLast4: legacy.slice(-4),
        };
      } else {
        const generated = generarLlaveCerebro();
        apiKey = generated.apiKey;
        values = { ...values, ...secretosDeLlave(generated) };
      }
    }
    const row = await guardarFila(tx, input.organizationId, values);
    return { connection: publicaDeFila(row), apiKey };
  });
}

/** Rotación inmediata; la URL sigue siendo la misma. */
export async function rotarLlaveCerebro(
  organizationId: string
): Promise<{ connection: ConexionCerebroPublica; apiKey: string }> {
  return bloqueoPorOrganizacion(organizationId, async (tx) => {
    const current = await filaBloqueada(tx, organizationId);
    const [organization] = await tx
      .select({ slug: schema.organization.slug })
      .from(schema.organization)
      .where(scoped(schema.organization.id, organizationId))
      .limit(1);
    const legacy = !current && organization?.slug === "principal";
    const urls = legacy ? legadoVisible() : null;
    const generated = generarLlaveCerebro();
    const row = await guardarFila(tx, organizationId, {
      dispatchUrl: current?.dispatchUrl ?? urls?.dispatchUrl ?? null,
      healthUrl: current?.healthUrl ?? urls?.healthUrl ?? null,
      ...secretosDeLlave(generated),
      updatedAt: new Date(),
      lastUsedAt: null,
      revokedAt: null,
    });
    return { connection: publicaDeFila(row), apiKey: generated.apiKey };
  });
}

/** Revoca ahora y deja una fila tombstone para que el env no reactive la llave antigua. */
export async function revocarConexionCerebro(organizationId: string): Promise<void> {
  await bloqueoPorOrganizacion(organizationId, async (tx) => {
    const current = await filaBloqueada(tx, organizationId);
    const [organization] = await tx
      .select({ slug: schema.organization.slug })
      .from(schema.organization)
      .where(scoped(schema.organization.id, organizationId))
      .limit(1);
    const urls = !current && organization?.slug === "principal" ? legadoVisible() : null;
    await guardarFila(tx, organizationId, {
      dispatchUrl: current?.dispatchUrl ?? urls?.dispatchUrl ?? null,
      healthUrl: current?.healthUrl ?? urls?.healthUrl ?? null,
      keyCipher: null,
      keyIv: null,
      keyTag: null,
      keyHash: null,
      keyPrefix: null,
      keyLast4: null,
      updatedAt: new Date(),
      lastUsedAt: current?.lastUsedAt ?? null,
      revokedAt: new Date(),
    });
  });
}

/** Autentica por hash globalmente único y rechaza tenants suspendidos. */
export async function organizacionPorLlaveCerebro(value: string): Promise<string | null> {
  if (value.length < MIN_KEY_LENGTH || value.length > 100) return null;
  const hash = hashLlaveCerebro(value);
  const db = getDb();
  const [matched] = await db
    .select({ id: schema.brainConnection.id, organizationId: schema.brainConnection.organizationId })
    .from(schema.brainConnection)
    .innerJoin(
      schema.organization,
      eq(schema.organization.id, schema.brainConnection.organizationId)
    )
    .where(
      and(
        eq(schema.brainConnection.keyHash, hash),
        isNull(schema.brainConnection.revokedAt),
        eq(schema.organization.status, "active")
      )
    )
    .limit(1);
  if (matched) {
    const usados = (ULTIMA_ACTUALIZACION.__voceroUltimoUsoCerebro ??= new Map());
    const ahora = Date.now();
    if (ahora - (usados.get(matched.organizationId) ?? 0) >= 60_000) {
      usados.set(matched.organizationId, ahora);
      await db
        .update(schema.brainConnection)
        .set({ lastUsedAt: new Date(ahora) })
        .where(
          scoped(
            schema.brainConnection.organizationId,
            matched.organizationId,
            eq(schema.brainConnection.id, matched.id),
            eq(schema.brainConnection.keyHash, hash),
            isNull(schema.brainConnection.revokedAt)
          )
        );
    }
    return matched.organizationId;
  }

  // Migración sin corte: la variable global solo autentica a principal y solo
  // hasta que haya una fila administrada, incluso si es un tombstone.
  const legacy = process.env.BOT_API_KEY;
  if (!legacy || legacy.length < MIN_KEY_LENGTH || !compararSecreto(value, legacy)) return null;
  const [principal] = await db
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .where(and(eq(schema.organization.slug, "principal"), eq(schema.organization.status, "active")))
    .limit(1);
  if (!principal) return null;
  const [connection] = await db
    .select({ id: schema.brainConnection.id })
    .from(schema.brainConnection)
    .where(scoped(schema.brainConnection.organizationId, principal.id))
    .limit(1);
  return connection ? null : principal.id;
}

/** Si hay una conexión utilizable en DB o en la ruta heredada, el worker debe arrancar. */
export async function hayDespachosConfigurados(): Promise<boolean> {
  const rows = await getDb()
    .select({ organizationId: schema.brainConnection.organizationId })
    .from(schema.brainConnection)
    .where(and(isNull(schema.brainConnection.revokedAt), isNotNull(schema.brainConnection.keyHash)));
  for (const row of rows) {
    const config = await leerConfigCerebro(row.organizationId);
    if (config.active) return true;
  }
  if (leerConfigDespacho().active) {
    const [principal] = await getDb()
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(and(eq(schema.organization.slug, "principal"), eq(schema.organization.status, "active")))
      .limit(1);
    if (!principal) return false;
    const [managed] = await getDb()
      .select({ id: schema.brainConnection.id })
      .from(schema.brainConnection)
      .where(scoped(schema.brainConnection.organizationId, principal.id))
      .limit(1);
    return !managed;
  }
  return false;
}

/** Solo para auth legacy, unit tests y migración de instalación original. */
export function secretLegacyCerebro(): string | null {
  const key = process.env.BOT_API_KEY;
  return key && key.length >= MIN_KEY_LENGTH ? key : null;
}
