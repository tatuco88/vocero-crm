# Plan: Organizaciones múltiples y sesión activa

**Branch**: `codex/081-organizaciones-y-sesion` | **Date**: 2026-12-02 | **Spec**: [spec.md](spec.md)

**Carril**: ciclo completo. La feature toca el modelo de autenticación, crea nuevas organizaciones, añade un rol de plataforma y cambia el contexto de todas las peticiones del CRM.

## Resumen

Habilitar la administración controlada de varias organizaciones desde una instalación: un superadmin crea el tenant y una invitación de dueño, mientras cada usuario entra solo a organizaciones donde tiene membresía. La organización activa vive en la sesión Better Auth y `requireSession` la valida en cada petición. La instalación existente conserva su tenant y su dueño original; no se concede al superadmin acceso a otros negocios.

## Constitution Check

- **I. Seguridad**: el tenant se deriva de la sesión autenticada y se verifica contra `member`; IDs enviados por el cliente nunca conceden acceso. El enlace de invitación se trata como secreto temporal.
- **II. Soberanía**: no se agrega proveedor de correo como dependencia del núcleo; el dueño comparte el enlace generado.
- **III. Multi-Tenancy**: cada organización es independiente; las consultas siguen usando `scoped()` con el tenant validado.
- **IV. Idempotencia**: aceptar una invitación y crear una organización deben ser idempotentes o rechazar duplicados sin efectos parciales.
- **V/IX. Verificación**: la especificación exige pruebas de aislamiento y flujo de invitación; la implementación no se declara terminada sin la verificación técnica y funcional exigida por el proyecto.
- **VI. Specs antes de código**: se preparan spec, research, data-model, contratos y tasks antes de implementar.
- **VIII. Foco**: una organización por negocio cliente; no hay billing ni marketing masivo.
- **Riesgo conocido**: el cerebro global y los números de WhatsApp únicos por organización todavía no soportan clientes reales con agentes/líneas independientes. Las organizaciones nuevas quedan en modo bandeja manual hasta las fases 3 y 4 del roadmap.

## Contexto técnico

**Stack**: Next.js 15, React 19, TypeScript estricto, Better Auth 1.6.23, Drizzle y Postgres.
**Esquema actual**: `session.active_organization_id` existe; ya existen `organization`, `member` e `invitation`; `organization` todavía no tiene estado suspendido.
**Cambio de datos**: migraciones aditivas para `instance_admin`, estado de organización y hash del token de activación; backfill del dueño de `principal`.
**Auth**: bloquear `allowUserToCreateOrganization` en el plugin; sesión con `activeOrganizationId` validado contra `member`; proteger las rutas de administración de instalación con `instance_admin`.
**Contratos**: rutas administrativas internas nuevas y una ruta de invitación; `/api/bot/*`, despacho y webhooks existentes no cambian de forma.
**Estructura**: `src/server/auth/`, `src/lib/auth/`, `src/app/api/platform/`, `src/app/(app)/`, `src/components/` y `drizzle/`.

## Diseño

1. **Migración y bootstrap**: agregar rol de instalación en tabla separada, estado de organización y hash único nullable para tokens de activación. La migración identifica al dueño de `principal`; si no encuentra exactamente una cuenta segura, no asigna superadmin por aproximación y registra el caso de recuperación.
2. **Alta controlada**: una ruta de plataforma valida el superadmin, normaliza nombre/correo y crea tenant, etapas iniciales, perfil y fila de invitación dentro de una transacción. La URL se devuelve una sola vez con `Cache-Control: no-store`; no se registra.
3. **Invitación**: la página acepta un token válido. Una sesión existente con correo coincidente acepta la invitación; una persona nueva puede registrarse solo mientras la invitación exista y su correo coincida. Better Auth consume la invitación una vez.
4. **Contexto de sesión**: `requireSession` lee `activeOrganizationId`, consulta la membresía actual y valida que el tenant siga activo. Una única membresía puede activarse automáticamente; varias pueden cambiarse explícitamente mediante `POST /api/organizations/active`.
5. **Selector y consola**: el usuario ve nombres de sus propias organizaciones; el superadmin tiene una consola de administración separada que lista metadatos mínimos, invitaciones y estado, sin consultas de dominio.
6. **Suspensión**: bloquea usuarios y despacho de IA, pero guarda eventos webhook entrantes para que no se pierdan. Reactivar permite procesarlos/reanudar sin borrar datos.
7. **Compatibilidad**: el dueño actual mantiene `principal`; su sesión sigue activa ahí. Las nuevas organizaciones no heredan credenciales globales del cerebro ni conexión de Meta.

## Estrategia de verificación

- Cubrir la migración en base vacía y en una instalación previa con `principal`, conservando IDs.
- Verificar autorización: superadmin puede administrar; owner de negocio no puede crear tenants; superadmin sin membresía no consulta datos del tenant.
- Verificar invitación válida, vencida, cancelada, repetida, email distinto, cuenta existente y registro de cuenta nueva.
- Verificar selector, persistencia de organización activa, membresía revocada y sesión con tenant suspendido.
- Verificar las rutas principales de datos con dos tenants y el intento de leer/escribir IDs cruzados.
- Hacer self-test de UI en navegador contra la aplicación local. No usar la cuenta de Blockshift ni credenciales de Meta reales en pruebas.

## Puertas de salida

- Typecheck, lint y build en verde.
- Pruebas unitarias/contractuales e integración en verde para los casos anteriores.
- Self-test E2E de administración, activación e intercambio de organización.
- Revisión manual de que el superadmin no entra a una bandeja sin membresía y que el enlace no vuelve a mostrarse.
- Antes de habilitar para clientes reales, completar las fases «Cerebro por organización» y «Varios teléfonos por organización».
