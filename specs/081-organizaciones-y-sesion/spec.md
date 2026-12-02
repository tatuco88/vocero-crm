# Feature Specification: Organizaciones múltiples y sesión activa

**Feature Branch**: `codex/081-organizaciones-y-sesion`
**Created**: 2026-12-02
**Status**: Fase 1 implementada y verificada en `main`; la siguiente es la auditoría de aislamiento multi-tenant
**Input**: Constitución 1.5.0, ADR-003 y roadmap multi-cliente ratificados el 2026-12-02.

## Objetivo

Permitir que una instalación self-hosted tenga una organización por negocio cliente. El superadmin de la instalación crea cada organización y entrega al dueño una invitación de un solo uso. Después de entrar, cada persona solo puede operar en las organizaciones donde tiene membresía.

Esta feature prepara el alta y el cambio seguro de organización. La conexión del cerebro por organización y los varios números de WhatsApp pertenecen a features posteriores; una organización nueva no debe heredar ni compartir por accidente las credenciales globales de la instalación.

## Decisiones de producto ya aprobadas

- El dueño de la instalación (superadmin) crea organizaciones y puede suspenderlas.
- El superadmin no es miembro de los negocios por defecto ni puede leer sus chats, contactos, adjuntos o fichas. Para entrar en una organización necesita una membresía propia; el soporte excepcional requiere una concesión temporal y auditable, fuera de esta feature.
- El superadmin ingresa el nombre del negocio y el correo de su líder. Vocero crea el espacio y una invitación secreta de un solo uso. El dueño activa su cuenta y establece su contraseña; luego administra su equipo.
- Cada usuario puede tener membresía en más de una organización. La organización activa queda guardada en la sesión y se valida contra sus membresías en el servidor.
- El registro público permanece cerrado después del primer arranque. Solo el primer registro de una instalación vacía crea el primer negocio y el primer superadmin; después, el alta de usuarios ocurre por invitación o por las altas internas existentes para el equipo.
- La invitación se muestra una sola vez para copiar y compartir manualmente. No se agrega un proveedor de correo como dependencia del núcleo. Vence a las 48 horas, se puede cancelar y volver a emitir, y solo se acepta una vez.
- El superadmin inicial de instalaciones existentes es el propietario de la organización `principal` creada durante el primer registro. Ese usuario conserva el acceso que ya tenía a `principal` por su membresía; el rol de superadmin por sí solo no concede acceso a otros negocios.

## Fuera de alcance

- Enrutamiento de `/api/bot/*` y del cerebro por organización; corresponde a la fase «Cerebro por organización».
- Conectar varios números de WhatsApp por negocio; corresponde a la fase de varias líneas.
- Suscripciones, cobros, límites comerciales, alta pública de empresas y soporte que lea datos del tenant.
- Cambiar los contratos de los webhooks de Meta o del despacho. Las credenciales globales existentes no se reutilizan para nuevos tenants.
- Trasladar conversaciones, contactos, mensajes o credenciales de un negocio a otro.

## User Scenarios & Testing

### User Story 1 — El superadmin da de alta un negocio (Priority: P1)

Como superadmin, quiero registrar el nombre de una empresa y el correo de su líder, para crear un espacio aislado y darle acceso sin crearle una contraseña.

**Why this priority**: Es la forma aprobada de incorporar clientes sin abrir el registro público.

**Independent Test**: Desde la cuenta superadmin, crear un negocio y comprobar que existe con su pipeline y perfil iniciales, que no contiene los datos de otros negocios y que se muestra un enlace de activación que solo se revela en ese momento.

**Acceptance Scenarios**:

1. **Given** que inicio sesión como superadmin, **When** indico nombre y correo válidos, **Then** se crea una organización activa con su pipeline y perfil iniciales y queda una invitación pendiente para ese correo.
2. **Given** que el mismo correo ya tiene una cuenta, **When** acepta la invitación tras iniciar sesión, **Then** esa cuenta obtiene membresía `owner` en el nuevo negocio y conserva sus demás membresías.
3. **Given** que el correo aún no tiene cuenta, **When** abre el enlace válido, **Then** puede crear su cuenta y contraseña solo para el correo invitado y queda como `owner` del nuevo negocio.
4. **Given** que el enlace se copió, **When** se vuelve a consultar el listado administrativo, **Then** nunca vuelve a revelar el token; el superadmin puede cancelar la invitación y emitir otra.
5. **Given** una invitación vencida, cancelada o ya aceptada, **When** se intenta usar, **Then** no se crea una membresía ni se concede acceso.
6. **Given** que una persona no es superadmin, **When** intenta crear una organización por la API administrativa o por el endpoint nativo de Better Auth, **Then** recibe 403 y no se crea ningún dato.

