# Spec: Varias líneas de WhatsApp por organización

**Estado:** implementación de código lista; verificación PostgreSQL, E2E y dos líneas reales pendiente  
**Carril:** ciclo completo (modelo de datos y rutas de conexión/salida)  
**Fase del roadmap:** 4

## Problema

Una organización solo puede guardar una conexión de WhatsApp Cloud API. Por eso
una agencia que atiende varios números tiene que duplicar el CRM, y una respuesta
de la bandeja no puede elegir qué línea usar. Cada negocio necesita una sola
organización con varias conexiones oficiales, sin mezclar teléfonos, plantillas,
credenciales ni conversaciones.

## Usuarios y prioridades

### US1 — Administrar líneas del negocio (P1)

Como propietario o administrador quiero conectar, ver, actualizar y desconectar
cada número por separado.

- **AC1:** puedo guardar dos Phone Number ID distintos bajo mi organización; sus
  tokens siguen cifrados y el API solo devuelve metadatos/últimos cuatro.
- **AC2:** una organización distinta no puede reclamar un Phone Number ID ya
  conectado.
- **AC3:** desconectar una línea corta su entrada y salida, conserva las demás y
  no borra contactos, conversaciones, mensajes ni adjuntos.
- **AC4:** el historial conserva el ID y el número visible de la línea que lo
  atendió, aunque esa conexión se desconecte.

### US2 — Enrutar cada conversación por su línea (P1)

Como agente quiero que entradas y respuestas mantengan el número correcto.

- **AC1:** un webhook de cada número crea/actualiza una conversación asociada a
  ese Phone Number ID; estados, ecos, reacciones y adjuntos se procesan con la
  organización y la línea resueltas del evento.
- **AC2:** texto, plantillas, archivos, audio, reacciones, «escribiendo…» y la
  descarga diferida de medios usan las credenciales de la conversación.
- **AC3:** si la línea está desconectada o pertenece a otro tenant, el envío
  falla cerrado; nunca cambia silenciosamente a otra línea.
- **AC4:** una persona que escribe a dos números del mismo negocio conserva dos
  conversaciones, una por línea; sus datos de contacto siguen deduplicados en la
  organización.
- **AC5:** una entrega de Meta que contiene cambios de varias líneas sigue
  agrupándose por organización para el worker, sin perder el enrutamiento
  individual de cada `phone_number_id`.

### US3 — Elegir línea al iniciar una conversación (P1)

Como agente quiero seleccionar el número desde el que voy a iniciar el chat.

- **AC1:** iniciar desde un contacto exige una línea conectada de la organización;
  si hay más de una, la elijo explícitamente.
- **AC2:** una plantilla solo se ofrece y se puede enviar desde el mismo account
  de Meta para el que fue creada o sincronizada.
- **AC3:** el servidor valida que la línea elegida pertenezca a la organización;
  un ID de otra organización no selecciona ni expone sus credenciales.
- **AC4:** la conversación y su primer mensaje quedan asociados a la línea
  elegida.

### US4 — Administrar plantillas por cuenta de Meta (P1)

Como administrador quiero crear y sincronizar las plantillas de la cuenta que
corresponde a mis líneas.

- **AC1:** las plantillas se guardan por organización y cuenta Meta (`messaging
  account` si existe; de lo contrario, WABA), permitiendo nombres iguales en
  cuentas distintas.
- **AC2:** crear, sincronizar, recibir estados y enviar una plantilla actualiza o
  usa solo la cuenta correspondiente.
- **AC3:** líneas de la misma cuenta comparten plantillas; cuentas distintas no.

## Requisitos funcionales

- **FR-001:** una organización puede almacenar varias conexiones de WhatsApp
  Cloud API; cada fila corresponde a un `phone_number_id` único en la instancia.
- **FR-002:** todo token de línea permanece cifrado AES-256-GCM; API, UI y logs
  nunca lo muestran, salvo los últimos cuatro caracteres.
- **FR-003:** la asignación de Phone Number ID, WABA y Messaging Account a una
  organización se comprueba al guardar. Las búsquedas de cuenta webhook con
  pertenencia ambigua fallan cerradas.
- **FR-004:** la conversación persiste `phone_number_id` y el número visible de
  origen. La migración asigna a las conversaciones existentes la conexión única
  de su organización antes de permitir varias líneas.
- **FR-005:** la unicidad de conversaciones WhatsApp es por organización,
  contacto y línea. Canales no WhatsApp conservan la unicidad vigente.
- **FR-006:** el webhook resuelve organización por Phone Number ID y toda entrada,
  estado, eco, reintento, envío y tarea diferida mantiene la línea.
- **FR-007:** una conversación desconectada no se redirige. Se conserva el
  historial; enviar desde ella requiere volver a conectar el mismo ID en su
  organización.
- **FR-008:** al iniciar manualmente una conversación el servidor exige una línea
  propia; el cliente no puede enviar otro `organization_id` ni reutilizar una
  línea ajena.
- **FR-009:** la plantilla se identifica por `organization_id + account_id +
  name + language`; `account_id` es `messagingAccountId || wabaId`.
- **FR-010:** la desconexión de la última línea de una Messaging Account puede
  quitar su override de webhook. Si quedan líneas en esa cuenta, lo conserva.
- **FR-011:** alta embebida y alta manual agregan/actualizan la línea por su
  Phone Number ID; no reemplazan las otras líneas de la organización.
- **FR-012:** la migración es aditiva y preserva tokens cifrados, IDs, chats,
  mensajes y plantillas existentes.

## Fuera de alcance

- Perfiles de agente distintos por línea, asignación de agentes o pipelines por
  número.
- Broadcast, envíos masivos o automatizaciones fuera de la atención de
  conversaciones entrantes.
- Migrar o mover automáticamente números entre WABA; una línea ya guardada se
  desconecta antes de registrar su nueva cuenta.
- Números telefónicos fuera de WhatsApp Cloud API oficial.
- Activar clientes de pago o desplegar a producción como parte de esta fase.

## Supuestos y límites

- Un Phone Number ID solo pertenece a una organización de la instancia.
- Un WABA/Messaging Account tampoco se comparte entre organizaciones; el mismo
  WABA sí puede contener varias líneas de una organización.
- Si una conversación histórica no se puede asociar en la migración porque ya no
  hay credenciales, queda sin línea y no obtiene fallback a otra conexión.
- La fase conserva SSE y workers in-process actuales; multi-réplica y métricas
  corresponden a la fase 5.
