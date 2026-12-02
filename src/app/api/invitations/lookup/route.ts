import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { AUTH_RATE_LIMIT, checkRateLimit, clientIp } from "@/lib/rate-limit";
import { consultarInvitacion } from "@/server/auth/organizaciones";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ token: z.string().min(20).max(100) });

export async function POST(req: Request) {
  const rate = checkRateLimit(`invitation-lookup:${clientIp(req.headers)}`, AUTH_RATE_LIMIT);
  if (!rate.allowed) return apiError(429, "rate_limited", "Demasiados intentos; espera unos minutos");
  const parsed = await parseBody(req, bodySchema);
  if (!parsed.ok) return parsed.response;
  const invitation = await consultarInvitacion(parsed.data.token);
  if (!invitation) return apiError(404, "invitation_invalid", "El enlace venció, fue cancelado o ya se usó");
  return Response.json(invitation, { headers: { "Cache-Control": "no-store, private" } });
}