### User Story 2 — Cada usuario cambia entre sus negocios (Priority: P1)

Como usuario que pertenece a más de una organización, quiero elegir cuál negocio estoy atendiendo, para que la bandeja y los ajustes correspondan a ese negocio.

**Why this priority**: El selector hace utilizable una cuenta con varias membresías sin mezclar datos.

**Independent Test**: Con una cuenta miembro de dos organizaciones, cambiar el selector y comprobar que la bandeja y los ajustes cambian de tenant; intentar seleccionar una tercera organización ajena debe rechazarse.

**Acceptance Scenarios**:

1. **Given** que tengo una sola membresía, **When** inicio sesión, **Then** se selecciona esa organización y la aplicación funciona como antes.
2. **Given** que tengo varias membresías, **When** inicio sesión, **Then** la sesión usa una organización activa válida y la interfaz permite cambiar a las demás organizaciones permitidas.
3. **Given** que cambio de organización, **When** termina el cambio, **Then** las siguientes peticiones usan la nueva organización validada por el servidor.
4. **Given** que envío el ID de una organización a la que no pertenezco, **When** intento activarla o consultar sus datos, **Then** el servidor rechaza la petición y no filtra datos.
5. **Given** que mi membresía activa se revoca, **When** hago otra petición con una sesión vieja, **Then** el servidor deniega el tenant revocado y no cambia silenciosamente a otra organización.

### User Story 3 — El superadmin opera sin leer chats del cliente (Priority: P1)

Como superadmin, quiero ver y administrar las organizaciones, invitaciones y su estado, para incorporar o suspender clientes sin tener acceso automático a sus conversaciones.

**Why this priority**: Separa las tareas de operación de la privacidad comercial de cada negocio.

**Independent Test**: Confirmar que el superadmin puede crear/cancelar invitaciones y suspender/reactivar una organización, pero una petición a la bandeja del cliente falla si no tiene una membresía en ella.

**Acceptance Scenarios**:

1. **Given** una organización suspendida, **When** un miembro intenta entrar al CRM, **Then** no obtiene acceso a su información y ve un aviso de organización suspendida.
2. **Given** una organización suspendida, **When** llega un webhook, **Then** Vocero conserva el evento para no perder mensajes, pero no despacha respuestas al cerebro mientras siga suspendida.
3. **Given** que el superadmin ve el panel de organizaciones, **When** consulta una fila, **Then** ve datos de administración necesarios (nombre, correo dueño, estado e invitación), no chats, contactos, mensajes ni adjuntos.
4. **Given** que el superadmin pertenece explícitamente a una organización como miembro, **When** entra a esa organización, **Then** accede solo según su rol de esa membresía.

## Edge Cases

- Ya existe una invitación pendiente para el correo: no se crean dos organizaciones accidentalmente; la UI ofrece cancelar y emitir una invitación nueva para la misma organización.
- El correo ya tiene una cuenta y varias membresías: aceptar agrega una membresía sin sustituir ni borrar las anteriores.
- Dos altas simultáneas para el mismo correo o slug: una transacción deja un solo resultado y devuelve un error claro para la otra.
- El ID de invitación se filtra o se copia por error: el enlace es secreto, de un solo uso, con expiración; no se imprime en logs ni se vuelve a mostrar desde el panel.
- La organización activa ya no existe o está suspendida: se deniega el acceso; el selector no usa una organización recibida desde query/body como reemplazo.
- El superadmin no es miembro del tenant: sus privilegios de plataforma no pasan por `requireSession` ni se convierten en acceso de dominio.
- Un usuario invitado se registra, pero abandona antes de aceptar: la invitación sigue pendiente hasta su expiración; una cuenta sin membresía no entra al CRM.
- En una instalación nueva, la primera cuenta aún debe crear la organización `principal`; el primer dueño se registra también como superadmin.

## Requirements

### Functional Requirements

