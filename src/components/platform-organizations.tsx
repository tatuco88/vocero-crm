"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type OrganizationRow = {
  id: string;
  name: string;
  status: "active" | "suspended";
  ownerEmail: string | null;
  invitation: { email: string; status: string; expiresAt: string } | null;
};

type OneTimeLink = { url: string; email: string; expiresAt: string };

export function PlatformOrganizations() {
  const [organizations, setOrganizations] = useState<OrganizationRow[]>([]);
  const [name, setName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [oneTimeLink, setOneTimeLink] = useState<OneTimeLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setLoading(true);
    const response = await fetch("/api/platform/organizations", { cache: "no-store" }).catch(() => null);
    if (!response?.ok) {
      setError("No se pudo cargar la lista de organizaciones.");
      setLoading(false);
      return;
    }
    const data = (await response.json()) as { organizations: OrganizationRow[] };
    setOrganizations(data.organizations);
    setLoading(false);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function crear(event: React.FormEvent) {
    event.preventDefault();
    setWorking(true);
    setError(null);
    setMessage(null);
    const response = await fetch("/api/platform/organizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, ownerEmail }),
    }).catch(() => null);
    const data = response ? await response.json().catch(() => null) : null;
    if (!response?.ok || !data?.activationUrl) {
      setError(data?.error?.message ?? "No se pudo crear la organización.");
      setWorking(false);
      return;
    }
    setOneTimeLink({
      url: data.activationUrl,
      email: data.invitation.email,
      expiresAt: data.invitation.expiresAt,
    });
    setName("");
    setOwnerEmail("");
    await cargar();
    setWorking(false);
  }

  async function cambiarEstado(organization: OrganizationRow) {
    setWorking(true);
    setError(null);
    const status = organization.status === "active" ? "suspended" : "active";
    const response = await fetch(`/api/platform/organizations/${organization.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }).catch(() => null);
    if (!response?.ok) setError("No se pudo cambiar el estado.");
    else setMessage(`${organization.name}: ${status === "active" ? "reactivada" : "suspendida"}.`);
    await cargar();
    setWorking(false);
  }

  async function emitirDeNuevo(organization: OrganizationRow) {
    setWorking(true);
    setError(null);
    setMessage(null);
    const response = await fetch(`/api/platform/organizations/${organization.id}/invitations`, {
      method: "POST",
    }).catch(() => null);
    const data = response ? await response.json().catch(() => null) : null;
    if (!response?.ok || !data?.activationUrl) {
      setError(data?.error?.message ?? "No se pudo emitir otra invitación.");
    } else {
      setOneTimeLink({
        url: data.activationUrl,
        email: data.invitation.email,
        expiresAt: data.invitation.expiresAt,
      });
      setMessage("La invitación anterior fue cancelada y se generó un enlace nuevo.");
      await cargar();
    }
    setWorking(false);
  }

  async function cancelarInvitacion(organization: OrganizationRow) {
    setWorking(true);
    setError(null);
    const response = await fetch(`/api/platform/organizations/${organization.id}/invitations`, {
      method: "DELETE",
    }).catch(() => null);
    if (!response?.ok) setError("No se pudo cancelar la invitación.");
    else setMessage("La invitación pendiente fue cancelada.");
    await cargar();
    setWorking(false);
  }

  async function copiarEnlace() {
    if (!oneTimeLink) return;
    try {
      await navigator.clipboard.writeText(oneTimeLink.url);
      setMessage("Enlace copiado. Envíalo solo al correo invitado.");
    } catch {
      setError("El navegador no permitió copiar el enlace; selecciónalo y cópialo manualmente.");
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="kicker">Administración de instalación</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Organizaciones</h1>
          <p className="mt-1 text-sm text-text-3">
            Crea los espacios de cada cliente. Esta pantalla solo muestra datos administrativos.
          </p>
        </div>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>Volver al CRM</Link>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Crear una organización</CardTitle>
          <CardDescription>
            El dueño recibirá un enlace de activación de un solo uso, válido durante 48 horas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={crear} className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="org-name">Nombre del negocio</Label>
              <Input id="org-name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="owner-email">Correo del dueño</Label>
              <Input id="owner-email" type="email" required maxLength={320} value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} />
            </div>
            <Button type="submit" disabled={working}>{working ? "Procesando…" : "Crear e invitar"}</Button>
          </form>
        </CardContent>
      </Card>

      {oneTimeLink && (
        <Card className="border-primary/50">
          <CardHeader>
            <CardTitle>Enlace de activación — se muestra una sola vez</CardTitle>
            <CardDescription>
              Destinatario: {oneTimeLink.email}. Vence: {new Date(oneTimeLink.expiresAt).toLocaleString()}.
              Comparte el enlace únicamente con esa persona.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input readOnly value={oneTimeLink.url} aria-label="Enlace de activación" />
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void copiarEnlace()}>Copiar enlace</Button>
              <Button type="button" variant="outline" onClick={() => setOneTimeLink(null)}>Ocultar enlace</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {(error || message) && (
        <p role="status" className={error ? "text-sm text-destructive" : "text-sm text-text-2"}>
          {error ?? message}
        </p>
      )}

      <section className="space-y-3" aria-labelledby="organizations-list-title">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="organizations-list-title" className="text-lg font-semibold">Negocios registrados</h2>
          <span className="text-sm text-text-3">{organizations.length}</span>
        </div>
        {loading && <p className="text-sm text-text-3">Cargando…</p>}
        {!loading && organizations.length === 0 && (
          <Card><CardContent className="py-6 text-sm text-text-3">Todavía no hay organizaciones.</CardContent></Card>
        )}
        {organizations.map((organization) => {
          const pending = organization.invitation?.status === "pending" &&
            new Date(organization.invitation.expiresAt).getTime() > Date.now();
          const ownerExists = Boolean(organization.ownerEmail);
          return (
            <Card key={organization.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold">{organization.name}</h3>
                  <p className="mt-1 text-sm text-text-3">
                    {organization.ownerEmail ?? organization.invitation?.email ?? "Dueño pendiente"} · {organization.status === "active" ? "Activa" : "Suspendida"}
                  </p>
                  {organization.invitation && !ownerExists && (
                    <p className="mt-1 text-xs text-text-3">
                      Invitación {pending ? "pendiente" : organization.invitation.status === "accepted" ? "aceptada" : "vencida o cancelada"}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {!ownerExists && organization.invitation?.status !== "accepted" && (
                    <>
                      {pending && <Button type="button" variant="outline" disabled={working} onClick={() => void cancelarInvitacion(organization)}>Cancelar invitación</Button>}
                      <Button type="button" variant="outline" disabled={working} onClick={() => void emitirDeNuevo(organization)}>Emitir enlace nuevo</Button>
                    </>
                  )}
                  <Button type="button" variant="outline" disabled={working} onClick={() => void cambiarEstado(organization)}>
                    {organization.status === "active" ? "Suspender" : "Reactivar"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>
    </div>
  );
}
