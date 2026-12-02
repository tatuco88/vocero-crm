"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Invitation = { invitationId: string; email: string; organizationName: string; expiresAt: string };

export function InvitationActivation() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [token, setToken] = useState("");
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "create">("create");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const invitationToken = fragment.get("token") ?? "";
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    setToken(invitationToken);
    if (!invitationToken) {
      setError("Este enlace no contiene una invitación válida.");
      setLoading(false);
      return;
    }
    void fetch("/api/invitations/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ token: invitationToken }),
    })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.error?.message ?? "La invitación no es válida.");
        return data as Invitation;
      })
      .then((data) => {
        setInvitation(data);
        setEmail(data.email);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "La invitación no es válida."))
      .finally(() => setLoading(false));
  }, []);

  async function aceptar() {
    if (!token || !invitation) return;
    setWorking(true);
    setError(null);
    const { error: acceptError } = await authClient.organization.acceptInvitation({
      invitationId: invitation.invitationId,
    });
    if (acceptError) {
      setError("No se pudo aceptar la invitación. Confirma que entraste con el correo invitado.");
      setWorking(false);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  async function iniciarSesion(event: React.FormEvent) {
    event.preventDefault();
    if (email.trim().toLowerCase() !== invitation?.email.toLowerCase()) {
      setError("Usa el correo al que se envió la invitación.");
      return;
    }
    setWorking(true);
    setError(null);
    const { error: loginError } = await authClient.signIn.email({ email, password });
    if (loginError) {
      setError("No se pudo iniciar sesión. Revisa el correo y la contraseña.");
      setWorking(false);
      return;
    }
    await aceptar();
  }

  async function crearCuenta(event: React.FormEvent) {
    event.preventDefault();
    if (!invitation || email.trim().toLowerCase() !== invitation.email.toLowerCase()) {
      setError("La cuenta debe usar el correo al que se envió la invitación.");
      return;
    }
    setWorking(true);
    setError(null);
    const response = await fetch("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        name,
        email: invitation.email,
        password,
        invitationToken: token,
      }),
    }).catch(() => null);
    const data = response ? await response.json().catch(() => null) : null;
    if (!response?.ok) {
      setError(data?.message ?? "No se pudo crear la cuenta. Si ya tienes una, inicia sesión.");
      setWorking(false);
      return;
    }
    await aceptar();
  }

  async function salirDeCuentaActual() {
    await authClient.signOut();
    router.refresh();
  }

  return (
    <Card className="shadow-md">
      <CardHeader>
        <CardTitle>Activar acceso</CardTitle>
        <CardDescription>
          {invitation
            ? `Invitación para ${invitation.organizationName}, dirigida a ${invitation.email}.`
            : "Confirma la invitación para continuar."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && <p className="text-sm text-text-3">Validando enlace…</p>}
        {!loading && invitation && sessionPending && <p className="text-sm text-text-3">Revisando sesión…</p>}
        {!loading && invitation && !sessionPending && session?.user && (
          session.user.email.toLowerCase() === invitation.email.toLowerCase() ? (
            <div className="space-y-3">
              <p className="text-sm text-text-2">Sesión iniciada como {session.user.email}.</p>
              <Button className="w-full" disabled={working} onClick={() => void aceptar()}>
                {working ? "Activando…" : "Aceptar invitación"}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-text-2">La sesión actual usa otro correo. Cierra sesión para continuar con el invitado.</p>
              <Button variant="outline" className="w-full" onClick={() => void salirDeCuentaActual()}>Cerrar sesión</Button>
            </div>
          )
        )}
        {!loading && invitation && !sessionPending && !session?.user && (
          <>
            <div className="flex gap-2 rounded-md bg-muted p-1">
              <Button type="button" variant={mode === "create" ? "default" : "ghost"} className="flex-1" onClick={() => setMode("create")}>Crear contraseña</Button>
              <Button type="button" variant={mode === "login" ? "default" : "ghost"} className="flex-1" onClick={() => setMode("login")}>Ya tengo cuenta</Button>
            </div>
            {mode === "create" ? (
              <form onSubmit={crearCuenta} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="invite-name">Tu nombre</Label>
                  <Input id="invite-name" required value={name} onChange={(event) => setName(event.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="invite-email">Correo invitado</Label>
                  <Input id="invite-email" type="email" required value={email} readOnly />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="invite-password">Contraseña</Label>
                  <Input id="invite-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
                </div>
                <Button className="w-full" type="submit" disabled={working}>{working ? "Activando…" : "Crear cuenta y entrar"}</Button>
              </form>
            ) : (
              <form onSubmit={iniciarSesion} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="invite-login-email">Correo invitado</Label>
                  <Input id="invite-login-email" type="email" required value={email} readOnly />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="invite-login-password">Contraseña</Label>
                  <Input id="invite-login-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
                </div>
                <Button className="w-full" type="submit" disabled={working}>{working ? "Activando…" : "Entrar y aceptar"}</Button>
              </form>
            )}
          </>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
