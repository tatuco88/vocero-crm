import {
  desconectarCredencial,
  getCredentialsById,
  tieneOtraLineaDeLaCuenta,
} from "@/server/whatsapp/credentials";
import {
  unregisterWebhookForMessagingAccount,
  unregisterWebhookForNumber,
} from "@/server/whatsapp/connect";
import { webhookPath } from "@/server/whatsapp/webhook-url";

/** Desconecta una línea y deja intactos sus hilos y mensajes históricos. */
export async function desconectarLinea(
  organizationId: string,
  connectionId: string
): Promise<boolean> {
  const credentials = await getCredentialsById(organizationId, connectionId);
  if (!credentials) return false;

  await unregisterWebhookForNumber({
    phoneNumberId: credentials.phoneNumberId,
    token: credentials.token,
    webhookPath: webhookPath("wa"),
  });
  const otraLinea = await tieneOtraLineaDeLaCuenta(credentials);
  if (
    !otraLinea &&
    credentials.messagingAccountId &&
    credentials.messagingAccountId !== credentials.wabaId
  ) {
    await unregisterWebhookForMessagingAccount({
      messagingAccountId: credentials.messagingAccountId,
      token: credentials.token,
      webhookPath: webhookPath("wa"),
    });
  }
  const deleted = await desconectarCredencial(organizationId, connectionId);
  return Boolean(deleted);
}
