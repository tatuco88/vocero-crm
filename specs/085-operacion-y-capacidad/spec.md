# Spec: Operación y capacidad multiempresa

**Estado:** implementación local; migración PostgreSQL, pruebas y gates pendientes
**Carril:** ciclo completo (modelo de datos y contrato SSE)
**Fase del roadmap:** 5

## Objetivo

Operar el piloto compartido con datos que permitan detectar fallos y límites sin
leer conversaciones ni guardar secretos. La capacidad debe respetar la frontera
de organización y seguir usando PostgreSQL como única dependencia de operación.

La fase 4 puede desarrollarse en paralelo, pero su migración y prueba con dos
líneas siguen siendo requisito para activar varias líneas con clientes. Esta
fase tampoco autoriza varias réplicas: el Laboratorio todavía corre dentro del
proceso web y su recuperación al arrancar no tiene lease distribuido.

## Usuarios y prioridades

### US1 — Dueño o administrador observa su organización (P1)

Como dueño o administrador quiero ver actividad, fallos y trabajos pendientes
de mi organización y de cada línea, para detectar qué requiere atención sin
abrir logs ni buscar dentro de conversaciones.

### US2 — Superadmin observa el servicio sin leer tenants (P1)

Como superadmin quiero ver agregados operativos por organización y el estado
del proceso/BD, sin números telefónicos, contactos, usuarios, mensajes ni
errores crudos.

### US3 — Los límites se comparten entre procesos (P1)

Como operador quiero que el presupuesto de solicitudes de cada organización se
aplique de forma atómica en PostgreSQL, para que levantar otro proceso no
multiplique el límite efectivo.

### US4 — El SSE llega a cualquier réplica (P1)

Como usuario quiero recibir en tiempo real eventos publicados por cualquier
proceso del mismo despliegue. Si el listener de PostgreSQL se reconecta o una
notificación no puede transportar un evento grande, la app solicita una puesta
al día mediante el mecanismo existente de reconexión.

### US5 — Los workers tienen un despliegue explícito (P1)

Como operador quiero saber qué procesa cada contenedor y qué límites siguen
impidiendo escalarlo, para no desplegar réplicas que pierdan eventos o den por
muertas tareas vivas.

## Requisitos funcionales

- **FR-001** `GET /api/settings/operations?window=24h|7d|30d` exige sesión y rol
  owner/admin; la organización viene de la sesión, nunca del query/body.
- **FR-002** La respuesta del tenant muestra por línea mensajes entrantes,
  salientes y fallidos; y trabajos de despacho pendientes, en vuelo, agotados y
  antigüedad del más viejo. Las líneas se identifican con el número que el
  propio tenant ya ve en Ajustes → WhatsApp.
- **FR-003** La respuesta del tenant incluye conteos de webhooks pendientes,
  agotados y reintentados; no incluye payload, error crudo, token ni texto de
  mensajes.
- **FR-004** `GET /api/platform/operations?window=…` exige superadmin. Devuelve
  contadores agregados por organización y salud de proceso/BD. No devuelve
  líneas, números, IDs de conversación/contacto/usuario, contenido ni errores.
  No concede acceso de soporte ni cambia el límite de privacidad del
  superadmin.
- **FR-005** Las respuestas incluyen `generatedAt`, ventana consultada y alertas
  tipadas. Alertas iniciales: webhook agotado; webhook pendiente >60 s (crítica
  >5 min); despacho pendiente >30 s (crítica >3 min); salida Meta fallida >5 %
  con al menos 20 intentos; latencia BD >500 ms (crítica >1.5 s); memoria del
  cgroup >85 % (crítica >95 %) cuando esté visible; CPU del cgroup >85 % en una
  muestra válida. Umbrales no se inventan cuando el contenedor no da esa
  medición: el campo queda `null`.
- **FR-006** Las métricas se calculan con agregaciones SQL e índices por
  organización/fecha. No se crea una bitácora de mensajes ni se guarda un
  snapshot adicional de métricas.
- **FR-007** Un token bucket en PostgreSQL aplica un presupuesto compartido por
  organización a `/api/bot/*`, API v1, envíos y simulaciones. Conserva además
  los límites por llave que ya tiene API v1. El scope es interno, limitado y
  no incluye IP, teléfono, llave ni texto. Presupuestos compartidos: 1200/min
  para Bot, 120/min para API v1, 20/min para envíos API v1 y 10/min para
  simulación.
