# Plan — Operación y capacidad multiempresa

**Carril:** ciclo completo. Toca una tabla nueva y amplía el contrato SSE.

## Diseño

1. `tenant_rate_limit` almacena un token bucket por organización/scope, sin
   datos de usuario ni clave. El upsert de PostgreSQL calcula refill y consumo
   dentro de la misma escritura.
2. `src/server/operations/` obtiene snapshots agregados de mensajes, webhooks y
   despachos; no exporta contenido ni errores. Las rutas separan owner/admin de
   superadmin y usan listas de campos explícitas.
3. El estado de proceso usa `process.cpuUsage`, `process.memoryUsage`, uptime y
   lecturas best-effort de cgroup. El ping SQL se mide al responder al endpoint;
   no se persisten muestras.
4. El bus conserva EventEmitter local y suma Postgres.js `listen/notify`. Un
   `publisherId` evita doble entrega en el proceso de origen. Un tamaño seguro
   del payload convierte eventos grandes en `connection.resync`.
5. El handler SSE transmite `connection.resync`; el cliente reutiliza
   `onReconnect`. Los tipos de los otros eventos no se modifican.
6. El reclamo del worker de despacho se amplía de `principal` a cualquier
   organización activa. Webhooks/outbox se quedan como workers co-localizados.
   El piloto sigue con una réplica mientras Lab no tenga lease.

## Secuencia de implementación

1. Agregar schema e índice de consulta; generar/revisar migración
   `0039_operation_capacity`.
2. Implementar el token bucket atómico y su contrato de límite; integrar
   budgets de Bot API, API v1, envíos y simulación.
3. Implementar las consultas de métricas por tenant y plataforma, incluyendo
   estados/antigüedad y alertas, con pruebas de privacidad entre tenants.
4. Implementar el snapshot de recursos sin afectar `/api/health`.
5. Implementar Postgres LISTEN/NOTIFY, el evento `connection.resync`, el
   filtrado por tenant y el recovery al reconectar.
6. Quitar el filtro `principal` del reclamo de despacho; probar dos tenants y
   dos workers.
7. Añadir runbook, actualizar roadmap/AGENTS/README y ejecutar pruebas.

## Límites operativos

- No se introduce una biblioteca o servicio externo. `postgres` ya es el
  cliente SQL del proyecto.
- Una conexión LISTEN dedicada es por proceso; el despliegue multi-réplica
  queda prohibido hasta resolver ejecución durable del Laboratorio.
- Las consultas de métricas tienen ventana máxima de 30 días y usan índices
  org/fecha para que la pantalla operativa no lea el histórico completo.
- El reporte no captura actividad de CPU antes del primer muestreo; entonces
  `cpuProcessPercent`/`cpuCgroupPercent` son `null`.
- La información de cgroup se valida en Linux/Docker y puede faltar en el
  proveedor compartido. Se muestra como desconocida, no como cero.

## Gates

- Unitarias: token bucket (refill, bloqueo, ventana concurrente), privacidad y
  agregados/alertas; tipos SSE y payload grande; reconexión; despachos de tenant.
- PostgreSQL: instalación vacía y actualización desde fase 4, concurrencia de
  budget, LISTEN entre dos procesos, isolation de evento por tenant, reclamo
  concurrente de dispatch y consultas de métricas con datos mixtos.
- E2E: owner/admin consulta su operación; miembro denegado; superadmin recibe
  agregados sin líneas ni personas; el evento remoto actualiza Bandeja.
- `typecheck`, `lint`, Vitest, `build`, self-tests E2E y `git diff --check`.
