import { redirect } from "next/navigation";
import { getSessionOrNull, OrganizationSuspendedError } from "@/lib/auth/session";
import { guideFirst } from "@/server/onboarding/guide";

export const dynamic = "force-dynamic";

/**
 * La raíz decide a dónde se entra (issue #86): mientras falte un paso de la
 * guía de inicio o el agente siga apagado, a `/onboarding`; con todo listo,
 * a la Bandeja como siempre. Sin sesión, `/inbox` manda al login.
 */
export default async function Home() {
  let session: Awaited<ReturnType<typeof getSessionOrNull>> = null;
  try {
    session = await getSessionOrNull();
  } catch (error) {
    if (error instanceof OrganizationSuspendedError) redirect("/select-organization?suspended=1");
    throw error;
  }
  if (session && (await guideFirst(session))) redirect("/onboarding");
  redirect("/inbox");
}
