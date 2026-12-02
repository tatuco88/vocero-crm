# Investigación — Organizaciones múltiples y sesión activa

**Fecha:** 2026-12-02

## Hallazgos

### Better Auth y organizaciones

- El plugin de organización ya está instalado y las tablas `organization`, `member`, `invitation` y `session.activeOrganizationId` ya existen en el esquema.
- Better Auth permite seleccionar una organización activa en la sesión con `organization.setActive` / `auth.api.setActiveOrganization`; es preferible reutilizar ese campo existente y validar la membresía en el servidor.
- **Riesgo actual:** Better Auth permite que cualquier usuario cree organizaciones por defecto. La configuración actual solo pasa `creatorRole: "owner"`; debe establecer `allowUserToCreateOrganization: false` y ofrecer un endpoint de plataforma separado, protegido por superadmin.
- Las invitaciones nativas guardan `inviterId`, `organizationId`, `email`, `status` y `expiresAt`; la aceptación requiere sesión de la persona invitada y coincide el correo. El plugin contempla expiración y aceptación de invitación.
- Better Auth recomienda exigir verificación de correo cuando se entrega un enlace personalizado o hay sesiones de correo no verificadas. Vocero no tiene envío de correo en el núcleo; la decisión aprobada usa un enlace secreto, de vida corta y de un solo uso, compartido manualmente. El plan debe tratar ese enlace como credencial: alta restringida al correo invitado, entropía alta, rate limit, no-store, sin logs ni reexposición. No se debe marcar el correo como verificado solo por aceptar el enlace.

Fuentes oficiales:

- [Better Auth — Organization plugin](https://better-auth.com/docs/plugins/organization): `setActiveOrganization`, permisos de creación e invitaciones.
- [Better Auth v1.6 — Organization plugin](https://better-auth.com/docs/1.6/plugins/organization): la rama de versión usada por el proyecto (`better-auth@1.6.23` en `pnpm-lock.yaml`).

### Código existente

- `src/lib/auth/session.ts` elige la primera membresía; sustituir por organización activa de la sesión más una validación de membresía por petición.
- `src/server/auth/on-signup.ts` crea la organización `principal` durante el primer registro y también resuelve la primera membresía.
- `src/lib/auth/index.ts` habilita el plugin de organización y el registro cerrado; el hook de sesión ya guarda `activeOrganizationId`.
- `src/lib/auth/client.ts` ya instala `organizationClient()`; no hace falta añadir otro cliente de autenticación.
- `src/app/api/settings/team/route.ts` da de alta miembros con contraseña temporal; no es el flujo aprobado para el dueño inicial de un cliente y permanece fuera del cambio salvo el control necesario para invitaciones.
- El helper `scoped()` ya existe. El audit completo de todas las consultas está en la fase siguiente del roadmap; esta feature asegura el contexto autenticado común que usan `withAuth` y `requireSession`.
- `src/server/bot/auth.ts` y `src/server/brains/config.ts` siguen usando una llave y un cerebro globales. La feature debe evitar que las organizaciones nuevas los hereden como si fueran credenciales propias.

## Decisiones técnicas para el plan

1. Reutilizar `session.activeOrganizationId`; `POST /api/organizations/active` valida la membresía y persiste el cambio. `requireSession` vuelve a comprobar en BD que el usuario tiene una membresía vigente en el tenant activo.
2. Crear una tabla de roles de instalación independiente de `member`; el primer propietario de `principal` se migra a superadmin. En una instalación vacía, el primer dueño recibe ambos: membresía `owner` de `principal` y superadmin.
3. Desactivar la creación de organizaciones por el endpoint nativo para usuarios comunes. La creación de organización, pipeline, perfil e invitación ocurre por una ruta de servidor con autorización superadmin y transacción.
4. Usar la tabla existente de invitaciones, con un token aleatorio independiente del ID interno, hash SHA-256 en la base, expiración a 48 h y aceptación nativa tras iniciar sesión. El flujo permite registro solo si el token está pendiente y el correo coincide.
5. Introducir estado `active/suspended` para la organización. Suspender impide acceso de usuario y despacho automático; los webhooks se persisten sin enviar respuesta para poder reanudar al activar.
6. Mantener el contrato de despacho global solo para `principal` hasta que la feature de cerebro por organización lo reemplace.

## Preguntas resueltas por la decisión ratificada

- Puede una cuenta de plataforma crear organizaciones: sí, solo superadmin.
- Puede el rol de plataforma leer datos comerciales: no por defecto; requiere membresía propia.
- Cómo se entrega la activación del dueño: enlace de un solo uso, compartido manualmente; el dueño establece su contraseña al aceptar.
