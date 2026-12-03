import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import {
  getCredentialsByPhoneNumberIdAndOrg,
  listCredentialsByOrg,
  saveCredentials,
  tokenLast4,
  CredentialsConflict,
} from "@/server/whatsapp/credentials";
import {
  descubrirCuentaDeMensajes,
  registerWebhookForNumber,
  testConnection,
} from "@/server/whatsapp/connect";
import {
  webhookUrl,
  webhookVerifyToken,
} from "@/server/whatsapp/webhook-url";
import { desconectarLinea } from "@/server/whatsapp/disconnect";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  const credentials = await listCredentialsByOrg(session.organizationId);
  const connections = credentials.map((creds) => ({
      id: creds.id,
      wabaId: creds.wabaId,
      messagingAccountId: creds.messagingAccountId,
      phoneNumberId: creds.phoneNumberId,
      displayPhoneNumber: creds.displayPhoneNumber,
      verifiedName: creds.verifiedName,
      status: creds.status,
      tokenLast4: tokenLast4(creds.token),
    }));
  return Response.json({ connections, connection: connections.length === 1 ? connections[0] : null });
});

const putSchema = z.object({
  wabaId: z.string().trim().min(1),
  phoneNumberId: z.string().trim().min(1),
  token: z.string().trim().min(1),
  /**
   * 065 — La Cuenta de mensajes del split de 2026 (plantillas y pago).
   * Ausente: se conserva la guardada, o se intenta descubrir. Vacía: se borra.
   */
  messagingAccountId: z.string().trim().regex(/^\d*$/, "Debe ser un ID numérico").optional(),
});

/**
 * Guarda la conexión: re-valida contra Meta, cifra (FR-040) y registra el
 * webhook de esta instancia en el número.
 *
 * Antes el CRM solo suscribía la app a la WABA y la URL había que pegarla a
 * mano en el panel de Meta. Si Meta rechaza el registro, la conexión YA está
 * guardada y es válida: se avisa en `webhook` y la tarjeta del webhook ofrece
 * reintentar (o pegar la URL a mano, que sigue a la vista).
 */
export const PUT = withAuth(async (session, req: Request) => {
  const body = await parseBody(req, putSchema);
  if (!body.ok) return body.response;

  const check = await testConnection(body.data.phoneNumberId, body.data.token);
  if (!check.ok) {
    const status = check.code === "meta_unavailable" ? 503 : 422;
    return apiError(status, check.code, check.message);
  }

  const messagingAccountId = await resolverCuentaDeMensajes(
    session.organizationId,
    body.data
  );

  try {
    await saveCredentials({
      organizationId: session.organizationId,
      wabaId: body.data.wabaId,
      messagingAccountId,
      phoneNumberId: body.data.phoneNumberId,
      token: body.data.token,
      displayPhoneNumber: check.displayPhoneNumber,
      verifiedName: check.verifiedName,
    });
  } catch (err) {
    if (err instanceof CredentialsConflict) {
      return apiError(409, err.code, err.message);
    }
    throw err;
  }

  const webhook = await registerWebhookForNumber({
    wabaId: body.data.wabaId,
    phoneNumberId: body.data.phoneNumberId,
    token: body.data.token,
    webhookUrl: webhookUrl("wa"),
    verifyToken: webhookVerifyToken(),
    messagingAccountId,
  });

  return Response.json({
    ok: true,
    displayPhoneNumber: check.displayPhoneNumber,
    messagingAccountId,
    webhook,
  });
});

/**
 * 065 — Qué Cuenta de mensajes se guarda: la que vino; si no vino, la ya
 * guardada (rotar el token no la borra); si no había, la que Meta diga
 * (best-effort). Cadena vacía = quitarla a propósito.
 */
async function resolverCuentaDeMensajes(
  organizationId: string,
  data: { wabaId: string; phoneNumberId: string; token: string; messagingAccountId?: string }
): Promise<string | null> {
  if (data.messagingAccountId !== undefined) return data.messagingAccountId || null;
  const guardada = (await getCredentialsByPhoneNumberIdAndOrg(organizationId, data.phoneNumberId))?.messagingAccountId;
  if (guardada) return guardada;
  const deLaMismaWaba = (await listCredentialsByOrg(organizationId))
    .find((credentials) => credentials.wabaId === data.wabaId && credentials.messagingAccountId)
    ?.messagingAccountId;
  if (deLaMismaWaba) return deLaMismaWaba;
  return descubrirCuentaDeMensajes(data.wabaId, data.token);
}

/**
 * Desconectar el número. Sin esto, conectar era una calle de un solo
 * sentido: la unicidad del número impedía moverlo a otra instancia y no había
 * pantalla donde soltarlo.
 *
 * Primero quita el override del webhook que puso el guardado —con el token
 * todavía a mano; sin él no se podría— y después borra las credenciales. No
 * borra la bandeja: las conversaciones son de la organización, no de la
 * conexión. Idempotente: sin conexión responde 200 igual.
 */
export const DELETE = withAuth(async (session) => {
  const credentials = await listCredentialsByOrg(session.organizationId);
  if (credentials.length > 1) {
    return apiError(409, "connection_required", "Indica qué número quieres desconectar");
  }
  if (credentials[0]) await desconectarLinea(session.organizationId, credentials[0].id);
  return Response.json({ ok: true });
});
