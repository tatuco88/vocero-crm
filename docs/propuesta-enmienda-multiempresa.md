# Enmienda constitucional — varias organizaciones

**Estado:** ratificada y aplicada
**Fecha:** 2026-12-02
**Versión:** 1.4.0 → 1.5.0 (**MINOR**, expansión material de los principios III y VIII)

Esta enmienda cambia la regla de producto «una instancia = un negocio». El responsable del proyecto la ratificó el 2026-12-02 tras confirmar las decisiones operativas de esta propuesta.

## Sync Impact Report

- **Preámbulo:** reemplazar la promesa de una instancia por negocio por una instalación self-hosted que puede alojar organizaciones independientes.
- **Principio III — Multi-Tenancy Real:** pasar de preparar el modelo para una evolución futura a soportar varios tenants desde la misma instancia; establecer el contexto de organización validado como requisito de cada petición y trabajo en segundo plano.
- **Principio VIII — Foco Vertical:** permitir que una agencia atienda varios negocios desde una instalación, manteniendo el foco en conversaciones y leads de WhatsApp. Billing, planes, autoservicio público y marketing masivo continúan fuera del alcance.
- **Restricciones de Plataforma y Seguridad:** reemplazar la regla de «primera organización» por alta controlada de organizaciones a cargo del operador, con acceso de cada dueño a su propio tenant.
- **Principios I, II, IV, V, VI, VII y IX:** no cambian. El Principio I sigue haciendo obligatorio el aislamiento entre tenants.
- **Documentos sincronizados:** `AGENTS.md`, `README.md`, `CLAUDE.md`, `docs/plan-1.5-y-2.0.md`, `docs/adr-003-organizaciones-multiples.md` y este roadmap. Los specs previos que fijaban el alcance de una sola organización se marcan como históricos o limitados a la feature original. Las plantillas se revisaron y siguen compatibles.

## Texto aplicado

### Preámbulo

> Vocero CRM es un CRM de WhatsApp open source (MIT), self-hosted y gratuito, diseñado para que una agencia pueda atender a varios negocios desde una instalación propia. Una instancia lógica aloja organizaciones independientes; los datos, usuarios, credenciales y conversaciones de cada organización quedan aislados. Esta constitución define las reglas no negociables del producto y se aplica a todas las fases de desarrollo.

### Principio III — Multi-Tenancy Real

> El sistema sirve a varias organizaciones independientes desde una sola instancia lógica. Cada organización representa a un negocio cliente y es la frontera de aislamiento de sus datos, usuarios, permisos, canales y configuración.
>
> - Cada organización gestiona sus miembros, roles, conversaciones, contactos, pipeline, marca, conocimiento y agente.
> - El servidor obtiene la organización activa de una membresía autenticada y la valida en cada petición. Un identificador enviado por el navegador no concede acceso.
> - Toda tabla de dominio incluye `organization_id` NOT NULL e indexado por organización; toda consulta de dominio limita su alcance al tenant autorizado.
> - Webhooks, credenciales de servicio y trabajos en segundo plano resuelven la organización mediante asociaciones persistidas y autenticadas; no confían en un `organization_id` arbitrario del payload.
> - El superadmin de la instalación es un rol de plataforma, distinto de `owner`/`admin` de cada organización. Puede crear y suspender organizaciones y consultar métricas operativas agregadas; no es miembro de los tenants por defecto y no obtiene acceso automático a conversaciones ni a datos comerciales.

### Principio VIII — Foco Vertical

> Vocero sigue siendo un CRM de conversaciones y leads de WhatsApp para las agencias y los negocios que atienden. Una instalación puede alojar varios negocios independientes; cada feature debe servir a la agencia operadora o a uno de esos negocios.
>
> No es plataforma de marketing masivo, constructor visual de flujos ni herramienta de scraping. Billing, planes comerciales y una plataforma SaaS central quedan fuera del alcance salvo una decisión futura explícita.

### Restricciones de Plataforma y Seguridad

> - El registro público permanece cerrado por defecto. Solo el superadmin de la instalación crea organizaciones por un flujo administrativo controlado e invita a cada dueño mediante un enlace de un solo uso. El dueño activa su cuenta y establece su contraseña; luego administra los usuarios de su organización.
> - El superadmin puede suspender una organización sin borrar sus datos y sin obtener acceso implícito a su contenido.
> - Cualquier acceso de soporte a datos de un negocio requiere una concesión explícita y auditable por parte de ese negocio.

## Decisión de operación aprobada

- **Quién crea organizaciones:** solo el superadmin de la instalación, mediante un flujo administrativo restringido; no hay alta pública abierta.
- **Quién administra el equipo:** el dueño de cada organización invita, cambia roles y revoca a sus propios miembros.
- **Superadmin:** rol de plataforma separado de los roles de cada organización; crea y suspende organizaciones y ve métricas operativas agregadas, pero no es miembro de sus tenants por defecto.
- **Suspensión:** el superadmin puede suspender el acceso de una organización por una ruta auditable, sin borrar datos ni conversaciones.
- **Acceso del superadmin:** no lee chats, contactos, archivos ni fichas salvo una concesión explícita, temporal y auditable del tenant.
- **Primer alcance:** una organización por cliente, un perfil de agente por organización y uno o más números oficiales de WhatsApp Cloud API por organización. Las líneas comparten la bandeja y el agente; cada conversación conserva su línea para responder por ella.
- **Fuera de alcance:** billing, planes, autoservicio de empresas, jerarquías de agencias dentro del CRM y varios perfiles de agente dentro de un mismo negocio.

## Motivo

El proyecto quiere alojar los CRM de varios clientes en una misma instalación para evitar desplegar y mantener una copia completa por cliente. El esquema ya usa organizaciones y `organization_id`, pero el flujo de sesión, el registro, el cerebro y WhatsApp todavía presuponen una única organización o una conexión por organización. Hacer real ese modelo requiere autorizarlo en la constitución antes de diseñar migraciones y contratos.

La decisión no promete una capacidad de carga concreta. El piloto empezará con pocos negocios y medirá los límites reales del servidor compartido; un VPS dedicado será una decisión posterior basada en esas mediciones.

## Resolución

El responsable del proyecto ratificó la propuesta el 2026-12-02: solo el superadmin crea organizaciones; el dueño entra por invitación de un solo uso y establece su contraseña; el superadmin no lee chats por defecto. `.specify/memory/constitution.md` se actualizó a 1.5.0 y ADR-003 quedó aceptado.

La implementación de organizaciones múltiples y varios números de WhatsApp aún requiere sus propios specs de ciclo completo antes de modificar código, datos o contratos.
