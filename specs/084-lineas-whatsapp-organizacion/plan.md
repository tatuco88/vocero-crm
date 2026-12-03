# Plan: Varias líneas de WhatsApp por organización

**Branch**: `main` | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Carril**: ciclo completo. La fase agrega varias credenciales, fija cada
conversación a una línea y modifica APIs internas y el enrutamiento de Meta.

## Resumen

Extender `meta_credentials` de una conexión por organización a una por Phone
Number ID. Persistir la línea de origen en cada conversación, dividir los hilos
de un mismo contacto por número y usar la credencial exacta en todos los envíos
y trabajos diferidos. Gestionar las líneas desde Ajustes, permitir elegir una al
iniciar un chat y aislar las plantillas por cuenta Meta. Migrar chats y plantillas
existentes sin perder credenciales ni historial.

## Contexto técnico

**Lenguaje/versión**: TypeScript estricto, Node.js 20+, Next.js 15, React 19.  
**Dependencias**: Drizzle, PostgreSQL, AES-256-GCM existente; no se añade paquete.  
**Almacenamiento**: PostgreSQL; migración Drizzle `0038_whatsapp_multiple_lines`.  
**Pruebas**: Vitest + self-test PostgreSQL/Playwright y mocks de Graph.  
**Plataforma**: contenedor Next standalone; un proceso con workers in-process.  
**Rendimiento**: búsquedas indexadas por organización, Phone Number ID y cuenta; no
se descifran tokens de otras organizaciones.  
**Alcance**: credenciales, webhooks, conversaciones, salidas, medios,
reacciones, estados, plantillas, Ajustes, inicio manual, doctor/estado y docs.

## Constitution Check — antes de investigar/diseñar

- **I/III**: credenciales cifradas, scope por tenant, línea siempre resuelta y
  verificada; desconexión conserva historial sin redirigirlo. Sin acceso de
  superadmin a chats.
- **II**: solo WhatsApp Cloud API oficial mediante `src/lib/meta/client.ts`; sin
  dependencia o proveedor nuevos.
- **IV**: índices únicos/idempotencia existentes se conservan; el conflicto de
  Phone Number ID/WABA se rechaza; repetir save/DELETE y webhooks no duplica.
- **V/IX**: pruebas de modelo, aislamiento, migration vacía/existente y flujo
  visible con dos números simulados; nada alcanza Meta real desde tests.
- **VI/VII**: research, modelo, plan, contratos y tareas quedan escritos antes
  de código. Sin supuestos ocultos sobre línea por chat, plantillas o fallback.
- **VIII**: una organización representa al negocio; no se añade broadcast,
  perfiles por número ni canal no oficial.

**Resultado**: conforme; no requiere enmienda constitucional ni excepción.

## Diseño

1. **Esquema/migración**: quitar la unicidad por organización en credenciales;
   mantener Phone Number ID único global. Agregar la línea y su rótulo snapshot a
   conversación. Backfill desde la conexión única existente. Reemplazar la
   unicidad org/contacto con índices parciales por WhatsApp × línea y conservar
   la de canales restantes. Agregar `template.account_id`, backfill y cambiar su
   índice único.
2. **Servicio de credenciales**: listar, resolver por ID/línea/cuenta, guardar
   una línea por `phone_number_id`, cifrar token, rechazar ID de otro tenant y
   marcar reconexión por línea. `getCredentialsByOrg` solo devuelve la conexión
   si es única; los caminos con conversación nunca usan ese helper.
3. **Entrada**: webhook ya resuelve organización por Phone Number ID. Pasar la
   línea a `ingestInboundMessage` y ecos; crear/reutilizar la conversación por
   contacto × línea. Estados y adjuntos quedan bajo la misma línea del payload.
4. **Salida**: `send.ts`, plantillas, reacciones, typing, subida/descarga de
   medios, CAPI y endpoint del cerebro resuelven línea desde la conversación;
   mismatches o líneas desconectadas fallan cerrados.
