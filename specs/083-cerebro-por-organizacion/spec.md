# Cerebro por organización — fase 3

**Feature Branch**: `codex/083-cerebro-por-organizacion`  
**Created**: 2026-12-02  
**Status**: Ready for implementation  
**Input**: Roadmap multi-cliente, fase 3: credenciales y destino del cerebro por organización.

## Constitution Check

- **I. Seguridad**: la llave del cerebro se cifra con AES-256-GCM; su hash sirve para autenticar; el valor completo solo aparece al crearla o rotarla. Las URLs no contienen usuario ni contraseña. La organización se resuelve desde la credencial autenticada y el estado de membresía de plataforma, nunca desde el body.
- **II. Soberanía**: no se añade proveedor externo; Postgres almacena la configuración y el servicio de cerebro sigue siendo propio.
- **III. Multi-Tenancy**: cada organización tiene una fila de configuración. Auth, estado, dispatch y health usan su `organization_id`; no se concede acceso de superadmin a los datos del tenant.
- **IV. Idempotencia**: guardar configuración es upsert por organización; rotar sustituye la llave en una escritura atómica y revocar invalida la llave anterior inmediatamente.
- **V/IX. Verificación**: pruebas de auth, persistencia, rotación, revocación, despacho y self-test de dos organizaciones; typecheck, lint y build.
- **VI. Ciclo completo**: se preparan spec, research, data model, contrato, plan y tasks antes de implementar la migración y el código.
- **VIII. Foco**: conectar un cerebro externo para atender conversaciones; no se agrega una plataforma de agentes genérica.

## User Scenarios & Testing

### US1 — Conectar el cerebro de una organización (Priority: P1)

Como propietario o administrador de una organización, quiero configurar la URL de despacho y una llave propia para que el CRM le envíe los turnos de mis clientes.

**Why this priority**: sin esta capacidad los tenants nuevos solo pueden usar la bandeja manual.

**Independent Test**: conectar dos organizaciones con URLs y llaves distintas y comprobar que cada una conserva su configuración.

**Acceptance Scenarios**:

1. **Given** una organización sin configuración, **When** su propietario guarda una URL válida, **Then** se crea una llave aleatoria y se muestra una sola vez junto con instrucciones para configurarla en el cerebro.
2. **Given** una URL con protocolo inválido o credenciales embebidas, **When** se guarda, **Then** el servidor la rechaza sin alterar la configuración anterior.
3. **Given** una configuración persistida, **When** un miembro intenta leerla o editarla, **Then** recibe 403 y no obtiene URL, metadatos de llave ni secretos.
4. **Given** una conexión de otra organización, **When** el propietario consulta su configuración, **Then** nunca ve su URL ni datos de llave.

### US2 — Autenticar el cerebro en el tenant correcto (Priority: P1)

Como cerebro conectado, quiero que mi llave determine de forma segura la organización para que las rutas `/api/bot/*` lean y modifiquen solo sus datos.

**Why this priority**: una llave global que selecciona `principal` impide operar clientes con agentes separados.

**Independent Test**: usar la llave A en `/api/bot/profile` y `/api/bot/context`; comprobar datos de A, y que la llave B no puede consultar ni alterar A.

**Acceptance Scenarios**:

1. **Given** dos llaves activas, **When** cada cerebro consulta la API, **Then** el tenant sale de la llave presentada y el contrato JSON existente se conserva.
2. **Given** un `organization_id` manipulado en query o body, **When** se presenta una llave válida, **Then** no cambia el tenant autenticado.
3. **Given** una organización suspendida o una llave inválida/revocada, **When** se llama `/api/bot/*`, **Then** no se expone el recurso ni se ejecutan efectos y la respuesta no distingue un recurso ajeno.
4. **Given** tráfico autenticado, **When** supera el presupuesto, **Then** solo se limita esa organización; los intentos inválidos siguen limitados por IP.

### US3 — Despachar y comprobar salud por organización (Priority: P1)

Como propietario de un negocio, quiero que los turnos y el estado de salud usen mi destino, para que un cerebro no reciba mensajes de otra organización.

**Independent Test**: configurar dos destinos locales de prueba y verificar URL, firma HMAC y `X-Vocero-Organization` para cada outbox.

**Acceptance Scenarios**:

1. **Given** un despacho de la organización A, **When** el worker lo entrega, **Then** hace POST a la URL de A y firma el cuerpo con la llave de A.
2. **Given** dos conexiones, **When** A falla, **Then** el reintento de A no cambia el destino ni la llave de B.
3. **Given** URLs de salud distintas, **When** se consulta «Quién responde», **Then** cada sesión consulta únicamente su URL y muestra solo host/estado sin credenciales.
4. **Given** el Laboratorio u onboarding, **When** pregunta si hay cerebro, **Then** usa la conexión de la organización activa.

### US4 — Actualizar una instalación existente sin corte innecesario (Priority: P1)

Como operador de la instalación existente, quiero que las variables actuales sigan funcionando para `principal` hasta que esa organización pase a la configuración por organización.

**Independent Test**: con solo `BOT_API_KEY`, `BRAIN_DISPATCH_URL` y `BRAIN_HEALTH_URL` heredadas, comprobar que solo `principal` las usa; guardar o revocar configuración propia y comprobar que la ruta heredada queda deshabilitada para `principal`.

