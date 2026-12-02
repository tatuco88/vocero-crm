# Quickstart — Organizaciones múltiples y sesión activa

La fase 1 está implementada en `main` y verificada con migraciones de instalación vacía/existente, gates de código, 54 comprobaciones E2E y revisión visual de escritorio/móvil. Los tenants nuevos permanecen en modo manual. No se debe habilitar para clientes reales hasta completar la auditoría de aislamiento, el cerebro por organización y varias líneas.

## Preparación local

1. Arrancar Postgres con `docker compose -f docker-compose.dev.yml up -d postgres`.
2. Aplicar migraciones con `pnpm db:migrate`; esto incluye `0035_organizaciones_multi.sql` y `0036_hash_invitacion.sql`.
3. Crear la primera cuenta local; debe convertirse en dueño de `principal` y superadmin. En una instalación previa, la migración promueve al único `owner` de `principal`.
4. Iniciar `pnpm dev` y entrar a Organizaciones desde la navegación.

## Camino feliz

1. Como superadmin, crear `Cliente A` con el correo de su líder y copiar el enlace de activación.
2. Abrir una sesión privada y activar la cuenta desde ese enlace.
3. Entrar al negocio y confirmar que aparece vacío, con pipeline y perfil inicial.
4. Crear `Cliente B`, aceptar la invitación con otra cuenta y comprobar que A no aparece en su selector.
5. Invitar una cuenta de equipo desde los ajustes del cliente; esa cuenta solo ve su organización.
6. Si una persona pertenece a A y B, cambiar el selector y revisar que las listas de conversaciones y ajustes cambian con el tenant.

## Camino infeliz

- Abrir el enlace tras 48 horas, después de cancelarlo o tras aceptarlo: se rechaza.
- Usar el enlace con un correo distinto: no se crea membresía.
- Llamar a creación de organización con una cuenta `owner` del negocio: 403.
- Seleccionar un tenant no perteneciente al usuario: 403 sin revelar datos.
- Suspender una organización y consultar su bandeja con una sesión abierta: se deniega el acceso y no se despacha el cerebro.
- Enviar a las rutas de negocio un `organizationId` ajeno: la petición no cambia su alcance.

## Verificación operativa

La base de datos de una instalación existente conserva `principal` y sus IDs. El primer owner de `principal` aparece como superadmin y puede seguir atendiendo su negocio por esa membresía. La consola de plataforma no debe mostrar chats, contactos, mensajes ni adjuntos.
