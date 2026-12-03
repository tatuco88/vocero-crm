# Tareas — Aislamiento entre organizaciones, fase 2

## Auditoría y correcciones

- [x] T001 Inventariar rutas, lecturas/escrituras por ID, uniones, subconsultas y superficies públicas; registrar excepciones globales justificadas.
- [x] T002 Reforzar con `organization_id` las consultas y uniones de conversación, contacto, lead, mensaje y medio.
- [x] T003 Auditar Laboratorio, agenda, búsqueda, API v1/MCP, OAuth, adjuntos y eliminación; añadir el tenant a toda lectura/escritura por ID con contexto disponible.
- [x] T004 Hacer que la resolución y persistencia de webhooks separe lotes que correspondan a varias organizaciones y no mezcle ni retenga eventos de tenants distintos.
- [x] T005 Asegurar que reclamos, reintentos, borrados y actualizaciones de workers llevan la organización persistida del trabajo.
- [x] T006 Revisar SSE, rate limits, payloads de error y logs para prevenir cruces o filtraciones laterales.

## Verificación

- [x] T007 Añadir regresiones unitarias para partición de webhooks y guardas de tenant en joins/servicios auditados.
- [x] T008 Extender el self-test PostgreSQL con lecturas/escrituras cruzadas, medios y resultados de Laboratorio; probar webhook mixto con dos organizaciones.
- [x] T009 Ejecutar typecheck, lint, Vitest, build y self-test E2E sobre base desechable local; confirmar limpieza. Resultado: typecheck y lint limpios; Vitest 143 archivos/1.728 pruebas; self-test PostgreSQL 68/68; build de producción verificado. La base desechable y el servidor local se limpiaron.
- [x] T010 Registrar los hallazgos, las excepciones globales aceptadas y el estado de cada criterio de la fase 2.
