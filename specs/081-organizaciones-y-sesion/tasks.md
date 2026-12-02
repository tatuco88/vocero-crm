# Tareas — Organizaciones múltiples y sesión activa

**Tests**: obligatorios según el spec y la constitución; las verificaciones forman parte del cierre de cada historia.

## Fase 1 — Modelo y migración

- [x] T001 Agregar `instance_admin` y `organization.status` a `src/lib/db/schema.ts`.
- [x] T002 Generar y revisar migraciones aditivas para el estado, el rol de instalación y el hash del token de activación.
- [x] T003 Añadir el backfill seguro del owner de `principal`; promover solo si hay un propietario único identificable.
- [x] T004 Hacer que la creación inicial de `principal` también cree el primer superadmin.
- [x] T005 Verificar migración/arranque en instalación vacía y existente: 37 migraciones en base nueva y actualización desde `0034` preservando `principal` y promoviendo a su único owner.

## Fase 2 — Alta y activación

- [x] T006 Configurar Better Auth con `allowUserToCreateOrganization: false` y expiración de invitación de 48 horas.
- [x] T007 Crear servicio transaccional de organización, etapas iniciales, perfil e invitación.
- [x] T008 Crear rutas de plataforma protegidas por `instance_admin` para listar, crear, suspender, reactivar, cancelar y volver a emitir invitaciones.
- [x] T009 Crear el flujo de activación que solo permite alta con token pendiente y correo coincidente; reutilizar cuentas existentes sin cambiarles la contraseña.
- [x] T010 Asegurar rate limit, `Cache-Control: no-store`, no logging y no reexposición de enlaces. El secreto viaja en el fragmento de URL y se quita al cargar la pantalla.
- [x] T011 Probar autorización de superadmin, repetición, vencimiento, cancelación, correo distinto y aceptación en el self-test E2E.

## Fase 3 — Sesión y selector

- [x] T012 Cambiar `resolveMembership` para resolver la organización activa desde Better Auth y comprobar membresía vigente.
- [x] T013 Definir el comportamiento sin tenant activo: una membresía se activa; varias pueden cambiarse desde el selector; cero membresías no permite entrar al CRM.
- [x] T014 Añadir servicio/ruta para listar exclusivamente las membresías del usuario actual.
- [x] T015 Añadir selector de organización al cascarón de la app y persistir el cambio en la sesión Better Auth.
- [x] T016 Rechazar sesiones con tenant revocado o suspendido antes de ejecutar handlers y componentes protegidos.
- [x] T017 Probar sesión con dos tenants y lectura/escritura cruzada por ID en el self-test E2E.

## Fase 4 — Suspensión y compatibilidad

- [x] T018 Bloquear el acceso de miembros de una organización suspendida sin borrar sus datos.
- [x] T019 Mantener webhooks entrantes guardados y pausar el despacho del cerebro mientras la organización está suspendida.
- [x] T020 Confirmar que organizaciones nuevas no heredan `BRAIN_DISPATCH_URL`, `BOT_API_KEY` ni credenciales de WhatsApp de `principal`.
- [x] T021 Actualizar `AGENTS.md`, guía de auth y `specs/README.md` con el comportamiento implementado y las fases siguientes.

## Fase 5 — Self-test y gates

- [x] T022 Correr typecheck, lint, Vitest y build. Verificado en `main`: typecheck, lint, build y 1.722 pruebas unitarias (142 archivos) pasan.
- [x] T023 Ejecutar self-test E2E del administrador, invitación, selector, suspensión, aislamiento entre organizaciones y bloqueo del cerebro global: 54/54 comprobaciones.
- [x] T024 Revisar selector y consola a 1440px y 390px: sin desbordamiento, el superadmin no ve contactos de clientes y el selector muestra sus dos organizaciones.
- [x] T025 Documentar el estado de producción y mantener apagado el cerebro de tenants nuevos hasta implementar su enrutamiento por organización.
