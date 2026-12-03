import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { conSesion } from "@/server/http/compartido";
import {
  getConexionCerebroPublica,
  guardarConexionCerebro,
  normalizarUrlCerebro,
  revocarConexionCerebro,
  rotarLlaveCerebro,
} from "@/server/brains/connection";
import { iniciarWorker, tanda } from "@/server/dispatch/worker";
import { iniciarRedDeSeguridad } from "@/server/dispatch/red-de-seguridad";

const saveSchema = z.object({
  dispatchUrl: z
    .string()
    .trim()
    .min(1, "Ingresa la URL de despacho")
    .max(2048, "La URL es demasiado larga")
    .refine((value) => normalizarUrlCerebro(value) !== null, {
      message: "Usa una URL HTTP(S) sin usuario, contraseña ni fragmento",
    }),
  healthUrl: z
    .union([z.string().trim().max(2048), z.null()])
    .optional()
    .refine((value) => value == null || value === "" || normalizarUrlCerebro(value) !== null, {
      message: "Usa una URL HTTP(S) sin usuario, contraseña ni fragmento",
    }),
}).strict();

function sinCache(headers?: HeadersInit): Headers {
  const result = new Headers(headers);
  result.set("cache-control", "no-store");
  return result;
}

function forbidden(role: string) {
  return canConfigure(role)
    ? null
    : apiError(403, "insufficient_role", "Solo el propietario o un administrador puede configurar el cerebro");
}

export const GET = conSesion(async (session) => {
  const denied = forbidden(session.role);
  if (denied) return denied;
  const connection = await getConexionCerebroPublica(session.organizationId);
  return Response.json({ connection }, { headers: sinCache() });
});

export const PUT = conSesion(async (session, req: Request) => {
  const denied = forbidden(session.role);
  if (denied) return denied;
  const body = await parseBody(req, saveSchema);
  if (!body.ok) return body.response;
  const saved = await guardarConexionCerebro({
    organizationId: session.organizationId,
    dispatchUrl: body.data.dispatchUrl,
    healthUrl: body.data.healthUrl?.trim() || null,
  });
  if (saved.connection.keyConfigured) {
    iniciarWorker();
    iniciarRedDeSeguridad();
    void tanda();
  }
  return Response.json(saved, { headers: sinCache() });
});

export const rotate = conSesion(async (session) => {
  const denied = forbidden(session.role);
  if (denied) return denied;
  const rotated = await rotarLlaveCerebro(session.organizationId);
  if (rotated.connection.keyConfigured) {
    iniciarWorker();
    iniciarRedDeSeguridad();
    void tanda();
  }
  return Response.json(rotated, { headers: sinCache() });
});

export const DELETE = conSesion(async (session) => {
  const denied = forbidden(session.role);
  if (denied) return denied;
  await revocarConexionCerebro(session.organizationId);
  const connection = await getConexionCerebroPublica(session.organizationId);
  return Response.json({ ok: true, connection }, { headers: sinCache() });
});
