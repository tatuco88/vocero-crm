# Investigación — Operación y capacidad multiempresa

## Código y decisiones existentes

- La instancia ya tiene `/api/health`, que confirma PostgreSQL, versión,
  banderas, escritura de medios y conteo global de webhooks. No conviene
  convertirlo en un panel de datos: sigue siendo el healthcheck público del
  contenedor.
- Los errores Meta están en `message.status/error`, y sus mensajes no deben
  copiarse a la respuesta operativa. Webhooks y despacho ya tienen tablas con
  estado, intentos, lease, hora de reintento y retención; se agregan esas filas
  por SQL en vez de escribir métricas duplicadas.
- `checkRateLimit` y `enCurso` son mapas/conjuntos del proceso. Bot y API v1 ya
  tienen límites por organización/llave, pero cada réplica tendría su propia
  cuenta.
- `src/server/events/bus.ts` emite por `EventEmitter` en el proceso. Al usar
  más de una réplica, una suscripción puede vivir en proceso A y el cambio
  publicarse en B.
- `dispatch/outbox.ts` protege los reclamos con leases de Postgres, pero su
  query de candidatos filtra `organization.slug = 'principal'`; eso contradice
  la configuración del cerebro por organización. `webhook_event` sí almacena
  el tenant en cada fila y reclama por lease.
- `cleanupOrphanRuns()` marca como fallida cualquier corrida del Laboratorio
  que siga `running` en cada arranque. Como el Laboratorio corre dentro del
  proceso web sin lease, el piloto conserva una única réplica hasta resolver
  esa ejecución durable.

## Decisiones

- Las métricas de negocio se leen de mensajes, conversaciones, `webhook_event`
  y `dispatch`; no se almacenan ni incluyen datos de contenido.
- Tenant: una ruta de Ajustes para owner/admin, acotada a su organización. La
  ruta de plataforma expone agregados por organización y recursos de proceso,
  sin lista de líneas ni tablas de personas.
- Los presupuestos de solicitudes de tenant usan token bucket atómico en
  PostgreSQL: una fila por organización y scope; no guarda IP ni llave. Los
  límites anónimos continúan locales y por IP.
- PostgreSQL `LISTEN/NOTIFY` da la fanout compartida sin sumar Redis ni un
  servicio externo. El bus actual sigue entregando de inmediato al mismo
  proceso; el mensaje de NOTIFY incluye organización, evento e ID de proceso.
  Una instancia ignora su propio aviso.
- Si el listener se vuelve a registrar o un evento supera el tamaño seguro del
  payload, se manda `connection.resync`. El cliente lo procesa con el mismo
  catch-up que ya ejecuta tras reconectar el SSE.
- El runbook mantiene una sola réplica web durante el piloto. La fanout SSE y
  los leases de webhook/despacho son cimientos, no una declaración de que el
  Laboratorio sea distribuido.
- El endpoint de recursos devuelve RSS/heap del proceso, CPU del proceso o del
  cgroup si se puede medir, memoria/CPU de cgroup si está visible, ping SQL y
  conexiones de la BD si el usuario puede consultarlas. `null` significa que
  el runtime no expone ese dato.

## Referencias primarias

- Postgres.js documenta que `listen` mantiene una conexión dedicada, vuelve a
  conectar con espera y que los avisos durante la desconexión se pierden; su
  callback `onlisten` permite solicitar catch-up:
  <https://github.com/porsager/postgres#listen--notify>
- PostgreSQL 16 documenta que LISTEN/NOTIFY comunica procesos conectados a la
  misma base y que un listener debe volver a consultar el estado después de
  registrarse:
  <https://www.postgresql.org/docs/16/sql-listen.html>
- El payload de NOTIFY tiene un máximo inferior a 8000 bytes en la
  configuración predeterminada; por eso los eventos grandes se convierten en
  una señal de resync y no se truncan:
  <https://www.postgresql.org/docs/16/sql-notify.html>

## Riesgos

- La métrica es un snapshot de la ventana solicitada, no una serie histórica;
  el piloto debe guardar las muestras fuera del CRM solo si después se decide
  instrumentación histórica.
- LISTEN/NOTIFY es fanout de señales, no una cola durable. Un corte dispara
  resync; los trabajos de webhook y despacho siguen teniendo sus outboxes.
- Un proxy de conexiones debe permitir la conexión dedicada que `postgres-js`
  usa para LISTEN. Verificarlo en el proveedor antes de operar varias réplicas.
- El uso de CPU/CGroups varía entre Docker, Windows y hosts compartidos. La
  respuesta no debe confundir CPU del proceso con el límite total contratado.
