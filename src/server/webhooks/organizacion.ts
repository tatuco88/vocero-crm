import {
  getCredentialsByPhoneNumberId,
  getCredentialsByWabaId,
} from "@/server/whatsapp/credentials";
import { getInstagramCredentialsByIgUserId } from "@/server/instagram/credentials";
import { getMessengerCredentialsByPageId } from "@/server/messenger/credentials";
import { zernioTargetChannel } from "@/server/zernio/dispatch";
import { findZernioConnection } from "@/server/zernio/conexiones";
import type { ZernioEvent } from "@/server/zernio";
import type { FuenteWebhook } from "./eventos";

/**
 * 047 — A qué organización va un evento, resuelto ANTES de guardarlo
 * (`webhook_event.organization_id` es NOT NULL, Principio III).
 *
 * Usa exactamente los buscadores que ya usa la ingesta de cada canal, así que
 * resuelve lo mismo que ella. `null` = nadie conectó ese número o esa cuenta:
 * la ingesta lo iba a descartar igual, y no se guarda.
 *
 * Los buscadores se inyectan para poder probarlo sin base.
 */
export type Buscadores = {
  porPhoneNumberId: (id: string) => Promise<{ organizationId: string } | null>;
  porWabaId: (id: string) => Promise<{ organizationId: string } | null>;
  porIgUserId: (id: string) => Promise<{ organizationId: string } | null>;
  porPageId: (id: string) => Promise<{ organizationId: string } | null>;
  porCuentaZernio: (evt: ZernioEvent) => Promise<{ organizationId: string } | null>;
};

export type ParteWebhook = {
  organizationId: string;
  payload: unknown;
  /** Cuerpo estable de esta parte, usado para deduplicarla en la tabla. */
  rawBody: string;
};

const buscadoresReales: Buscadores = {
  porPhoneNumberId: getCredentialsByPhoneNumberId,
  porWabaId: getCredentialsByWabaId,
  porIgUserId: getInstagramCredentialsByIgUserId,
  porPageId: getMessengerCredentialsByPageId,
  porCuentaZernio: async (evt) => {
    const canal = zernioTargetChannel(evt);
    if (!canal) return null;
    const found = await findZernioConnection(canal, evt.account);
    return found ? { organizationId: found.connection.organizationId } : null;
  },
};

export async function resolverOrganizacion(
  fuente: FuenteWebhook,
  payload: unknown,
  b: Buscadores = buscadoresReales
): Promise<string | null> {
  return (await resolverOrganizaciones(fuente, payload, "", b))[0]?.organizationId ?? null;
}

/**
 * Una entrega de Meta puede traer varias cuentas en `entry[]`. No se guarda
 * todo el cuerpo bajo la primera organización: cada parte se conserva y se
 * procesa bajo la cuenta que la autentica. Así una organización suspendida
 * tampoco retiene eventos de las demás.
 */
export async function resolverOrganizaciones(
  fuente: FuenteWebhook,
  payload: unknown,
  rawBody: string,
  b: Buscadores = buscadoresReales
): Promise<ParteWebhook[]> {
  if (fuente === "zernio") {
    const found = await b.porCuentaZernio(payload as ZernioEvent);
    return found
      ? [{ organizationId: found.organizationId, payload, rawBody }]
      : [];
  }

  const body = payload && typeof payload === "object" && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {};
  const entradas = Array.isArray(body.entry) ? body.entry : [];
  const porOrg = new Map<string, Map<number, Record<string, unknown>>>();
  const agregar = (organizationId: string, index: number, entry: Record<string, unknown>) => {
    let entries = porOrg.get(organizationId);
    if (!entries) {
      entries = new Map();
      porOrg.set(organizationId, entries);
    }
    const anterior = entries.get(index);
    if (!anterior) {
      entries.set(index, { ...entry });
      return;
    }
    if (Array.isArray(entry.changes)) {
      anterior.changes = [
        ...(Array.isArray(anterior.changes) ? anterior.changes : []),
        ...entry.changes,
      ];
    }
  };

  for (const [index, rawEntry] of entradas.entries()) {
    if (!rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) continue;
    const entry = rawEntry as Record<string, unknown>;
    const id = typeof entry.id === "string" ? entry.id : null;

    if (fuente === "whatsapp") {
      const changes = Array.isArray(entry.changes) ? entry.changes : [];
      if (changes.length === 0) {
        const found = id ? await b.porWabaId(id) : null;
        if (found) agregar(found.organizationId, index, entry);
        continue;
      }
      for (const rawChange of changes) {
        if (!rawChange || typeof rawChange !== "object" || Array.isArray(rawChange)) continue;
        const change = rawChange as Record<string, unknown>;
        const value = change.value && typeof change.value === "object" && !Array.isArray(change.value)
          ? (change.value as Record<string, unknown>)
          : {};
        const metadata = value.metadata && typeof value.metadata === "object" && !Array.isArray(value.metadata)
          ? (value.metadata as Record<string, unknown>)
          : {};
        const phoneNumberId = typeof metadata.phone_number_id === "string"
          ? metadata.phone_number_id
          : null;
        const found = (phoneNumberId ? await b.porPhoneNumberId(phoneNumberId) : null)
          ?? (id ? await b.porWabaId(id) : null);
        if (found) agregar(found.organizationId, index, { ...entry, changes: [rawChange] });
      }
      continue;
    }

    const found = id
      ? fuente === "meta_instagram"
        ? await b.porIgUserId(id)
        : await b.porPageId(id)
      : null;
    if (found) agregar(found.organizationId, index, entry);
  }

  const partes = [...porOrg].map(([organizationId, entries]) => {
    const parte = { ...body, entry: [...entries.values()] };
    return { organizationId, payload: parte, rawBody: JSON.stringify(parte) };
  });
  if (partes.length === 1 && partes[0]) {
    // Conservar la huella histórica para que reentregas de un solo tenant
    // sigan deduplicándose después de actualizar.
    partes[0].rawBody = rawBody;
  }
  return partes;
}