**Acceptance Scenarios**:

1. **Given** no existe fila de conexión, **When** `principal` usa la llave antigua, **Then** autentica con el destino heredado como antes.
2. **Given** no existe fila para otro tenant, **When** intenta usar la llave global, **Then** recibe 401.
3. **Given** se guarda configuración de `principal`, **When** empieza a usarla, **Then** la llave antigua se importa cifrada si estaba configurada y las variables dejan de ser fuente activa.
4. **Given** se revoca la conexión de `principal`, **When** se presenta la llave de entorno antigua, **Then** recibe 401; la marca persistida de revocación impide el fallback.

## Edge Cases

- Reintentos concurrentes al crear o rotar una llave deben dejar una sola llave válida; el valor mostrado debe corresponder al último commit.
- Si la organización desaparece o está suspendida, sus llaves no autentican ni se despachan.
- Si el cifrado falla por `ENCRYPTION_KEY`, la configuración previa permanece intacta y la API devuelve un error sin incluir secretos.
- Una falla al leer la base no debe activar por excepción un fallback global para un tenant distinto de `principal`.
- La URL de health es opcional; si no se proporciona, se deriva `/health` del origen de despacho.
- La revocación conserva la URL para facilitar reconectar, pero elimina el hash y el cifrado y hace que el despacho quede inactivo.

## Requirements

### Functional Requirements

- **FR-001**: el sistema MUST guardar como máximo una conexión de cerebro por organización.
- **FR-002**: el sistema MUST cifrar la llave recuperable y guardar un hash único para lookup; jamás devolverla desde GET ni escribirla en logs.
- **FR-003**: el sistema MUST generar una llave aleatoria al conectar o rotar, mostrarla una vez y guardar solo prefijo/últimos cuatro para la UI.
- **FR-004**: el sistema MUST permitir a owner/admin cambiar destino, rotar llave y revocar; member y superadmin sin membresía no pueden leer ni modificar la conexión.
- **FR-005**: las rutas `/api/bot/*` MUST derivar organización y límite de tasa de la llave autenticada; ningún campo del request cambia ese alcance.
- **FR-006**: auth MUST rechazar llaves de organizaciones suspendidas y aplicar el presupuesto por tenant.
- **FR-007**: el worker MUST obtener por organización el destino y el secreto de firma del outbox persistido.
- **FR-008**: health, estado del cerebro, activación del agente, onboarding y Laboratorio MUST consultar la conexión de la organización activa.
- **FR-009**: el runtime MUST mantener compatibilidad de `BOT_API_KEY`, `BRAIN_DISPATCH_URL` y `BRAIN_HEALTH_URL` únicamente para `principal` cuando no exista fila persistida; cualquier fila, incluida una revocada, suprime el fallback.
- **FR-010**: guardar la primera configuración de `principal` MUST importar/cifrar la llave heredada, si existe, sin revelarla ni invalidarla; nuevas organizaciones MUST recibir llave propia.
- **FR-011**: los contratos JSON existentes de `/api/bot/*` y la firma del evento de dispatch MUST conservar sus formas; la llave y el destino pasan a resolverse por tenant.
- **FR-012**: las URLs gestionadas MUST ser HTTP(S), sin credenciales embebidas; el host/path no se expondrá a otros tenants ni en logs.
- **FR-013**: revocar MUST invalidar el hash de inmediato sin borrar conversaciones/outbox ni otras organizaciones.

### Key Entities

- **Conexión de cerebro**: una fila por organización, con destino de despacho, URL de salud opcional, llave cifrada, hash, metadatos mínimos, fecha de último uso y tombstone de revocación.
- **Credencial del cerebro**: token aleatorio de alto entropía que autentica llamadas entrantes y firma los despachos de su organización.
- **Compatibilidad heredada**: resolución transitoria de las variables de entorno únicamente para `principal` sin fila de conexión.

## Success Criteria

- **SC-001**: dos organizaciones pueden conectar y probar llaves y destinos independientes sin intercambio de credenciales.
- **SC-002**: todas las rutas `/api/bot/*` quedan aisladas por la llave autenticada y el self-test demuestra 0 lecturas/escrituras cruzadas.
- **SC-003**: una llave rotada deja de autenticar inmediatamente; una revocada tampoco puede volver a activar el fallback heredado.
- **SC-004**: cada outbox entrega al destino correcto y una firma de otra organización no valida.
- **SC-005**: instalación existente conserva el funcionamiento de `principal` hasta guardar/revocar su configuración administrada.

## Assumptions

- El cerebro sigue hablando el contrato existente y acepta que su `CRM_BOT_API_KEY` se configure por organización; el CRM no agrega protocolo ni endpoint nuevo hacia el cerebro.
- Una organización tiene un único cerebro destino en esta fase. Cerebros múltiples por tenant, conexiones simultáneas y ventana de rotación con dos llaves quedan fuera.
- La llave nueva se usa de inmediato para autenticar y firmar; al rotarla, el administrador debe actualizar enseguida el secreto del servicio externo.
- No se añade soporte temporal del superadmin ni acceso de operador a chats.
- La migración es aditiva. La compatibilidad de las variables se resuelve con un adaptador limitado a `principal`; no se copian secretos en SQL.
