import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { getDb, schema } from "@/lib/db";
import { apiError } from "@/lib/api";

export async function isInstanceAdmin(userId: string): Promise<boolean> {
  const [admin] = await getDb()
    .select({ userId: schema.instanceAdmin.userId })
    .from(schema.instanceAdmin)
    .where(eq(schema.instanceAdmin.userId, userId))
    .limit(1);
  return Boolean(admin);
}

/** Puerta de las rutas de administración de instalación, fuera de un tenant. */
export async function requireInstanceAdmin(): Promise<
  { ok: true; userId: string } | { ok: false; response: Response }
> {
  const session = await leerSesion(await headers());
  if (!session) {
    return {
      ok: false,
      response: apiError(401, "unauthorized", "No autenticado"),
    };
  }
  if (!(await isInstanceAdmin(session.user.id))) {
    return {
      ok: false,
      response: apiError(403, "forbidden", "Acceso reservado al administrador de la instalación"),
    };
  }
  return { ok: true, userId: session.user.id };
}
