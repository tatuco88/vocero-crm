"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type OrganizationOption = { id: string; name: string; status: "active" | "suspended" };

export function OrganizationSwitcher() {
  const router = useRouter();
  const [organizations, setOrganizations] = useState<OrganizationOption[]>([]);
  const [activeId, setActiveId] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void fetch("/api/organizations", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as {
          activeOrganizationId: string | null;
          organizations: OrganizationOption[];
        };
      })
      .then((data) => {
        if (!vigente || !data) return;
        setOrganizations(data.organizations);
        setActiveId(data.activeOrganizationId ?? "");
      })
      .catch(() => {
        if (vigente) setError("No se pudieron cargar las organizaciones");
      });
    return () => {
      vigente = false;
    };
  }, []);

  async function cambiar(organizationId: string) {
    setError(null);
    const response = await fetch("/api/organizations/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId }),
    }).catch(() => null);
    if (!response?.ok) {
      setError("No se pudo cambiar de organización");
      return;
    }
    setActiveId(organizationId);
    router.refresh();
  }

  if (organizations.length < 2) return null;

  return (
    <div className="space-y-1 px-2.5 py-2">
      <label htmlFor="organization-switcher" className="kicker block">
        Organización
      </label>
      <select
        id="organization-switcher"
        value={activeId}
        onChange={(event) => void cambiar(event.target.value)}
        className="w-full rounded-md border border-border bg-background px-2.5 py-2 text-sm text-foreground"
      >
        {organizations.map((organization) => (
          <option
            key={organization.id}
            value={organization.id}
            disabled={organization.status !== "active"}
          >
            {organization.name}{organization.status === "suspended" ? " · suspendida" : ""}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