5. **Plantillas**: account ID, sync/create/status por cuenta y envío compatible
   con la cuenta de la conversación. Actualizar contratos y selector en Ajustes,
   compositor e inicio desde contacto.
6. **Conectar/desconectar**: GET lista metadatos de todas las líneas; PUT añade
   o actualiza solo el Phone Number ID; DELETE recibe ID de fila; el endpoint
   histórico solo desconecta si existe una línea (409 si hay varias). Registrar
   y quitar overrides de webhook por número y conservar overrides de cuenta
   mientras quede al menos una línea.
7. **Interfaz**: lista y estado por número, alta manual/Embedded Signup para
   agregar, desconexión independiente y confirmada; el selector al iniciar chat
   solo presenta las conexiones de su organización. Distintivo de línea en cada
   hilo y fila de Bandeja.
8. **Compatibilidad**: instaladores con una línea migran automáticamente; con
   una conexión, cuerpos antiguos sin Phone Number ID conservan su camino. Con
   varias líneas, las operaciones ambiguas piden una selección y no eligen
   arbitrariamente.

## Estructura afectada

```text
src/lib/db/schema.ts
src/lib/db/ids.ts
drizzle/0038_whatsapp_multiple_lines.sql
src/server/whatsapp/{credentials,templates,media,escribiendo,connect}.ts
src/server/inbox/{ingest,send,queries,reacciones}.ts
src/server/http/{conversations,templates}.ts
src/app/api/settings/whatsapp/*
src/app/api/templates/*
src/app/api/contacts/[id]/start-conversation/route.ts
src/components/settings/{whatsapp-wizard,templates-client}.tsx
src/components/contacts/start-conversation.tsx
src/components/inbox/{conversation-list,template-sender}.tsx
tests/unit/*whatsapp* tests/unit/*templates* tests/unit/*send*
scripts/e2e-organizaciones.mjs
specs/084-lineas-whatsapp-organizacion/
```

## Estrategia de verificación

- Revisar SQL generado; instalar desde cero y actualizar una base de fase 3 con
  credenciales, conversaciones y plantillas sintéticas existentes; confirmar
  cifrado y backfill.
- Unit: índice/servicio de credenciales, pertenencia tenant, matching por línea,
  serialización de conversaciones, conflictos webhook, cuenta/plantillas y
  desconexión de cuentas compartidas por líneas.
- Self-test PostgreSQL: dos números del mismo tenant y un tercero de otra org;
  recepción, estados, adjuntos, typing, texto/plantilla/reacción, error al
  desconectar, sin cruces ni fallback; un contacto tiene dos hilos por línea.
- Playwright: lista/alta/desconexión de números y selector al iniciar; escritorio
  y móvil; observar cada flujo, no solo el HTTP.
- Gates: typecheck, lint, Vitest, build y E2E; limpiar servidor y BD desechables.

## Riesgos y mitigación

- **Fallback silencioso de credenciales:** helper devuelve null con varias
  conexiones; toda operación de hilo consulta por su número persistido.
- **Cuenta Meta compartida:** el override de cuenta no se quita al borrar una
  de varias líneas; la pertenencia ambigua a varios tenants no enruta eventos.
- **Migration de conversaciones:** cada organización tenía una sola conexión;
  el backfill es determinista. Sin conexión queda null y el envío se bloquea.
- **Plantillas duplicadas:** el índice incluye account ID; nombre/idioma iguales
  en dos WABA dejan de colisionar.
- **In-process:** el bus y workers siguen requiriendo una sola réplica; medir y
  reemplazarlos pertenece a fase 5.

## Complejidad

La línea debe quedar almacenada en `conversation`: resolver la primera
credencial de la organización rompería la correspondencia de entrada/salida.
Separar el hilo por línea también es necesario para un contacto que escriba a dos
números sin dividir su identidad comercial.
