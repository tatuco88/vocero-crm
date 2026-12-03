import { apiError, withAuth } from "@/lib/api";
import { desconectarLinea } from "@/server/whatsapp/disconnect";

export const dynamic = "force-dynamic";

export const DELETE = withAuth(async (session, _req, ctx: { params: Promise<{ connectionId: string }> }) => {
  const { connectionId } = await ctx.params;
  if (!/^[\w-]{1,80}$/.test(connectionId)) {
    return apiError(422, "invalid", "ID de conexión inválido");
  }
  const deleted = await desconectarLinea(session.organizationId, connectionId);
  if (!deleted) return apiError(404, "not_found", "Número no encontrado");
  return Response.json({ ok: true });
});
