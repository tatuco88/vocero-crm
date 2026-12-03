# Tareas — Piloto gradual multiempresa, fase 6

**Requisitos previos**: [spec](spec.md), [runbook](runbook.md).

## Preparación

- [x] T001 Definir puertas previas, etapas de crecimiento y límites de réplica.
- [x] T002 Añadir al plan la referencia de volumen entregada por el prospecto,
  separando promedio de picos.
- [x] T003 Documentar acceso y privacidad del superadmin durante el piloto.
- [ ] T004 Verificar en PostgreSQL las migraciones `0038` y `0039` en bases
  vacías y actualizaciones. Parcial: Laragon 18.4 pasó ambos recorridos el
  2026-12-03; queda repetir con PostgreSQL 16, la versión declarada del proyecto.
- [ ] T005 Ejecutar los gates y comprobaciones E2E pendientes de fases 4 y 5.
  Typecheck, lint, build y Vitest (146 archivos, 1.738 pruebas) pasaron el
  2026-12-03. Siguen pendientes los E2E y las pruebas PostgreSQL multi-proceso.

## Piloto

- [ ] T006 Actualizar la organización existente, preservando IDs, con copia de
  seguridad y restauración probada.
- [ ] T007 Crear una organización interna de prueba con credenciales aisladas y
  observarla 7 días.
- [ ] T008 Invitar al primer cliente real y observarlo 7 días.
- [ ] T009 Incorporar los clientes siguientes de uno en uno hasta un máximo
  inicial de cinco, con la misma puerta de salida por etapa.
- [ ] T010 Registrar las métricas agregadas y consumos reales del piloto sin
  almacenar información sensible.
- [ ] T011 Revaluar el soporte de más de una réplica solo después de hacer
  durable la ejecución del Laboratorio.
