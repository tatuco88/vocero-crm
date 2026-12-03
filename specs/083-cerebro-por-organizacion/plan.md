# Plan: Cerebro por organización

**Branch**: `main` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Carril**: ciclo completo. La feature agrega una tabla con secreto cifrado, cambia la selección de tenant de `/api/bot/*` y modifica dispatch/health en ejecución.

## Resumen

Cada organización conecta un único servicio de cerebro con destino y llave propios. La llave se genera dentro del CRM, se cifra para firmar turnos salientes y se indexa por hash para autenticar llamadas entrantes. Las variables heredadas siguen operando solo para `principal` hasta que se cree una fila administrada; la fila persiste incluso al revocar para impedir que el entorno reactive la llave antigua.

## Contexto técnico

**Lenguaje/versión**: TypeScript estricto, Node.js 20+, Next.js 15, React 19.  
**Dependencias**: Drizzle, PostgreSQL, AES-256-GCM existente; Zod y componentes de formulario propios. Sin dependencia nueva.  
**Almacenamiento**: PostgreSQL; migración Drizzle `0037_brain_connection`.  
**Pruebas**: Vitest + self-test E2E PostgreSQL/Playwright según interfaz.  
**Plataforma**: contenedor Next standalone; un proceso con worker in-process actual.  
**Rendimiento**: auth por hash único, no se hace escaneo/comparación N contra todas las llaves. Los GET de status consultan una fila por organización y agregados existentes del outbox.  
**Alcance**: `/api/bot/*`, dispatch, health, onboarding, Laboratorio, Ajustes → Agente, migración y documentación de contratos.

## Constitution Check — antes de investigar/diseñar

- **I**: cifrado en reposo, hash de lookup, llave de un solo vistazo, ninguna clave en logs; HTTPS externo recomendado, pero el despliegue self-hosted puede usar host interno HTTP igual que hoy.
- **II**: sin terceros nuevos; cifrado/autenticación locales; DB propia.
- **III**: key hash deriva tenant, servicio confirma organización active; cada búsqueda/worker tiene el ID del outbox o la sesión validada; superadmin no tiene bypass.
- **IV**: upsert por org, rotación con una sola llave válida, tombstone para revocación y fallback determinista.
- **V/IX**: pruebas automatizadas, migración en instalación vacía/existente y flujo real de UI; keys de prueba aleatorias y servicios localhost, sin usar Meta/producción.
- **VI**: spec, research, data-model y contrato redactados antes de código; plan revisa diseño antes de tasks/implementación.
- **VIII**: una conexión por negocio; varios cerebros/conexiones por tenant se dejan fuera.

**Resultado**: conforme; no requiere enmienda constitucional ni excepción.

## Diseño

1. **Migración**: agregar `brain_connection` con org unique/FK, URL(s), ciphertext/IV/tag, hash unique, prefijo/últimos cuatro, timestamps de creación/uso/actualización y revocación; checks de nullabilidad para el bloque cifrado. No se toca la información existente.
2. **Servicio de conexión** (`src/server/brains/connection.ts`): lectura pública y secreta, validación de URL, crear/update, rotar, revocar, resolver env legacy; compatibilidad heredada solo para slug `principal` sin fila. Primer save importa la llave global existente si es segura; si no, genera llave nueva. Nunca se devuelve una llave importada.
3. **Auth del cerebro**: reemplazar `requireBotKey` + `resolveInstanceOrg` por un wrapper de ruta que valida hash, comprueba tenant activo, aplica 1.200/min por org y marca actividad por org. Mantener `resolveInstanceOrg` solo donde ya lo consumen API v1/OAuth.
4. **Dispatch**: `deliver` toma configuración por `FilaDespacho.organizationId`. Worker deja de bloquear orgs distintas de principal, pero retiene el guard de organización activa/suspendida. Estado, red de seguridad, Laboratorio y puerta de encendido usan la misma resolución.
5. **Arranque dinámico**: al arrancar, el worker consulta si existe conexión administrada activa o despacho legacy de principal y retoma pendientes. Al guardar/rotar una conexión activa se despiertan worker y red de seguridad sin reiniciar contenedor.
6. **Interfaz**: nueva pantalla Ajustes → Cerebro con URL, health opcional, estado y metadatos de llave; alta/rotación muestra la nueva llave una vez con botón copiar; revocar confirma efecto y conserva los URLs. Solo owner/admin la ve y opera.
7. **Compatibilidad y contratos**: los cuerpos de `/api/bot/*` y eventos no cambian. `/api/bot/*` resuelve org por credential; firma/headers existentes se mantienen. API v1 OAuth y sus llaves quedan intactos.

## Estructura afectada

```text
src/lib/db/schema.ts
src/lib/db/ids.ts
drizzle/0037_brain_connection.sql
src/server/brains/connection.ts
src/server/bot/auth.ts
src/server/brains/config.ts
src/server/brains/deliver.ts
src/server/dispatch/{worker,estado,red-de-seguridad}.ts
src/server/http/{settings-brain,agent-brain-status,agent-profile}.ts
src/app/api/settings/brain/route.ts
src/components/settings/brain-client.tsx
src/app/(app)/settings/brain/page.tsx
src/lib/nav.ts
tests/unit/brain-connection.test.ts
tests/unit/brain-connection.test.ts
tests/unit/bot-gateway.test.ts
tests/unit/dispatch-boot.test.ts
tests/unit/despacho-contrato.test.ts
scripts/e2e-organizaciones.mjs
specs/083-cerebro-por-organizacion/
```

## Estrategia de verificación

- Revisar SQL de migración y aplicarla desde una instalación limpia y desde el
  esquema de fase 2; tabla vacía preserve el fallback de `principal`.
- Unit: hash/cipher, validación y rechazo de URLs, importación heredada solo en
  principal, tombstone, rotación/revocación, status por org, hash lookup,
  tenant activo/suspendido, budget por tenant y firma por organización.
- Self-test E2E (`scripts/e2e-organizaciones.mjs`): dos orgs; config como owner; no lectura/escritura por member o
  superadmin; llaves A/B; intento de cruzar context/profile/write; rotación;
  revocación; legado limitado a principal.
- Browser: ajuste, reveal/copy, guardar, rotar y revocar con Playwright a
  escritorio y móvil; sin llaves en recargas ni logs.
- Gates: typecheck, lint, Vitest, build y guiones E2E; limpieza de base/servidor
  desechables.

## Riesgos y mitigación

- **Rotación requiere coordinación con el cerebro**: confirmar en UI, revelar una vez, advertir que actualizar `CRM_BOT_API_KEY` es inmediato y comprobar ambos lados con `/health`/última llamada.
- **Migración de secreto legacy**: nunca hacerlo en SQL ni en logs; cifrar en el primer cambio administrado del tenant original, o seguir leyendo del env mientras no haya fila.
- **Worker en una instancia compartida**: cada outbox conserva org; al suspender se pausa sin redirigir y sin ejecutar el cerebro de otro tenant.
- **Rate limit en varias instancias**: sigue in-process como en el diseño actual y no ofrece presupuesto distribuido; la fase 5 cubrirá colas/event bus/observabilidad.

## Complejidad

Sin violaciones de constitución. La tabla separada y el wrapper de auth son necesarios porque el secreto y el destino comparten ciclo de vida por tenant y la tabla global API v1 tiene un protocolo y permisos diferentes.
