"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, KeyRound, RefreshCw, Unplug } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Conexion = {
  dispatchUrl: string | null;
  healthUrl: string | null;
  keyConfigured: boolean;
  keyPrefix: string | null;
  keyLast4: string | null;
  source: "organization" | "legacy";
  updatedAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

type Mensaje = { kind: "ok" | "error" | "info"; text: string };

export function BrainClient() {
  const [connection, setConnection] = useState<Conexion | null>(null);
  const [dispatchUrl, setDispatchUrl] = useState("");
  const [healthUrl, setHealthUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"save" | "rotate" | "revoke" | null>(null);
  const [message, setMessage] = useState<Mensaje | null>(null);
  const [secretOnce, setSecretOnce] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/settings/brain", { cache: "no-store" }).catch(() => null);
    if (!response?.ok) {
      setMessage({ kind: "error", text: await readError(response, "No se pudo cargar la conexión del cerebro.") });
      setLoading(false);
      return;
    }
    const data = (await response.json()) as { connection: Conexion | null };
    setConnection(data.connection);
    setDispatchUrl(data.connection?.dispatchUrl ?? "");
    setHealthUrl(data.connection?.healthUrl ?? "");
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function readError(response: Response | null, fallback: string) {
    const data = (await response?.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    return data?.error?.message ?? fallback;
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("save");
    setMessage(null);
    setSecretOnce(null);
    const response = await fetch("/api/settings/brain", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dispatchUrl, healthUrl: healthUrl.trim() || null }),
    }).catch(() => null);
    setBusy(null);
    if (!response?.ok) {
      setMessage({ kind: "error", text: await readError(response, "No se pudo guardar la conexión.") });
      return;
    }
    const data = (await response.json()) as { connection: Conexion; apiKey?: string | null };
    setConnection(data.connection);
    setDispatchUrl(data.connection.dispatchUrl ?? "");
    setHealthUrl(data.connection.healthUrl ?? "");
    if (data.apiKey) {
      setSecretOnce(data.apiKey);
      setMessage({ kind: "info", text: "Conexión guardada. Copia esta llave y configúrala en tu cerebro; solo se mostrará ahora." });
    } else {
      setMessage({ kind: "ok", text: "Conexión guardada." });
    }
  }

  async function rotate() {
    if (!window.confirm("La llave actual dejará de funcionar inmediatamente. Actualiza CRM_BOT_API_KEY en el cerebro en cuanto copies la nueva. ¿Rotar ahora?")) return;
    setBusy("rotate");
    setMessage(null);
    setSecretOnce(null);
    const response = await fetch("/api/settings/brain/rotate", { method: "POST" }).catch(() => null);
    setBusy(null);
    if (!response?.ok) {
      setMessage({ kind: "error", text: await readError(response, "No se pudo rotar la llave.") });
      return;
    }
    const data = (await response.json()) as { connection: Conexion; apiKey: string };
    setConnection(data.connection);
    setSecretOnce(data.apiKey);
    setMessage({ kind: "info", text: "Llave rotada. La anterior ya no autentica; actualiza el secreto del cerebro ahora." });
  }

  async function revoke() {
    if (!window.confirm("Se revocará la llave y el cerebro dejará de autenticar y recibir turnos. Las conversaciones se conservan. ¿Continuar?")) return;
    setBusy("revoke");
    setMessage(null);
    setSecretOnce(null);
    const response = await fetch("/api/settings/brain", { method: "DELETE" }).catch(() => null);
    setBusy(null);
    if (!response?.ok) {
      setMessage({ kind: "error", text: await readError(response, "No se pudo revocar la llave.") });
      return;
    }
    const data = (await response.json()) as { connection: Conexion };
    setConnection(data.connection);
    setDispatchUrl(data.connection.dispatchUrl ?? "");
    setHealthUrl(data.connection.healthUrl ?? "");
    setMessage({ kind: "ok", text: "Llave revocada. Para reconectar, guarda la URL y se generará una llave nueva." });
  }

  async function copySecret() {
    if (!secretOnce) return;
    try {
      await navigator.clipboard.writeText(secretOnce);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setMessage({ kind: "error", text: "No se pudo copiar. Selecciona la llave y cópiala manualmente." });
    }
  }

  if (loading) return <p className="text-sm text-muted-foreground">Cargando conexión…</p>;

  return (
    <div className="max-w-3xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Conexión del cerebro</CardTitle>
          <CardDescription>
            Define a qué servicio propio se envían los turnos de esta organización. La URL y la llave no se comparten con otros negocios.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {connection?.source === "legacy" && (
            <div className="rounded-md border bg-subtle p-3 text-sm" role="status">
              Esta organización todavía usa las variables heredadas de la instalación. Al guardar, la llave actual se cifra y queda asociada solo a esta organización.
            </div>
          )}

          {connection && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3" data-brain-connection={connection.keyConfigured ? "connected" : "revoked"}>
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {connection.keyConfigured ? "Llave configurada" : "Sin llave activa"}
                  {connection.keyConfigured && connection.keyLast4 ? <> · <code className="font-mono">••••{connection.keyLast4}</code></> : null}
                </p>
                <p className="mt-0.5 break-all text-xs text-muted-foreground">
                  {connection.source === "legacy" ? "Compatibilidad de la instalación original" : connection.dispatchUrl ?? "No hay URL de despacho"}
                </p>
              </div>
              <Badge variant={connection.keyConfigured ? "success" : "secondary"}>
                {connection.keyConfigured ? "Conectado" : "Desconectado"}
              </Badge>
            </div>
          )}

          <form onSubmit={save} className="space-y-4" aria-labelledby="brain-form-title">
            <h4 id="brain-form-title" className="text-sm font-semibold">Destino del servicio</h4>
            <div className="space-y-1.5">
              <Label htmlFor="brain-dispatch-url">URL de despacho <span aria-hidden="true">*</span></Label>
              <Input
                id="brain-dispatch-url"
                name="dispatchUrl"
                type="url"
                inputMode="url"
                autoComplete="url"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={2048}
                value={dispatchUrl}
                onChange={(event) => setDispatchUrl(event.target.value)}
                placeholder="http://nea:8000/vocero/dispatch"
                aria-describedby="brain-dispatch-help"
              />
              <p id="brain-dispatch-help" className="text-xs text-muted-foreground">
                HTTP o HTTPS, sin usuario ni contraseña. Los contenedores de la misma red pueden usar su nombre interno.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="brain-health-url">URL de salud <span className="text-muted-foreground">(opcional)</span></Label>
              <Input
                id="brain-health-url"
                name="healthUrl"
                type="url"
                inputMode="url"
                autoComplete="url"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={2048}
                value={healthUrl}
                onChange={(event) => setHealthUrl(event.target.value)}
                placeholder="https://nea.ejemplo.com/health"
                aria-describedby="brain-health-help"
              />
              <p id="brain-health-help" className="text-xs text-muted-foreground">
                Si la dejas vacía, el CRM consulta <code className="font-mono">/health</code> en el mismo origen de despacho.
              </p>
            </div>

            {message && (
              <p role={message.kind === "error" ? "alert" : "status"} className={message.kind === "error" ? "text-sm text-danger-text" : message.kind === "ok" ? "text-sm text-success-text" : "text-sm text-muted-foreground"}>
                {message.text}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy !== null}>
                {busy === "save" ? "Guardando…" : "Guardar conexión"}
              </Button>
              {connection?.keyConfigured && (
                <>
                  <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void rotate()}>
                    <RefreshCw aria-hidden className="h-4 w-4" />
                    {busy === "rotate" ? "Rotando…" : "Rotar llave"}
                  </Button>
                  <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void revoke()}>
                    <Unplug aria-hidden className="h-4 w-4" />
                    {busy === "revoke" ? "Revocando…" : "Revocar llave"}
                  </Button>
                </>
              )}
            </div>
          </form>

          {secretOnce && (
            <section aria-labelledby="brain-secret-title" className="space-y-2 rounded-md border border-warning-soft bg-warning-tint p-4" data-secret-once>
              <h4 id="brain-secret-title" className="flex items-center gap-2 text-sm font-semibold text-warning-text">
                <KeyRound aria-hidden className="h-4 w-4" /> Copia esta llave ahora
              </h4>
              <p className="text-sm text-warning-text">
                Configúrala en el servicio externo como <code className="font-mono">CRM_BOT_API_KEY</code>. No volverá a mostrarse completa.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input aria-label="Llave nueva del cerebro" readOnly value={secretOnce} className="font-mono text-xs" />
                <Button type="button" variant="outline" className="min-h-11 shrink-0" onClick={() => void copySecret()}>
                  {copied ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}
                  {copied ? "Copiada" : "Copiar llave"}
                </Button>
              </div>
            </section>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        La llave se cifra en el CRM y la UI solo conserva el prefijo y los últimos cuatro caracteres. Al rotarla, la anterior se invalida inmediatamente y hay que actualizar el servicio externo.
      </p>
    </div>
  );
}
