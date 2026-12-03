import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { getCredentialsForConversation } from "@/server/whatsapp/credentials";
import { isTemplateLanguage } from "@/lib/template-languages";
import {
  createTemplate,
  serializeTemplate,
  TemplateError,
  templateErrorStatus,
} from "@/server/whatsapp/templates";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, req: Request) => {
  const params = new URL(req.url).searchParams;
  const parsed = z.object({ accountId: z.string().trim().min(1).optional(), conversationId: z.string().trim().min(1).optional() }).safeParse({
    accountId: params.get("accountId") || undefined,
    conversationId: params.get("conversationId") || undefined,
  });
  if (!parsed.success) return apiError(422, "invalid", "Filtro de plantillas inválido");
  let accountId = parsed.data.accountId;
  if (parsed.data.conversationId) {
    const [conversation] = await getDb()
      .select({ channel: schema.conversation.channel, phoneNumberId: schema.conversation.phoneNumberId })
      .from(schema.conversation)
      .where(scoped(schema.conversation.organizationId, session.organizationId, eq(schema.conversation.id, parsed.data.conversationId)))
      .limit(1);
    if (!conversation || conversation.channel !== "whatsapp") return Response.json({ templates: [] });
    const credentials = await getCredentialsForConversation(session.organizationId, conversation.phoneNumberId);
    accountId = credentials ? (credentials.messagingAccountId || credentials.wabaId) : "__sin_linea__";
  }
  const db = getDb();
  const templates = await db
    .select()
    .from(schema.template)
    .where(scoped(
      schema.template.organizationId,
      session.organizationId,
      accountId ? eq(schema.template.accountId, accountId) : undefined
    ))
    .orderBy(desc(schema.template.createdAt));
  return Response.json({ templates: templates.map(serializeTemplate) });
});

const createSchema = z.object({
  accountId: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).max(60),
  // Solo los idiomas que Meta acepta: uno fuera de la lista es rechazo seguro.
  language: z
    .string()
    .trim()
    .refine(isTemplateLanguage, "Meta no acepta plantillas en ese idioma"),
  category: z.enum(["UTILITY", "MARKETING"]),
  body: z.string().trim().min(1).max(1024),
  examples: z.array(z.string().trim().max(200)).max(10).optional(),
});

export const POST = withAuth(async (session, req: Request) => {
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;

  try {
    const template = await createTemplate(session.organizationId, body.data);
    return Response.json(
      { template: serializeTemplate(template) },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof TemplateError) {
      return apiError(templateErrorStatus(err), err.code, err.message);
    }
    throw err;
  }
});
