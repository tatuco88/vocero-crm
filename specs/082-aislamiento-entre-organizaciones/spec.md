# Aislamiento entre organizaciones — fase 2

**Carril:** ligero, sin migración ni cambio intencional de contratos públicos.
**Estado:** especificado antes de implementar; deriva de la fase 2 del roadmap multi-cliente.

## Objetivo

Demostrar y cerrar los bordes donde consultas, uniones, adjuntos, eventos de
webhook o trabajos en segundo plano podrían leer, modificar, guardar o procesar
datos fuera de la organización autorizada.

## Alcance

- Auditar rutas autenticadas de la UI, API v1/MCP y superficies públicas que
  resuelven una organización desde una asociación persistida.
- Reforzar las consultas y uniones entre entidades de dominio con
  `organization_id`, incluyendo búsquedas, conversaciones, contactos, mensajes,
  adjuntos, Laboratorio, notas, agenda y resultados.
- Mantener el aislamiento al reclamar y actualizar trabajos globales; un worker
  puede recorrer varias organizaciones, pero cada fila conserva su propio tenant.
- Resolver y guardar por separado las partes de un webhook que pertenezcan a
  organizaciones distintas. La suspensión de una organización no debe retener
  los eventos de otra.
- Verificar que SSE, archivos, búsqueda y errores no permitan observar datos ni
  existencia de IDs de otra organización.
- Revisar rate limits para confirmar que frenan abuso sin usarse como permiso ni
  incluir datos de un tenant en sus claves o respuestas.

## Criterios de aceptación

1. Toda ruta de dominio obtiene el tenant de una sesión/membresía vigente o de
   una credencial/asociación autenticada; un `organization_id` enviado por el
   cliente nunca cambia ese alcance.
2. Lecturas y escrituras por identificador responden igual ante un ID ajeno y
   uno inexistente, sin efectos laterales.
3. Las uniones y subconsultas que devuelven datos relacionados exigen que ambas
   filas pertenezcan a la misma organización.
4. Dos clientes reciben solo sus propios eventos SSE y contenido de adjuntos;
   la búsqueda/listado de uno no devuelve mensajes, contactos, etapas ni medios
   del otro.
5. El procesamiento, reintento, suspensión y actualización de un trabajo usa
   la organización persistida de esa fila. Un lote webhook mixto se separa por
   organización antes de guardarlo y procesarlo.
6. Los errores y límites de tasa no revelan si un recurso ajeno existe ni
   exponen payloads, tokens u otros secretos.
7. El self-test con PostgreSQL verifica los cruces relevantes y las pruebas
   unitarias fijan la partición de webhooks y las guardas de consultas.

## Fuera de alcance

- Credenciales y despacho del cerebro por organización (fase 3).
- Varias líneas de WhatsApp por organización (fase 4).
- Aislamiento mediante RLS, varias réplicas, colas externas y límites
  distribuidos: requieren decisiones operativas propias.
- Concesión temporal de soporte del superadmin.

## Revisión constitucional

Cumple el Principio III: la organización activa sale de la sesión validada y las
integraciones/trabajos resuelven el tenant desde asociaciones guardadas. No se
agrega un bypass de superadmin ni un identificador de tenant confiado desde el
navegador. No hay migración prevista; si la auditoría demuestra que hace falta
cambiar el modelo o un contrato, se detendrá ese cambio y se especificará como
ciclo completo antes de implementarlo.

## Resultado de la auditoría de límites y errores

- Las llaves de API v1 y MCP limitan por credencial autenticada; las
  simulaciones de la UI, por organización; las superficies públicas usan IP y,
  en los formularios, también el slug. El webhook de formulario conserva un
  tope anónimo por IP antes de validar su secreto, para no permitir que slugs
  inventados creen buckets ilimitados.
- El `/api/bot/*` aún tiene el presupuesto global heredado de la única llave
  del cerebro de `principal`. Esa llave solo puede resolver `principal` en esta
  fase; convertirla a credenciales y presupuesto por organización pertenece a
  la fase 3.
- Los IDs de dominio ajenos e inexistentes responden igual en las lecturas por
  ID cubiertas. No se encontró una superficie de exportación adicional a las
  listas y búsquedas auditadas.

## Verificación y cierre

- `tsc --noEmit`: pasó.
- ESLint: pasó.
- Vitest: 143 archivos y 1.728 pruebas pasaron. Se ejecutó en un worker porque
  dos suites usan servidores HTTP locales; bajo el sandbox esas pruebas no
  podían conectarse a localhost.
- Self-test E2E PostgreSQL: 68/68 comprobaciones pasaron sobre una base
  desechable. La base y el servidor de prueba se eliminaron al finalizar.
- Build de producción: pasó con Next.js 15.5.28.
- No se añadió migración ni se alteraron contratos públicos.

Excepciones conocidas que continúan para la fase siguiente: el límite de tasa
global heredado de `/api/bot/*` usa la llave única del cerebro de `principal`;
las tablas de identidad global (usuario/OAuth) y el estado agregado de salud no
son datos de dominio tenant. Las credenciales y límites del cerebro pasan a
organización en fase 3.
