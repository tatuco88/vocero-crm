# Tareas — Operación y capacidad multiempresa, fase 5

**Prerequisites**: [spec](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [contract](contracts/operations-capacity.md).

## Fase 1 — Presupuestos compartidos

- [x] T001 Agregar `tenant_rate_limit` al schema y generar/revisar migración `0039_operation_capacity`.
- [x] T002 Implementar token bucket atómico por organización/scope con `Retry-After`.
- [x] T003 Integrar el presupuesto compartido en Bot, API v1, envíos y simulaciones.
- [ ] T004 Probar refill, bloqueos concurrentes, aislamiento de scope y fallback de error DB.

## Fase 2 — Métricas sin datos sensibles

- [x] T005 Agregar índice de mensajes por organización/fecha.
- [x] T006 Agregar consultas de mensajes, líneas, webhooks y despachos con ventana máxima de 30 días.
- [x] T007 Agregar endpoint owner/admin de su tenant y líneas.
- [x] T008 Agregar endpoint superadmin agregado por organización sin datos de línea/persona.
- [x] T009 Agregar snapshot de proceso/CPU/memoria/cgroup y ping/conexiones PostgreSQL best-effort.
- [x] T010 Agregar alertas tipadas por agotados, antigüedad, fallos Meta, memoria, CPU y ping.
- [ ] T011 Probar que respuestas y logs no incluyan mensajes, teléfonos cruzados, llaves ni errores crudos.

## Fase 3 — SSE y workers entre organizaciones

- [x] T012 Agregar Postgres LISTEN/NOTIFY con publisher ID, filtro de tenant y recuperación del listener.
- [x] T013 Agregar `connection.resync` y conectar el cliente SSE al catch-up existente.
- [ ] T014 Cubrir aviso grande (>7000 bytes), evento de otra organización y reconexión.
- [x] T015 Corregir el reclamo del worker de despacho para organizaciones activas no principales.
- [ ] T016 Verificar que dos workers no reclamen el mismo despacho y dos tenants sí se procesen.
- [x] T017 Documentar workers co-localizados y la restricción actual de una sola réplica por Lab in-process.

## Fase 4 — Integración, gates y commit

- [ ] T018 Probar migración vacía/actualización fase 4 y self-test PostgreSQL multi-proceso.
- [x] T019a Typecheck y lint directos con las dependencias del repo (el comando `pnpm` falló antes de arrancar).
- [ ] T019b Vitest, build y E2E; corregir hasta verde.
- [x] T020 Actualizar roadmap, README, AGENTS y documentación de operación/capacidad.
- [x] T021 Limpiar temporales y dejar un commit local de fase 5, sin push (`db37eaf`).