- **FR-001**: La aplicación MUST admitir varias organizaciones en una instalación, con una organización por negocio cliente.
- **FR-002**: El sistema MUST guardar el superadmin fuera de los roles de membresía del negocio.
- **FR-003**: El sistema MUST asignar como superadmin inicial al primer dueño de `principal` tanto en instalación nueva como en la migración de una instalación existente.
- **FR-004**: Solo el superadmin MUST crear organizaciones. La creación nativa de organizaciones de Better Auth MUST quedar bloqueada para cualquier usuario de negocio.
- **FR-005**: Crear una organización MUST recibir nombre y correo del líder, crear pipeline y perfil iniciales, y preparar una invitación para que el líder sea su primer `owner`.
- **FR-006**: El enlace MUST ser opaco, de un solo uso, expirar a las 48 horas, poder cancelarse y regenerarse, mostrarse solo en la respuesta de creación/emisión y guardarse como hash en la base de datos.
- **FR-007**: El enlace MUST vincular la aceptación al correo invitado. Si la persona no tiene cuenta, el alta de usuario se permite solo durante el flujo de esa invitación. Una cuenta sin membresía no puede entrar al CRM.
- **FR-008**: Las organizaciones y las membresías existentes MUST conservar IDs y datos después de la migración. El dueño actual de `principal` conserva su membresía y obtiene el rol superadmin.
- **FR-009**: La sesión MUST identificar la organización activa. En cada petición de dominio, el servidor valida que el usuario siga siendo miembro de esa organización.
- **FR-010**: Seleccionar una organización que no pertenece a la sesión MUST devolver 403 y no revelar si contiene datos.
- **FR-011**: Un usuario con una sola membresía entra directamente a ella; con varias membresías dispone de selector y puede cambiar de forma explícita.
- **FR-012**: Suspender una organización MUST bloquear el acceso de sus usuarios sin borrar datos. Los webhooks entrantes se guardan y no se despacha el cerebro hasta reactivarla.
- **FR-013**: El panel superadmin MUST limitarse a administración de organizaciones, propietarios, invitaciones y estado. No puede leer conversaciones, contactos, mensajes, fichas ni medios.
- **FR-014**: Las respuestas administrativas MUST evitar exponer tokens de invitación después de su creación ni escribirlos en logs. El token viaja en el fragmento `#token=…`, que no se envía en la petición GET ni aparece en los access logs del servidor.
- **FR-015**: Los contratos `/api/bot/*` y el despacho actual MUST permanecer explícitamente en modo de organización única hasta la feature posterior de cerebro por organización; no se deben habilitar bots de clientes con la llave global existente.

### Key Entities

- **Superadmin de instalación**: usuario autorizado a crear/suspender organizaciones; no recibe acceso de negocio por ese rol.
- **Organización**: tenant que representa un negocio y posee sus miembros y datos de CRM.
- **Membresía**: relación entre usuario y organización con su rol local (`owner`, `admin`, `member`).
- **Invitación de dueño**: token temporal y de un solo uso vinculado a organización y correo.
- **Sesión activa**: sesión de usuario con la organización que está atendiendo, validada contra membresía vigente.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Una organización se crea desde el panel con nombre y correo; el dueño puede activar su acceso con una sola invitación válida.
- **SC-002**: Toda petición autenticada del CRM queda asociada a una membresía activa válida antes de ejecutar consultas de dominio.
- **SC-003**: En verificaciones de aislamiento, una cuenta que no pertenece al tenant no puede leer ni modificar sus registros aunque conozca sus IDs.
- **SC-004**: El superadmin puede administrar altas e invitaciones sin acceder a chats, contactos, mensajes o archivos de otros negocios.
- **SC-005**: Una actualización de la instalación actual conserva la organización, las membresías y el acceso del dueño original.
- **SC-006**: La suspensión bloquea el acceso de usuario y pausa el despacho del cerebro, sin borrar datos ni descartar eventos entrantes.

## Assumptions

- Better Auth se mantiene como proveedor de sesiones y membresías.
- El primer dueño actual de la organización `principal` es el operador de esta instalación; la migración comprobará este supuesto y no asignará el rol a una cuenta arbitraria si no existe un dueño identificable.
- El enlace de activación se comparte manualmente en esta primera versión; no se añade dependencia de correo.
- El superadmin puede tener una membresía explícita en su propio negocio y ver ese negocio por su rol local. El superadmin no puede ver otros tenants sin una membresía.
- Hasta completar la fase «Cerebro por organización», solo la organización preexistente puede usar el despacho global configurado; los nuevos negocios quedan en bandeja manual.
