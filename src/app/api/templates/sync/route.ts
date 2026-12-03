import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import {
  syncTemplates,
  TemplateError,
  templateErrorStatus,
} from "@/server/whatsapp/templates";

export const dynamic = "force-dynamic";

/**
 * Sincroniza estados de plantillas por Graph API (pull). Vía universal para
 * el modo agencia: los webhooks de plantillas no siguen el override de
 * callback (limitación de Meta documentada en el README).
 */
export const POST = withAuth(async (session, req: Request) => {
  let raw: unknown = {};
  try { raw = await req.json(); } catch { /* compatibilidad con el POST vacío anterior */ }
  const parsed = z.object({ accountId: z.string().trim().min(1).optional() }).safeParse(raw);
  if (!parsed.success) return apiError(422, "invalid", "Cuenta de plantillas inválida");
  try {
    const updated = await syncTemplates(session.organizationId, parsed.data.accountId);
    return Response.json({ ok: true, updated });
  } catch (err) {
    if (err instanceof TemplateError) {
      return apiError(templateErrorStatus(err), err.code, err.message);
    }
    throw err;
  }
});
