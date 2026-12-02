import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { PlatformOrganizations } from "@/components/platform-organizations";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { isInstanceAdmin } from "@/server/auth/plataforma";

export const dynamic = "force-dynamic";

export default async function PlatformOrganizationsPage() {
  const session = await leerSesion(await headers());
  if (!session) redirect("/login");
  if (!(await isInstanceAdmin(session.user.id))) redirect("/");
  return <PlatformOrganizations />;
}
