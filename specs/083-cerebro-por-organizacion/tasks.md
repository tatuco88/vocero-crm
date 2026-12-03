# Tareas — Cerebro por organización, fase 3

**Prerequisites**: [spec](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [contract](contracts/brain-settings.md).

## Fase 1 — Base de datos y servicio de conexión

- [x] T001 Agregar tabla, constraints, índices e ID prefix en `src/lib/db/schema.ts` y `src/lib/db/ids.ts`.
- [x] T002 Generar con Drizzle y revisar la migración aditiva `drizzle/0037_brain_connection.sql` y sus metadatos.
- [x] T003 Crear `src/server/brains/connection.ts`: validar URL, AES-GCM, hash, lectura pública/secreta y escritura por organización.
- [x] T004 Implementar importación legacy segura de `BOT_API_KEY` solo para `principal`; cualquier fila, incluso tombstone, desactiva fallback.
- [x] T005 Implementar rotación inmediata y revocación con tombstone; no exponer secretos en errores ni logs.

## Fase 2 — Ajustes de conexión

- [x] T006 Crear GET/PUT/POST rotate/DELETE en `src/server/http/settings-brain.ts` y rutas `src/app/api/settings/brain/*`.
- [x] T007 Restringir configuración a owner/admin de la membresía activa; excluir member y superadmin sin membresía.
- [x] T008 Crear UI `/settings/brain`, navegación, validación accesible, estado de guardado y reveal/copy de llave una sola vez.
- [x] T009 Verificar con Playwright escritorio y móvil; probar guardado, copia, rotación, revocación y que la llave no reaparezca al recargar.

## Fase 3 — Auth entrante por tenant

- [x] T010 Refactorizar `src/server/bot/auth.ts` con auth por hash, organización activa, presupuesto por tenant y última llamada por organización.
- [x] T011 Reemplazar guards de cada `src/app/api/bot/*` para obtener `organizationId` de la llave; conservar los contratos de las rutas.
- [x] T012 Mantener `resolveInstanceOrg()` solo para API v1/OAuth y cubrir el fallback legacy de `principal`.
- [x] T013 Probar llaves A/B, cuerpo/firma alterados, rotación, revocación y suspensión en `tests/unit/bot-gateway.test.ts`, `tests/unit/despacho-contrato.test.ts` y el self-test E2E.

## Fase 4 — Despacho, health y workers

- [x] T014 Resolver URL, health y llave por organización; reservar variables globales para doctor y fallback legacy.
- [x] T015 Despachar a la URL del outbox y firmar con la llave de su organización, incluidos eventos de olvido.
- [x] T016 Quitar el bloqueo exclusivo a `principal` del worker y conservar los guards de estado/tenant.
- [x] T017 Actualizar estado, red de seguridad, `/agent`, onboarding y Laboratorio para su tenant.
- [x] T018 Retomar workers con conexiones guardadas o fallback legacy; activar al configurar un cerebro.
- [x] T019 Cubrir destino/firma, health/status por tenant y recuperación del worker en `dispatch-boot.test.ts`.

## Fase 5 — Self-test y gates

- [x] T020 Extender el self-test para dos organizaciones, cruce de API, rotación/revocación y fallback heredado solo en `principal`.
- [x] T021 Ejecutar self-test en PostgreSQL temporal vacío, verificar la actualización desde fase 2, probar UI y limpiar los recursos.
- [x] T022 Ejecutar typecheck, lint, 1.730+ Vitest y build; corregir hasta verde.
- [x] T023 Actualizar contrato, README, guía de migración, `specs/README.md` y roadmap; documentar el rate limit in-process.
- [x] T024 Revisar los criterios y dejar todos los artefactos en un commit local de fase 3.
