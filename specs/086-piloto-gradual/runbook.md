# Runbook — Piloto gradual

Este procedimiento describe cuándo se puede iniciar cada etapa. Hoy las fases
4 y 5 aún tienen validaciones pendientes, así que **el piloto con clientes
reales todavía no debe comenzar**.

## 0. Puerta previa

- [ ] Fase 4: `0038_whatsapp_multiple_lines` pasa en base vacía y al actualizar
  desde fase 3; E2E valida dos líneas, plantillas, medios, estados, desconexión
  y aislamiento entre organizaciones.
- [ ] Fase 5: `0039_operation_capacity` pasa en base vacía y al actualizar;
  límites compartidos, endpoints privados, SSE entre procesos y workers pasan
  sus comprobaciones PostgreSQL.
- [ ] Typecheck, lint, Vitest, build y E2E pasan.
- [ ] Hay una copia de seguridad reciente y una restauración verificada en una
  base aparte.
- [ ] El despliegue tiene una réplica web y hay acceso a `/api/health` y a los
  endpoints de operación.

**Verificación local (2026-12-03):** Laragon respondió en `localhost:5432` y
reportó PostgreSQL 18.4. Las migraciones `0038` y `0039` pasaron en una base
vacía y al actualizar fixtures sintéticos desde la fase 3; se comprobaron IDs
preservados, backfill de línea y cuenta de plantilla, y unicidad por línea.
Typecheck, lint, build y Vitest pasaron (146 archivos, 1.738 pruebas). La suite
necesitó permiso para loopback porque dos archivos levantan servidores HTTP
locales. Esto no cierra la puerta: falta repetir las migraciones con
PostgreSQL 16, completar los E2E e interacciones multi-proceso de fases 4/5,
y probar copia y restauración antes de cualquier migración productiva.

Si una casilla falla, se detiene aquí. No se inicia el piloto con clientes
reales hasta cerrar las comprobaciones pendientes.

## 1. Actualizar la organización existente

1. Anotar el commit e imagen que se van a desplegar y confirmar una sola
   réplica.
2. Crear la copia de seguridad y probar que puede restaurarse fuera de la base
   activa.
3. Desplegar las migraciones `0038` y `0039` con la versión correspondiente;
   revisar los logs de migración sin copiar secretos.
4. Confirmar que sigue existiendo la organización `principal` con los mismos
   IDs y que conserva sus usuarios, membresías, conversaciones, mensajes,
   credenciales, líneas y plantillas.
5. Hacer una prueba breve de inicio de sesión, Bandeja, webhook de entrada,
   envío controlado y `/api/health`.
6. Observar al menos 7 días antes de crear la organización de prueba.

Las migraciones no se revierten eliminando columnas o índices a mano. Si hay un
fallo, se detienen nuevas altas, se mantiene una réplica y se elige entre una
corrección hacia delante o restaurar la copia en una ventana controlada. Una
restauración sobre la base activa puede perder mensajes que llegaron después
de la copia.

## 2. Organización interna de prueba

1. El superadmin crea la organización e invita a un correo controlado.
2. El dueño acepta la invitación y comprueba que solo ve su organización.
3. Conectar una línea de prueba oficial de Meta y un cerebro separado para esa
   organización; no copiar la llave ni el número de `principal`.
4. Verificar entrada, respuesta, estados, medios, búsqueda y notificaciones
   SSE en ambas organizaciones; no debe haber cruces.
5. Observar 7 días. Si no se puede usar una línea de prueba oficial, no
   sustituirla por mocks en producción.

## 3. Primer cliente y crecimiento

1. Crear la organización del cliente e invitar a su líder como `owner`.
2. El cliente configura su Cloud API, el cerebro y su equipo; confirmar que sus
   secretos permanecen asociados a su organización.
3. Acordar una prueba controlada de entrada y salida con el owner. El
   superadmin observa solo agregados por organización; para métricas por línea
   pide al owner compartir los conteos, sin solicitar chats ni contactos.
4. Revisar a diario `GET /api/platform/operations?window=24h` y pedir al owner
   `GET /api/settings/operations?window=24h`. Al cerrar cada etapa, revisar
   también `window=7d`.
5. Si los criterios de salida se cumplen por 7 días, añadir un cliente. Repetir
   para pasar a 2, 3, 4 y 5; no dar saltos de lote.

## Umbrales de parada

Los avisos vienen de `specs/085-operacion-y-capacidad/`:

- Webhook agotado, despacho agotado o cualquier cruce de datos: detener altas
  inmediatamente e investigar.
- Webhook pendiente por más de 5 minutos o despacho pendiente por más de 3
  minutos: detener el aumento; por encima de 60 s y 30 s respectivamente ya
  hay aviso de atención.
- Fallos de salida Meta sobre 5 % después de 20 envíos: detener la siguiente
  alta y revisar con el owner afectado.
- Latencia SQL mayor de 1.5 s, CPU de cgroup mayor de 95 % o memoria mayor de
  95 %: no agregar clientes. Los avisos ya empiezan en 500 ms, 85 % y 85 %.
- Si CPU/memoria no son visibles, consultar la cuota real del proveedor. No
  inferirla de `nproc` o de la RAM total del host.
- Una réplica web como máximo hasta que el Laboratorio tenga ejecución durable
  con lease y recuperación segura.

## Hoja de observación

Por etapa registrar fecha, número de organizaciones, mensajes entrantes y
salientes, fallos, pendientes/agotados de webhook y despacho, CPU, memoria,
latencia SQL y alertas. Guardar solo agregados; nunca texto, contactos, llaves,
tokens, teléfonos de otros tenants ni payloads de webhook.
