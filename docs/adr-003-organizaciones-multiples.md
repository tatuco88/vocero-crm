# ADR-003 — Varias organizaciones en una instalación self-hosted

**Estado:** aceptado; ratificado por el responsable del proyecto el 2026-12-02
**Fecha:** 2026-12-02

## Contexto

La constitución vigente define una instalación por negocio. El roadmap comercial busca atender varios clientes con una sola instalación para reducir despliegues duplicados. El esquema ya separa datos por `organization_id`, pero la sesión, la configuración del cerebro y la conexión de WhatsApp todavía suponen una organización o línea única.

## Decisión

1. Una instalación lógica puede alojar varias organizaciones independientes; una organización equivale a un negocio cliente.
2. Solo el superadmin de la instalación crea organizaciones mediante un flujo restringido e invita al primer dueño con un enlace de un solo uso. El dueño activa su cuenta y establece su contraseña; el registro público permanece cerrado por defecto.
3. El dueño de cada organización administra sus propios usuarios, roles, conexiones y configuración del agente.
4. El superadmin es un rol de plataforma distinto de `owner`/`admin` de una organización. Puede suspender una organización y consultar métricas operativas agregadas, pero no es miembro de sus tenants por defecto ni tiene acceso automático a sus chats, contactos o archivos. El soporte requiere una concesión explícita, temporal y auditable.
5. La aplicación y Postgres se comparten inicialmente. Cada operación de dominio exige contexto de organización validado; webhooks y trabajos en segundo plano resuelven el tenant a partir de asociaciones y credenciales persistidas.
6. Cada organización tendrá su configuración y credencial de conexión al cerebro. El agente no obtiene su organización de un campo arbitrario enviado por un cliente.
7. Una organización puede conectar varios números oficiales de WhatsApp Cloud API. Todas las líneas comparten inicialmente bandeja, pipeline y perfil del agente; cada conversación queda asociada al número que recibió el mensaje y responde por esa línea. Una conversación manual exige elegir línea.
8. No se añade billing, registro público de empresas ni un plano SaaS central en este alcance.

## Consecuencias

- La frontera `organization_id` deja de ser preparación futura y se vuelve requisito de seguridad probado de cada ruta, consulta y trabajo asíncrono.
- La organización activa debe salir de una membresía validada; seleccionar un tenant en la interfaz no basta para autorizarlo.
- Las llaves del cerebro y los destinos del despacho pasan de configuración global a configuración por organización, con rotación y revocación.
- Las credenciales de WhatsApp pasan a modelar varias conexiones por organización. La línea debe propagarse desde la recepción hasta envío, medios, plantillas y estados.
- La actualización existente conserva su organización y convierte su conexión actual en la primera línea, sin perder datos.
- Una sola instancia reduce el costo de despliegue, pero aumenta la exigencia de aislamiento y de medición operativa. Este ADR no declara que los recursos actuales soporten una carga determinada.
- Antes de escalar a varias réplicas hay que sustituir el bus SSE en memoria por una entrega compartida entre procesos.

## Alternativas consideradas

- **Una instalación por negocio:** mantiene aislamiento operativo fuerte y poca complejidad de aplicación, pero multiplica despliegues y consumo base.
- **Multiempresa con base de datos separada por negocio:** mejora la separación física, pero aumenta la complejidad de despliegue, migraciones y operación para el objetivo inicial de 4–5 clientes.
- **SaaS con autoservicio, billing y consola central:** mayor alcance y costo; no es necesario para el piloto self-hosted.

## Resolución

El responsable del proyecto confirmó los tres puntos operativos propuestos el 2026-12-02. La enmienda se aplicó en la constitución 1.5.0. Las features de implementación requieren ciclo completo antes de tocar datos o contratos publicados.
