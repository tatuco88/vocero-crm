# Modelo de datos — Operación y capacidad

## `tenant_rate_limit`

Una fila por presupuesto de una organización. Es estado temporal operativo,
no actividad comercial ni log de peticiones.

| Columna | Tipo | Regla |
|---|---|---|
| `organization_id` | text FK → `organization.id` | `NOT NULL`, cascade al borrar tenant |
| `scope` | text enum | `bot_api`, `api_v1`, `api_v1_send`, `agent_simulate` |
| `tokens_milli` | integer | tokens disponibles en milésimas; entre 0 y capacidad × 1000 |
| `updated_at_ms` | bigint | instante Unix UTC de la última operación |
| `last_allowed` | boolean | resultado de la operación atómica recién ejecutada |

Clave primaria compuesta: (`organization_id`, `scope`). El token bucket se
actualiza con un único `INSERT … ON CONFLICT … DO UPDATE … RETURNING`, por lo
que dos procesos consumen la misma capacidad. La fila nunca contiene dirección
IP, llave de API, teléfono ni ID de usuario. La eliminación de la organización
elimina su estado.

No se agrega una tabla histórica de métricas. Los snapshots salen de agregados
sobre las tablas ya existentes:

- `message` + `conversation`: dirección, estado fallido y Phone Number ID de la
  línea para una ventana limitada.
- `webhook_event`: pendientes, en proceso, agotados, reintentos y antigüedad,
  siempre por tenant en la ruta privada.
- `dispatch` + `conversation`: pendientes, en vuelo, caducados y antigüedad,
  agrupados por tenant/línea.

## Migración

Migración aditiva `0039_operation_capacity`: tabla y clave compuesta de
límites, índice de mensajes por organización/fecha para agregaciones. Sin
backfill ni modificación de las filas actuales.
