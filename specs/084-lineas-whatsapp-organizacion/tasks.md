# Tareas — Varias líneas de WhatsApp por organización, fase 4

**Prerequisites**: [spec](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [contract](contracts/whatsapp-lines.md).

## Fase 1 — Modelo y migración

- [x] T001 Agregar el snapshot de línea a `conversation`, account a `template` y cambiar índices Drizzle.
- [x] T002 Generar y revisar migración `0038_whatsapp_multiple_lines`, con backfill de chats y plantillas.
- [ ] T003 Añadir pruebas de migración, conexión heredada y unicidad de conversación por línea.

## Fase 2 — Servicio de credenciales

- [x] T004 Listar y resolver credenciales por organization + phone ID, cuenta Meta e ID de fila.
- [x] T005 Guardar/reconectar línea sin reemplazar otras; rechazar IDs de otra organización de forma atómica.
- [x] T006 Desconectar una sola línea y marcar reconexión por Phone Number ID.
- [x] T007 Mantener helper compatible solo para cero/una conexión y cubrir ambigüedad.

## Fase 3 — Conversaciones, ingesta y salida

- [x] T008 Pasar Phone Number ID a la ingesta y crear/reutilizar hilo por contacto y línea.
- [x] T009 Resolver `send.ts`, typing, reacciones, media/descarga y bot media por línea del hilo.
- [x] T010 Adaptar CAPI, mocks, doctor, estado y webhook recovery para múltiples líneas.
- [x] T011 Añadir el número al DTO y mostrar la línea asociada en Bandeja.
- [ ] T012 Probar eventos de dos números del mismo tenant y rechazo de cruces entre organizaciones.

## Fase 4 — Plantillas por cuenta

- [x] T013 Agregar account ID a plantillas y filtrar creación, sync, estados y envío por cuenta.
- [x] T014 Filtrar template sender por la línea del hilo y agregar selector de cuenta en Ajustes → Plantillas.
- [x] T015 Asociar la línea y plantilla al iniciar una conversación manual; no permitir mismatch.

## Fase 5 — UI de líneas y webhooks

- [x] T016 Convertir Ajustes → WhatsApp en lista de líneas con alta manual/embedded y estado independiente.
- [x] T017 Agregar desconexión por fila con confirmación; conservar línea si hay otras de su Messaging Account.
- [x] T018 Hacer la recuperación del webhook por Phone Number ID.
- [x] T019 Agregar selector de línea al inicio manual cuando haya más de una.
- [ ] T020 Probar flujos Playwright de alta/lista/rotación-token/desconexión y selección en escritorio/móvil.

## Fase 6 — Integración, gates y commit

- [ ] T021 Self-test PostgreSQL con dos números de una organización y otro tenant: entradas, salida, medios, estados, template, disconnect.
- [ ] T022 Verificar instalación vacía y actualización fase 3, preservando conversaciones, credenciales y plantillas.
- [ ] T023 Ejecutar typecheck, lint, Vitest, build y E2E; corregir hasta verde.
- [x] T024 Actualizar contratos, roadmap, README y AGENTS con el estado real.
- [x] T025 Limpiar temporales y dejar un commit local de fase 4, sin push.
