# Spec — Piloto gradual multiempresa

**Estado:** procedimiento preparado; el piloto no ha comenzado
**Carril:** ligero (operación; no cambia esquema ni contratos)
**Fase del roadmap:** 6

## Objetivo

Incorporar organizaciones a la instancia compartida paso a paso, conservar los
IDs y datos del negocio existente y detener el crecimiento si aparecen señales
de aislamiento, pérdida de webhooks o saturación. El piloto mide el tráfico
real; no promete capacidad a partir de promedios.

## Reglas de entrada

1. No conectar líneas adicionales de clientes hasta verificar la fase 4:
   migración `0038` desde una instalación fase 3 y vacía, E2E de dos líneas y
   aislamiento entre organizaciones.
2. No declarar lista la fase 5 hasta verificar `0039`, límites compartidos,
   métricas privadas, SSE entre procesos y workers con PostgreSQL.
3. Antes de migrar una base productiva, crear una copia de seguridad y probar
   la restauración en una base aislada. Mantener una sola réplica web.
4. El superadmin invita al dueño; cada dueño configura su equipo, cerebro y
   credenciales oficiales de WhatsApp. La instancia no hereda secretos de
   `principal` y el superadmin no obtiene acceso a los chats.

## Etapas y criterios de aceptación

- **Base existente:** actualizar conservando `organization_id`, usuarios,
  membresías, conversaciones, mensajes, líneas y plantillas; verificar login,
  webhook, Bandeja y envío de prueba tras el despliegue.
- **Organización interna de prueba:** invitar a otro dueño, conectarla a una
  línea de prueba oficial de Meta y a un cerebro de prueba; comprobar que no
  hereda contactos, mensajes ni llaves y que los eventos de ambas
  organizaciones quedan separados.
- **Primer cliente real:** activar una organización con un único cliente,
  después de las etapas anteriores; confirmar con su owner el webhook, envío,
  respuesta del cerebro y aislamiento.
- **Crecimiento:** pasar de 1 a 2, luego 3 y hasta 5 clientes, incorporando de
  uno en uno. Esperar al menos 7 días entre altas como regla inicial del
  piloto.
- **Decisión de avance por etapa:** cero cruces de datos y webhooks agotados;
  sin alertas críticas durante los 7 días; colas sin crecimiento sostenido y sin
  avisos pendientes sin resolver por más de 24 horas. Si falla un criterio, se
  detienen las altas y se corrige antes de continuar.
- **Capacidad:** conservar muestras de los endpoints operativos por fecha y
  etapa. Si CPU o memoria de cgroup son `null`, registrar las métricas que
  exponga el proveedor; no tratarlas como cero.

## Referencia de volumen recibida

Un prospecto reportó **7.908 mensajes de chat** entre diciembre de 2025 y
octubre de 2026. Como referencia aritmética (11 meses), equivale a unos 719
mensajes al mes o 24 al día por negocio. Cinco negocios con ese promedio serían
unos 3.595 al mes o 120 al día. No es un perfil de concurrencia: los picos de
lanzamiento pueden ser mayores y deben medirse por separado.

## Fuera de alcance

- Activar clientes reales, hacer push o desplegar a Blockshift desde esta
  especificación.
- Prometer un número máximo de usuarios, leads o mensajes.
- Escalar a varias réplicas mientras el Laboratorio siga siendo in-process.
- Dar al superadmin acceso a contenido del tenant para resolver soporte.
