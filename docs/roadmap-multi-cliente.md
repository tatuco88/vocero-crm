# Roadmap: varios clientes y varios teléfonos

**Estado:** fases 0–3 completadas; implementación de fase 4 lista en la rama de trabajo, pendiente de verificación con PostgreSQL y prueba de dos líneas
**Objetivo:** una instalación de Vocero atiende a varias empresas aisladas. Cada empresa tiene su equipo, configuración de agente y uno o más números oficiales de WhatsApp Cloud API.

## Decisión de alcance ratificada

La constitución 1.5.0 permite que una sola instancia lógica aloje varios negocios (organizaciones/tenants). El responsable ratificó el cambio de alcance y el modelo operativo el 2026-12-02. Antes de implementar una función observable o una migración siguen siendo obligatorios sus specs y planes de ciclo completo.

La decisión ratificada está en [la enmienda multiempresa](propuesta-enmienda-multiempresa.md) y [ADR-003](adr-003-organizaciones-multiples.md): solo el superadmin crea organizaciones e invita a sus dueños mediante una invitación de un solo uso; cada dueño administra su equipo. El superadmin puede suspender una organización, pero no obtiene acceso automático a sus conversaciones o datos comerciales.

El límite de seguridad no cambia: cada negocio solo puede ver y modificar sus datos, credenciales, conversaciones y configuración. La organización sigue siendo la frontera de tenant y toda consulta de dominio debe llevar su alcance.

## Situación actual comprobada

- El esquema incorpora `organization_id` y el helper `scoped()`. La fase 2 auditó rutas, consultas, uniones, subconsultas, SSE, webhooks, adjuntos, búsquedas, resultados y workers; los filtros de tenant se reforzaron y el self-test cubre los cruces principales.
- El alta inicial crea `principal` y su primer propietario-superadmin. La fase 1 añade administración, invitaciones, selección de organización activa y validación de membresía. Typecheck, lint, build, 1.722 pruebas unitarias, migraciones de instalación vacía/existente y 54 comprobaciones E2E pasan; selector y consola se revisaron a 1440px y 390px.
- La fase 3 ya guarda por organización las URL del cerebro/despacho y una llave API cifrada; autentica por hash, admite rotación y revocación, y limita la configuración global heredada a `principal` mientras no tenga una fila administrada.
- La implementación de fase 4 permite varias credenciales por organización, fija la línea en cada conversación y resuelve envíos, medios, typing, reacciones, conversiones y plantillas desde esa línea. La migración `0038_whatsapp_multiple_lines` y el comportamiento con dos números todavía deben verificarse con PostgreSQL y E2E antes de habilitar varias líneas en producción.
- Las credenciales de WhatsApp se cifran en reposo y las conexiones existentes ya tienen una fila que se puede migrar conservando su organización.

Referencias: `src/server/auth/on-signup.ts`, `src/lib/auth/session.ts`, `src/server/bot/auth.ts`, `src/server/brains/config.ts`, `src/lib/db/schema.ts`, `src/server/whatsapp/credentials.ts` y `src/server/inbox/send.ts`.

## Modelo de producto propuesto

- **Un cliente = una organización.** Sus usuarios, contactos, conversaciones, pipeline, marca, conocimiento y agente pertenecen a esa organización.
- **Un usuario puede tener membresía en una o varias organizaciones.** La organización activa se selecciona explícitamente y el servidor verifica que el usuario sea miembro antes de atender una petición.
- **Una organización puede conectar varios números de WhatsApp Cloud API.** Al principio todos comparten la bandeja, el pipeline y el perfil del agente de esa organización.
- **Cada conversación conserva el número por el que entró.** Las respuestas salen por ese mismo número. Al iniciar una conversación manual, el agente elige la línea de salida.
- **Cada organización tiene su propia conexión al cerebro.** El cuerpo de una petición nunca puede escoger libremente otro `organization_id` para cambiar de tenant.
- La primera versión de esta capacidad la opera el dueño de la plataforma con invitaciones controladas. No incluye cobros, planes, autoservicio público ni una plataforma SaaS completa.

## Fases

