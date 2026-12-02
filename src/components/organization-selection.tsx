"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { authClient } from "@/lib/auth/client";

type OrganizationOption = { id: string; name: string; status: "active" | "suspended" };

export function OrganizationSelection({ suspended = false }: { suspended?: boolean }) {
  const router = useRouter();
  const [organizations, setOrganizations] = useState<OrganizationOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [changing, setChanging] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void fetch("/api/organizations", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/login");
          return null;
        }
        if (!response.ok) throw new Error("No se pudieron cargar las organizaciones");
        return (await response.json()) as { organizations: OrganizationOption[] };
      })
      .then((data) => {
        if (vigente && data) setOrganizations(data.organizations);
      })
      .catch(() => {
        if (vigente) setError("No se pudieron cargar las organizaciones.");
      })
      .finally(() => {
        if (vigente) setLoading(false);
      });
    return () => {
      vigente = false;
    };
  }, [router]);

  async function seleccionar(organizationId: string) {
    setChanging(organizationId);
    setError(null);
    const response = await fetch("/api/organizations/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId }),
    }).catch(() => null);
    if (!response?.ok) {
      setError("No tienes acceso a esa organización o está suspendida.");
      setChanging(null);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  async function cerrarSesion() {
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  }

  const disponibles = organizations.filter((organization) => organization.status === "active");

  return (
    <Card className="shadow-md">
      <CardHeader>
        <CardTitle>Elige una organización</CardTitle>
        <CardDescription>
          {suspended
            ? "La organización que tenías abierta está suspendida. Puedes cambiar a otro negocio al que pertenezcas."
            : "Selecciona el negocio que vas a atender."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading && <p className="text-sm text-text-3">Cargando…</p>}
        {!loading && disponibles.length === 0 && (
          <p className="text-sm text-text-2">
            No tienes otra organización activa. Contacta al administrador de la instalación.
          </p>
        )}
        {disponibles.map((organization) => (
          <Button
            key={organization.id}
            type="button"
            variant="outline"
            className="w-full justify-between"
            disabled={changing !== null}
            onClick={() => void seleccionar(organization.id)}
          >
            {organization.name}
            <span className="text-xs text-text-3">
              {changing === organization.id ? "Abriendo…" : "Entrar"}
            </span>
          </Button>
        ))}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="button" variant="ghost" className="w-full" onClick={() => void cerrarSesion()}>
          Cerrar sesión
        </Button>
      </CardContent>
    </Card>
  );
}
