"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Send } from "lucide-react";
import type { TemplateDto } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Cuenta {{1}}..{{n}} igual que el servidor, para pedir sus valores. */
function countVariables(body: string): number {
  const found = new Set(
    Array.from(body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)).map((m) => m[1])
  );
  return found.size;
}

/**
 * Abrir conversación con quien nunca ha escrito.
 *
 * WhatsApp obliga a usar una plantilla aprobada para escribir primero; no es
 * una decisión del CRM. Si la ventana de 24 h está abierta, este panel ni se
 * muestra: gastar una plantilla ahí sería tirar dinero.
 */
export function StartConversation({
  contactId,
  onStarted,
}: {
  contactId: string;
  onStarted: (conversationId: string) => void;
}) {
  const [allTemplates, setAllTemplates] = useState<TemplateDto[] | null>(null);
  const [lines, setLines] = useState<{ phoneNumberId: string; displayPhoneNumber: string | null; wabaId: string; messagingAccountId: string | null }[] | null>(null);
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [vars, setVars] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [templateRes, lineRes] = await Promise.all([
        fetch("/api/templates").catch(() => null),
        fetch("/api/settings/whatsapp").catch(() => null),
      ]);
      const templateData = templateRes?.ok ? await templateRes.json() as { templates: TemplateDto[] } : { templates: [] };
      const lineData = lineRes?.ok ? await lineRes.json() as { connections?: typeof lines } : { connections: [] };
      const nextLines = lineData.connections ?? [];
      setAllTemplates(templateData.templates);
      setLines(nextLines);
      if (nextLines.length === 1) setPhoneNumberId(nextLines[0]!.phoneNumberId);
    })();
  }, []);

  const linea = lines?.find((l) => l.phoneNumberId === phoneNumberId) ?? null;
  const accountId = linea ? (linea.messagingAccountId || linea.wabaId) : null;
  const templates = allTemplates === null ? null : allTemplates.filter((t) => t.status === "approved" && t.accountId === accountId);
  const elegida = templates?.find((t) => t.id === templateId) ?? null;
  const nVars = elegida ? countVariables(elegida.body) : 0;

  useEffect(() => {
    if (templates?.length && !templates.some((t) => t.id === templateId)) {
      setTemplateId(templates[0]!.id);
      setVars([]);
    }
  }, [templates, templateId]);

  async function enviar() {
    setEnviando(true);
    setError(null);
    const res = await fetch(`/api/contacts/${contactId}/start-conversation`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        templateId,
        phoneNumberId,
        variables: nVars > 0 ? vars.slice(0, nVars) : undefined,
      }),
    }).catch(() => null);
    setEnviando(false);
    const data = (await res?.json().catch(() => null)) as
      | { error?: { message?: string }; conversationId?: string }
      | null;
    if (!res?.ok) {
      // El fallo de Meta se explica aquí mismo (plantilla en pausa, número
      // que no la recibe…) en vez de perderse.
      setError(data?.error?.message ?? "No se pudo iniciar la conversación");
      return;
    }
    onStarted(data?.conversationId ?? "");
  }

  if (templates === null || lines === null) {
    return <p className="text-xs text-text-3">Cargando plantillas…</p>;
  }

  if (lines.length === 0) {
    return <p className="text-xs text-text-3">Conecta primero un número de WhatsApp en Configuración.</p>;
  }

  if (lines.length > 1 && !phoneNumberId) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-text-3">Elige el número desde el que iniciarás este chat.</p>
        <select value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value)} aria-label="Número de WhatsApp para iniciar" className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm">
          <option value="">Selecciona el número de WhatsApp</option>
          {lines.map((l) => <option key={l.phoneNumberId} value={l.phoneNumberId}>{l.displayPhoneNumber ?? l.phoneNumberId}</option>)}
        </select>
      </div>
    );
  }

  if (templates.length === 0 && lines.length > 1) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-text-3">No hay plantillas aprobadas para esta cuenta. También puedes cambiar el número.</p>
        <select value={phoneNumberId} onChange={(e) => { setPhoneNumberId(e.target.value); setTemplateId(""); setVars([]); }} aria-label="Número de WhatsApp para iniciar" className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm">
          {lines.map((l) => <option key={l.phoneNumberId} value={l.phoneNumberId}>{l.displayPhoneNumber ?? l.phoneNumberId}</option>)}
        </select>
        <Link href="/settings/templates" className="text-xs underline">Administrar plantillas</Link>
      </div>
    );
  }

  if (templates.length === 0) {
    return (
      <div className="rounded-md border border-dashed bg-subtle px-3 py-2.5">
        <p className="text-[13px]">
          Esta persona nunca te ha escrito, así que WhatsApp solo permite
          contactarla con una <strong>plantilla aprobada</strong>, y todavía no
          tienes ninguna.
        </p>
        <Link href="/settings/templates">
          <Button size="sm" variant="secondary" className="mt-2">
            Ir a plantillas
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-text-3">
        Nunca te ha escrito: para iniciar hay que usar una plantilla aprobada.
      </p>
      {lines.length > 1 && (
        <select value={phoneNumberId} onChange={(e) => { setPhoneNumberId(e.target.value); setTemplateId(""); setVars([]); }} aria-label="Número de WhatsApp para iniciar" className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm">
          <option value="">Selecciona el número de WhatsApp</option>
          {lines.map((l) => <option key={l.phoneNumberId} value={l.phoneNumberId}>{l.displayPhoneNumber ?? l.phoneNumberId}</option>)}
        </select>
      )}
      <select
        value={templateId}
        onChange={(e) => {
          setTemplateId(e.target.value);
          setVars([]);
        }}
        aria-label="Plantilla para iniciar"
        className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm"
      >
        {templates.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} ({t.language})
          </option>
        ))}
      </select>

      {elegida && (
        <p className="rounded-md border bg-subtle px-3 py-2 text-[12px] text-text-2">
          {elegida.body}
        </p>
      )}

      {Array.from({ length: nVars }, (_, i) => (
        <Input
          key={i}
          value={vars[i] ?? ""}
          aria-label={`Valor de la variable ${i + 1}`}
          placeholder={`Valor de {{${i + 1}}}`}
          onChange={(e) => {
            const next = [...vars];
            next[i] = e.target.value;
            setVars(next);
          }}
        />
      ))}

      <Button
        size="sm"
        disabled={enviando || !templateId || vars.slice(0, nVars).some((v) => !v?.trim())}
        onClick={() => void enviar()}
      >
        <Send className="mr-1.5 h-3.5 w-3.5" strokeWidth={1.7} />
        {enviando ? "Enviando…" : "Iniciar conversación"}
      </Button>
      {error && <p className="text-xs text-danger-text">{error}</p>}
    </div>
  );
}