- **FR-008** Los límites anónimos por IP siguen en memoria: no tienen tenant
  autenticado y no se guardan IPs en PostgreSQL.
- **FR-009** `publish(organizationId, event)` emite localmente y publica al canal
  interno de PostgreSQL. Un proceso reemite solo notificaciones de la misma
  organización y omite las que publicó él mismo.
- **FR-010** El contrato SSE agrega `connection.resync`. El cliente lo conecta a
  su callback `onReconnect`; un `LISTEN` que vuelve a quedar listo notifica
  `resync` a los streams locales. Si el JSON supera 7000 bytes se manda solo
  `resync`, nunca se trunca ni se registra el contenido.
- **FR-011** Errores de `LISTEN/NOTIFY` no tumban el envío local ni el request
  que publicó el evento. Al reconectar el listener se pide puesta al día; los
  stream SSE se conservan autenticados por sesión y organización.
- **FR-012** El worker de despacho reclama trabajos de organizaciones activas;
  no se limita a `principal`. Antes de entregar resuelve la configuración de
  cerebro de esa organización, y descarta filas obsoletas sin configuración.
  Cada reclamo sigue protegido por lease/actualización condicional en PostgreSQL.
- **FR-013** El despliegue soportado durante el piloto sigue siendo una sola
  réplica web, que aloja los workers. Los webhooks y despachos usan outboxes con
  leases; el Laboratorio aún no tiene lease de ejecución. La guía prohíbe
  escalar réplicas hasta convertir también el Laboratorio en trabajo durable y
  resolver su recuperación por lease.
- **FR-014** No se agregan Redis, Prometheus, SaaS de telemetría ni dependencias
  obligatorias externas. El sondeo de cgroup es best-effort; las cuotas reales
  del host siguen verificándose en la plataforma del proveedor.

## Requisitos no funcionales

- Los endpoints no incluyen mensajes, contactos, leads, adjuntos, llaves ni
  valores de `last_error`.
- Cada consulta de tenant usa `scoped()` y el tenant del contexto autenticado.
- Las métricas de plataforma usan nombres/IDs organizativos solo para agrupar;
  no se unen con tablas de personas ni conversaciones detalladas.
- La lectura de métricas no cambia el estado de las colas ni dispara reintentos.
- El SSE conserva eventos y headers actuales; `connection.resync` es una
  extensión aditiva.
- Si la lectura de CPU/cgroup no está disponible, los datos quedan nulos sin
  hacer fallar `/api/platform/operations`.

## Fuera de alcance

- Panel visual nuevo, facturación, cuotas comerciales, retención de métricas
  históricas o exportación a un SaaS.
- Prometer cuántos clientes/mensajes soporta una instancia sin medir su carga.
- Permitir varias réplicas en el piloto de esta fase.
- Mover workers a un servicio separado; se mantienen co-localizados con la
  única réplica web hasta definir una cola durable para el Laboratorio.
- Acceso del superadmin a teléfonos, chats, contactos o errores con contenido.

## Criterios de aceptación

1. Owner/admin de una organización ve agregados de su tenant y sus líneas; un
   miembro, una sesión ausente o un usuario de otro tenant no los obtiene.
2. Superadmin ve agregados por organización sin datos de líneas ni personas;
   una organización suspendida no se elimina ni pierde sus contadores.
3. Pruebas concurrentes demuestran que los límites de bot, API v1 y simulación
   son compartidos por procesos/llaves de una misma organización.
4. Dos procesos conectados a la misma PostgreSQL reciben un evento del otro;
   ningún tenant distinto lo recibe; reconexión y evento grande disparan
   `connection.resync`.
5. El worker entrega un despacho de una organización distinta de `principal`
   y dos workers no toman la misma fila.
6. La migración pasa en instalación vacía y actualización fase 4; typecheck,
   lint, unitarias, build y pruebas E2E pasan.
7. El runbook indica qué observar, umbrales, el límite de una réplica y cómo
   recoger CPU/memoria y latencia del piloto sin afirmar cuotas no medidas.
