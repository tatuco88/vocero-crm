import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import { getSql } from "@/lib/db";

/**
 * Bus local por organización con fanout entre procesos mediante PostgreSQL.
 * Publicar SIEMPRE después del commit de BD.
 */

export type SseEvent =
  | { type: "message.new"; data: { conversationId: string; message: unknown } }
  | {
      type: "message.status";
      data: {
        conversationId: string;
        messageId: string;
        status: string;
        /** Motivo del fallo, presente solo cuando status = "failed". */
        error?: string | null;
      };
    }
  /**
   * 044 — El adjunto de un mensaje terminó de descargarse (o falló): sin
   * esto la burbuja se quedaba en «descargando…» hasta recargar.
   */
  | {
      type: "message.media";
      data: { conversationId: string; messageId: string; media: unknown };
    }
  /** 074 — Un mensaje se editó (texto o pie): se pinta el nuevo y la marca. */
  | {
      type: "message.updated";
      data: {
        conversationId: string;
        messageId: string;
        text: string | null;
        /** Pie nuevo si lo editado fue el de un adjunto; si no, null. */
        caption: string | null;
        editedAt: string;
        originalText: string | null;
      };
    }
  | { type: "conversation.updated"; data: { conversation: unknown } }
  /** 026 — alguien del equipo eliminó la conversación: se quita de la bandeja. */
  | {
      type: "conversation.deleted";
      data: { conversationId: string; contactId: string; contactDeleted: boolean };
    }
  /** 050 — una nota interna nueva o borrada: el hilo abierto la pinta o la quita. */
  | { type: "note.new"; data: { conversationId: string; note: unknown } }
  /** 072 — Cambiaron las reacciones de un mensaje (del cliente o del equipo). */
  | {
      type: "reaction.updated";
      data: { conversationId: string; messageId: string; reactions: unknown };
    }
  | { type: "note.deleted"; data: { conversationId: string; noteId: string } }
  /** 015 — algo cambió en la agenda: la pantalla de Citas se refresca sola. */
  | { type: "booking.updated"; data: { bookingId: string } }
  | {
      type: "lab.run";
      data: {
        runId: string;
        status: string;
        progress: { done: number; total: number };
        score?: number | null;
      };
    }
  | {
      /** 085 — puesta al día después de un corte del listener o payload grande. */
      type: "connection.resync";
      data: { reason: "listener_reconnected" | "event_too_large" };
    };

const CHANNEL = "vocero_sse_events";
const MAX_PAYLOAD_BYTES = 7000;
const EVENT_TYPES = new Set([
  "message.new",
  "message.status",
  "message.media",
  "message.updated",
  "conversation.updated",
  "conversation.deleted",
  "note.new",
  "note.deleted",
  "reaction.updated",
  "booking.updated",
  "lab.run",
  "connection.resync",
]);

const globalForBus = globalThis as unknown as {
  __voceroBus?: EventEmitter;
  __voceroPublisherId?: string;
  __voceroSharedBusStarted?: boolean;
  __voceroSharedBusWarned?: boolean;
  __voceroSharedBusRetry?: ReturnType<typeof setTimeout>;
};

function publisherId(): string {
  if (!globalForBus.__voceroPublisherId) globalForBus.__voceroPublisherId = randomUUID();
  return globalForBus.__voceroPublisherId;
}

function getBus(): EventEmitter {
  if (!globalForBus.__voceroBus) {
    const bus = new EventEmitter();
    bus.setMaxListeners(200);
    globalForBus.__voceroBus = bus;
  }
  return globalForBus.__voceroBus;
}

export function publish(organizationId: string, event: SseEvent): void {
  let eventToSend = event;
  let payload: string;
  try {
    const body = { organizationId, publisherId: publisherId(), event };
    payload = JSON.stringify(body);
    if (Buffer.byteLength(payload, "utf8") > MAX_PAYLOAD_BYTES) {
      eventToSend = eventoResync("event_too_large");
      payload = JSON.stringify({
        organizationId,
        publisherId: publisherId(),
        event: eventToSend,
      });
    }
  } catch {
    eventToSend = eventoResync("event_too_large");
    payload = JSON.stringify({
      organizationId,
      publisherId: publisherId(),
      event: eventToSend,
    });
  }
  getBus().emit(`org:${organizationId}`, eventToSend);
  iniciarBusCompartido();
  try {
    void getSql().notify(CHANNEL, payload).catch(() => avisarFalloCompartido());
  } catch {
    // El evento local ya salió. El SSE y el request no dependen de NOTIFY.
    avisarFalloCompartido();
  }
}

/** Escucha una vez por proceso; postgres-js vuelve a registrar LISTEN al reconectar. */
export function iniciarBusCompartido(): void {
  if (globalForBus.__voceroSharedBusStarted) return;
  globalForBus.__voceroSharedBusStarted = true;
  try {
    void getSql()
      .listen(CHANNEL, recibirNotificacion, () => {
        // También puede ser el primer LISTEN tras una caída al arrancar: si
        // ya hay streams locales, pudieron perder eventos mientras no había
        // conexión, así que los ponemos al día en cuanto queda escuchando.
        emitirResyncTodos();
      })
      .catch(() => {
        globalForBus.__voceroSharedBusStarted = false;
        avisarFalloCompartido();
        reintentarBusCompartido();
      });
  } catch {
    globalForBus.__voceroSharedBusStarted = false;
    avisarFalloCompartido();
    reintentarBusCompartido();
  }
}

function avisarFalloCompartido(): void {
  if (globalForBus.__voceroSharedBusWarned) return;
  globalForBus.__voceroSharedBusWarned = true;
  console.warn("[events] el bus compartido de PostgreSQL no está disponible");
}

function reintentarBusCompartido(): void {
  if (globalForBus.__voceroSharedBusRetry) return;
  globalForBus.__voceroSharedBusRetry = setTimeout(() => {
    globalForBus.__voceroSharedBusRetry = undefined;
    iniciarBusCompartido();
  }, 5000);
  globalForBus.__voceroSharedBusRetry.unref?.();
}

function recibirNotificacion(payload: string): void {
  let value: unknown;
  try {
    value = JSON.parse(payload);
  } catch {
    return;
  }
  if (!value || typeof value !== "object") return;
  const envelope = value as {
    organizationId?: unknown;
    publisherId?: unknown;
    event?: unknown;
  };
  if (
    typeof envelope.organizationId !== "string" ||
    envelope.organizationId.length === 0 ||
    typeof envelope.publisherId !== "string" ||
    envelope.publisherId === publisherId() ||
    !esEventoSse(envelope.event)
  ) return;
  getBus().emit(`org:${envelope.organizationId}`, envelope.event);
}

function esEventoSse(value: unknown): value is SseEvent {
  if (!value || typeof value !== "object") return false;
  const event = value as { type?: unknown; data?: unknown };
  return typeof event.type === "string" && EVENT_TYPES.has(event.type) &&
    Boolean(event.data) && typeof event.data === "object";
}

function emitirResyncTodos(): void {
  const bus = getBus();
  for (const name of bus.eventNames()) {
    if (typeof name === "string" && name.startsWith("org:")) {
      bus.emit(name, eventoResync("listener_reconnected"));
    }
  }
}

function eventoResync(reason: "listener_reconnected" | "event_too_large"): SseEvent {
  return { type: "connection.resync", data: { reason } };
}

export function subscribe(
  organizationId: string,
  listener: (event: SseEvent) => void
): () => void {
  iniciarBusCompartido();
  const bus = getBus();
  const channel = `org:${organizationId}`;
  bus.on(channel, listener);
  return () => bus.off(channel, listener);
}
