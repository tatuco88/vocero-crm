# Contrato — Operación, límites y SSE compartido

## Métricas de una organización

### `GET /api/settings/operations?window=24h|7d|30d`

Requiere sesión y rol `owner` o `admin`. Usa siempre la organización activa de
la sesión. `window` es opcional; default `7d`. Respuesta `no-store, private`:

```json
{
  "generatedAt": "2026-12-03T00:00:00.000Z",
  "window": "7d",
  "lines": [{
    "phoneNumberId": "…",
    "phoneNumber": "+1…",
    "status": "connected",
    "messages": { "in": 120, "out": 95, "failed": 2 },
    "dispatch": { "pending": 1, "inFlight": 0, "exhausted": 0, "oldestPendingSeconds": 12 }
  }],
  "unassigned": { "messages": { "in": 0, "out": 0, "failed": 0 } },
  "webhooks": { "pending": 0, "exhausted": 0, "retried": 2, "oldestPendingSeconds": null },
  "alerts": []
}
```

No devuelve texto, contacto, conversación, payload, raw error, token ni teléfono
de otros tenants. Un teléfono puede aparecer solo en la propia organización,
porque esa persona ya puede verlo en Ajustes → WhatsApp.

## Métricas de plataforma

### `GET /api/platform/operations?window=24h|7d|30d`

Requiere superadmin de instancia. Devuelve salud de proceso/BD y una lista de
conteos agregados por organización (`organizationId`, nombre, estado, totales
de mensajes, fallos y colas). No da detalle por línea ni une datos de personas.
La respuesta se marca `no-store, private`.

El bloque `runtime` puede incluir `uptimeSeconds`, `cpuProcessPercent`,
`cpuCgroupPercent`, `memoryRssBytes`, `memoryHeapUsedBytes`,
`memoryCgroupCurrentBytes`, `memoryCgroupLimitBytes`,
`databasePingMs`, `databaseConnections` y `databaseMaxConnections`. Cada dato no
visible en el host aparece como `null`; el endpoint no responde credenciales ni
configuración de conexión.

Las alertas tienen `code`, `severity` (`warning`/`critical`), `value` y
`threshold`; no llevan mensajes de error crudos.

## Token bucket por tenant

`consumeTenantBudget(organizationId, scope, {windowMs,max})` es interno. Los
scopes permitidos son `bot_api`, `api_v1`, `api_v1_send` y `agent_simulate`.
Cada intento consume como máximo un token mediante un upsert atómico; en API v1
se conserva además el límite local por llave. La respuesta no permitida se
traduce a HTTP 429 `rate_limited` con `Retry-After`. No se acepta un scope ni un
tenant desde el request.

## SSE compartido

La forma de los eventos existentes no cambia. Nuevo evento aditivo:

```text
event: connection.resync
data: {"reason":"listener_reconnected"}
```

El cliente invoca `onReconnect`, que vuelve a consultar la Bandeja y la
conversación abierta. El bus usa el canal interno PostgreSQL
`vocero_sse_events`; el JSON de notificación incluye `organizationId`,
`publisherId` y evento. Se descarta si falta organización o si no se reconoce
el tipo. Cada proceso reemite solo a la organización indicada y omite su propio
`publisherId`. Si el JSON serializado supera 7000 bytes, se publica
`connection.resync` sin el evento grande.

Los errores de notify se capturan; el emisor local conserva la entrega actual.
Al reconectar `postgres-js`, el callback `onlisten` pide catch-up a los streams
del proceso. SSE mantiene la revalidación de sesión/membresía existente.

## Workers y despliegue

- `webhook_event` y `dispatch` permanecen en Postgres y se reclaman con lease;
  el worker puede recoger trabajos de toda organización activa y resuelve el
  cerebro por organización antes de entregar.
- Workers siguen iniciándose con la única réplica web del piloto.
- El Laboratorio conserva su ejecución in-process; por ello esta fase no
  autoriza más de una réplica hasta que tenga reclamo/lease durable y una
  limpieza de huérfanos que no afecte a otra réplica viva.
