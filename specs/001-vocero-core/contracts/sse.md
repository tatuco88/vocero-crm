# Contrato: Canal SSE de la bandeja

Ruta: `GET /api/events` (autenticada por sesión; scope = organización del usuario).
`export const dynamic = 'force-dynamic'`.

Headers de respuesta (obligatorios, exactos):

```
Content-Type: text/event-stream
Cache-Control: no-cache, no-transform
X-Accel-Buffering: no
Connection: keep-alive
```

- **Heartbeat**: comentario `: ping\n\n` cada ~25s (mantiene vivo el stream detrás de
  Caddy/Traefik y proxies intermedios).
- **Eventos** (`event: <tipo>`, `data: <json>`, `id: <epoch_ms>`):
  - `message.new` — `{ conversationId, message: {...} }` (nunca de conversaciones `is_test`)
  - `message.status` — `{ conversationId, messageId, status }`
  - `conversation.updated` — `{ conversation: {...} }` (handoff, unread, last_message_at)
  - `lab.run` — `{ runId, status, progress: {done, total}, score? }`
  - **085** `connection.resync` — `{ reason: "listener_reconnected" | "event_too_large" }`;
    el cliente hace catch-up de la bandeja y el hilo abierto.
  - **050** `note.new` — `{ conversationId, note: NotaDto }`: una nota interna nueva
    (la escribe el equipo; el cliente nunca la ve). El campo `note.puedeBorrar` viene
    calculado para el autor: quien la recibe relee `GET /api/conversations/{id}/notes`.
  - **050** `note.deleted` — `{ conversationId, noteId }`.
- **Catch-up**: el cliente manda `Last-Event-ID` (o el front refetch desde su último
  `last_message_at`) al reconectar; el servidor NO garantiza replay — el cliente hace
  refetch de conversaciones/mensajes con `since=<timestamp>` al evento `open` tras una
  reconexión. EventSource reconecta solo (retry por defecto).
- **Bus interno**: EventEmitter por organización para entrega local, con fanout
  entre procesos mediante PostgreSQL `LISTEN/NOTIFY` (`server/events`); publicar
  tras commit de BD. No es una cola durable: al volver a escuchar, el proceso
  manda `connection.resync` a sus streams activos.
