import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { getContactById } from "@/server/contacts";
import { getOrCreateConversation } from "@/server/inbox/ingest";
import { getCredentialsByPhoneNumberIdAndOrg, listCredentialsByOrg } from "@/server/whatsapp/credentials";
import { anotarSalidaDelEquipo } from "@/server/inbox/reactivacion";
import { SendError } from "@/server/inbox/send";
import { isWindowOpen } from "@/server/inbox/window";
import {
  sendTemplate,
  TemplateError,
  templateErrorStatus,
} from "@/server/whatsapp/templates";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  templateId: z.string().min(1),
  phoneNumberId: z.string().trim().min(1).optional(),
  variables: z.array(z.string().trim().max(500)).max(10).optional(),
});

/**
 * Abre la conversación con un contacto que NUNCA ha escrito (capturado
 * a mano). WhatsApp solo permite iniciar con plantilla aprobada; esa es una
 * regla de Meta, no del CRM.
 *
 * La conversación se crea AQUÍ y no al capturar el contacto: un hilo vacío
 * ensuciaría la Bandeja y rompería su orden por último mensaje.
 */
export const POST = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const contact = await getContactById(session.organizationId, id);
  if (!contact) return apiError(404, "not_found", "Contacto no encontrado");
  if (!contact.phone && !contact.waIdentity) {
    return apiError(422, "no_identity", "Este contacto no tiene a dónde escribir");
  }

  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;

  const lines = await listCredentialsByOrg(session.organizationId);
  const phoneNumberId = body.data.phoneNumberId ?? (lines.length === 1 ? lines[0]?.phoneNumberId : undefined);
  if (!phoneNumberId) {
    return apiError(422, "phone_number_required", "Selecciona desde qué número de WhatsApp iniciar la conversación");
  }
  const line = await getCredentialsByPhoneNumberIdAndOrg(session.organizationId, phoneNumberId);
  if (!line) return apiError(422, "line_not_found", "El número seleccionado ya no está conectado");

  const selectedTemplate = await getDb()
    .select({ accountId: schema.template.accountId })
    .from(schema.template)
    .where(scoped(schema.template.organizationId, session.organizationId, eq(schema.template.id, body.data.templateId)))
    .limit(1);
  if (!selectedTemplate[0] || selectedTemplate[0].accountId !== (line.messagingAccountId || line.wabaId)) {
    return apiError(422, "template_line_mismatch", "La plantilla no pertenece a la cuenta del número seleccionado");
  }

  const db = getDb();
  const existing = await db
    .select({ id: schema.conversation.id, lastInboundAt: schema.conversation.lastInboundAt })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        session.organizationId,
        eq(schema.conversation.contactId, id),
        eq(schema.conversation.channel, "whatsapp"),
        eq(schema.conversation.phoneNumberId, phoneNumberId),
        eq(schema.conversation.isTest, false)
      )
    )
    .limit(1);

  // Gastar una plantilla teniendo la ventana abierta es tirar dinero y
  // reputación de plantilla: se avisa en vez de enviarla.
  if (existing[0] && isWindowOpen(existing[0].lastInboundAt)) {
    return apiError(
      409,
      "window_open",
      "Esta persona te escribió hace menos de 24 h: puedes responderle directo desde la Bandeja, sin plantilla"
    );
  }

  const conversation = existing[0] ?? (await getOrCreateConversation(session.organizationId, id, {
    channel: "whatsapp",
    phoneNumberId: line.phoneNumberId,
    phoneNumber: line.displayPhoneNumber,
  }));

  try {
    const result = await sendTemplate({
      organizationId: session.organizationId,
      conversationId: conversation.id,
      templateId: body.data.templateId,
      variables: body.data.variables,
    });
    // 076: la escribió una persona del equipo, aunque sea plantilla.
    await anotarSalidaDelEquipo(session.organizationId, conversation.id);
    return Response.json({
      messageId: result.messageId,
      conversationId: conversation.id,
    });
  } catch (err) {
    if (err instanceof TemplateError) {
      return apiError(templateErrorStatus(err), err.code, err.message);
    }
    if (err instanceof SendError) {
      return apiError(409, err.code, err.message);
    }
    throw err;
  }
});