| Fase | Trabajo | Criterio para avanzar |
|---|---|---|
| **0. Ratificar el alcance — completada** | Ratificar la enmienda constitucional y definir el alta por operador, invitación de un solo uso, suspensión sin borrado y ausencia de acceso automático del operador a los chats. | Constitución 1.5.0 y ADR-003 aceptado el 2026-12-02. |
| **1. Contexto de organización — completada** | Incorporar selección de organización activa; verificar la membresía en cada petición; soportar invitaciones y alta controlada de otra empresa; evitar que IDs enviados por el navegador determinen el tenant. Conservar el acceso de la organización existente tras actualizar. | Gates de código y migración pasan; 54 comprobaciones E2E cubren dos tenants, invitaciones, suspensión, lectura/escritura cruzada y bloqueo del cerebro global; consola y selector revisados en escritorio y móvil. |
| **2. Aislamiento completo — completada** | Auditar consultas HTTP, componentes de servidor, SSE, webhooks, adjuntos, búsquedas, resultados y trabajos en segundo plano. Reforzar las uniones y escrituras por tenant, separar lotes mixtos de webhooks y revisar rate limits y errores. | Typecheck, lint, build y 1.728 pruebas unitarias pasan; self-test PostgreSQL: 68/68 comprobaciones. Se verifican lecturas/escrituras cruzadas, búsqueda, eventos, medios, resultados y Laboratorio. Sin migración ni cambio de contrato público. |
| **3. Cerebro por organización — completada** | Sustituir la configuración única por credenciales de API y destino de despacho asociados a cada organización. Guardar secretos cifrados o hashes de verificación, permitir rotación/revocación y resolver el tenant desde la credencial autenticada o la conversación. Mantener compatibilidad de actualización para la instalación actual. | Gates locales pasan; 1.730+ pruebas unitarias, self-test PostgreSQL/Playwright 98/98 y migración 0037 desde una base de fase 2 verificada preservando la organización existente. Dos organizaciones usan llaves y destinos aislados; guardar, copiar, rotar y revocar se comprobó en escritorio y móvil. |
| **4. Varios teléfonos por organización — implementación lista; validación pendiente** | Permitir varias conexiones Cloud API por negocio; conservar token cifrado por conexión; enrutar eventos, estados, medios, plantillas y respuestas por la conexión correcta. Asociar la conversación a su línea de entrada y permitir elegir línea para conversaciones iniciadas manualmente. Desconectar una línea sin borrar las demás ni sus conversaciones. | Pendiente aplicar/verificar `0038` en instalación vacía y al actualizar la fase 3, completar los flujos E2E, probar dos números y revisar el aislamiento entre organizaciones. |
| **5. Operación y capacidad — implementación local; verificación pendiente** | Medir actividad, errores de Meta, reintentos y pendientes por organización y por línea, sin registrar secretos. Limitar abusos por tenant y observar CPU, memoria, Postgres y latencia durante el piloto compartido. Compartir eventos SSE con PostgreSQL y ampliar los despachos a organizaciones activas. | Ya están el esquema, endpoints privados, presupuestos compartidos, snapshot de recursos y fanout SSE. Pendiente aplicar/verificar `0039` en PostgreSQL, ejecutar pruebas y medir la carga real. Sigue soportada una sola réplica web mientras el Laboratorio no tenga ejecución durable. |
| **6. Piloto gradual** | Migrar la organización actual sin cambiar sus IDs ni perder datos; conectar una segunda empresa de prueba; luego incorporar clientes reales de forma escalonada (2, 3 y hasta 5 inicialmente). Revisar métricas y fallos antes de aumentar. | Cada etapa funciona durante el periodo acordado sin cruces de datos, pérdida de webhooks ni crecimiento sostenido de pendientes; queda documentado el consumo real. |

## Orden recomendado

1. Selección de organización y aislamiento de extremo a extremo (fases 1 y 2, completadas).
2. Credenciales del cerebro y destino del despacho por organización (fase 3, completada).
3. Validar con PostgreSQL y E2E la implementación de varias líneas de WhatsApp por organización (fase 4); luego probar dos números antes de producción.
4. Completar la verificación de fase 5 y medir el piloto con pocos clientes antes de aumentar. No escalar a varias réplicas hasta volver durable la ejecución del Laboratorio.

No conviene empezar por aumentar CPU: primero hay que corregir el enrutamiento y aislamiento que hoy presuponen una sola empresa. El servidor actual puede servir para un piloto pequeño si sus cuotas reales lo permiten; este roadmap no promete capacidad para picos de producción sin medirlos.

## Migración y compatibilidad

- Las tablas y filas de la instalación actual mantienen sus `organization_id` e identificadores.
- La conexión de WhatsApp actual se convierte en la primera línea de su organización, preservando el secreto cifrado y el `phone_number_id`.
- Los cambios de esquema serán migraciones aditivas revisadas; no se borran conexiones ni conversaciones como parte del despliegue.
- Las llaves y destinos globales actuales solo se traducen a la organización existente durante una ruta de actualización definida. No se reutilizan para autenticar a todas las organizaciones una vez activado el modo multiempresa.
- `/api/bot/*`, los webhooks y el evento de despacho son contratos existentes: cada cambio debe estar especificado y mantener compatibilidad o introducir una versión explícita.

## Fuera del primer alcance

- Cobro, suscripciones, cuotas comerciales o panel de facturación.
- Alta pública abierta de empresas.
- Varios agentes con perfiles distintos dentro de una misma empresa, asignados por número; inicialmente todas sus líneas comparten el agente de la organización.
- Canales no oficiales de WhatsApp.
- Separar la base de datos de cada cliente o desplegar una instancia por empresa como requisito.

## Especificación siguiente

Las fases 0–3 están completas. La fase 4 ya implementa varias líneas de WhatsApp por organización, con enrutamiento de entrada y salida por conexión. La fase 5 puede avanzar como preparación operativa; antes de habilitar varias líneas con clientes, falta probar la migración `0038` con PostgreSQL en instalación vacía y actualización, completar los flujos E2E y comprobar dos números.
