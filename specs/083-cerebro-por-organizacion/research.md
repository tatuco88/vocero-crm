# Research — Cerebro por organización

**Fecha:** 2026-12-02  
**Fuente:** inspección de la implementación vigente tras cerrar las fases 1 y 2.

## Hallazgos

1. `src/server/bot/auth.ts` compara una sola `BOT_API_KEY` desde entorno y usa `resolveInstanceOrg()` para apuntar a `principal`. Cerca de una docena de rutas `/api/bot/*` repite ese patrón.
2. `src/server/brains/config.ts` valida sincronizadamente `BRAIN_DISPATCH_URL` + `BOT_API_KEY`; `BRAIN_HEALTH_URL` es opcional y cae a `/health` del destino. `src/server/brains/deliver.ts` firma el cuerpo con la misma llave global.
3. `src/server/dispatch/worker.ts` pausa todos los tenants que no sean `principal`; `src/server/dispatch/estado.ts`, `src/server/http/agent-brain-status.ts`, onboarding y Laboratorio también leen configuración global.
4. `markBotSeen()` conserva una sola marca de última llamada por proceso. El límite autenticado usa una sola cubeta `bot-api`.
5. `resolveInstanceOrg()` también lo usan API v1 y OAuth ligados a la instalación. Esas rutas no son parte del cerebro por tenant y deben seguir limitadas a `principal` en esta fase.
6. `src/lib/crypto` ya proporciona AES-256-GCM y `ai_credentials` da un patrón de cifrado por organización. `api_key` da un patrón de hash único y valor mostrado una vez.
7. El panel `Agente` ya muestra estado, pero sus tarjetas solo leen configuración. La nueva pantalla vive en Ajustes → Agente y usa componentes/tokens existentes.
8. La instalación actual recibe secretos desde variables de entorno. No es seguro copiarlos con una migración SQL porque el ciphertext requiere la `ENCRYPTION_KEY` de runtime.

## Decisiones

- Crear `brain_connection`, una fila por organización y un único hash activo. Guardar la llave en forma cifrada para firmar outbound y también en hash para autenticar inbound.
- Crear/reemplazar la llave con random bytes de 240 bits. Solo POST de conexión/rotación devuelve el valor completo; GET devuelve prefijo, últimos 4 y fechas.
- Guardar destinos HTTP(S) sin usuario/contraseña. La URL de health es opcional y se deriva del destino cuando falta.
- Auth resuelve organization_id desde hash; verifica organización activa; tasa de 1.200/min por tenant y fallos 30/min por IP.
- Mantener variables antiguas solo como fuente transitoria para `principal` sin fila. Si la primera configuración administrada se guarda, cifrar la llave heredada en ese momento; una fila revocada también es tombstone y evita reactivar la llave antigua.
- Usar el ID persistido de la organización del outbox para escoger destino/llave. No leer tenant desde el evento ni desde un parámetro de la petición.
- No alterar el contrato JSON de `/api/bot/*`, el evento de despacho ni las cabeceras públicas existentes.

## Alternativas descartadas

- Una sola llave/env global más `organization_id` en el body: permitiría confusión de tenant y contradice la constitución.
- Guardar el secreto solo como hash: el CRM también tiene que producir la firma HMAC de salida.
- Guardar la llave en claro o depender de un proveedor externo de secretos: rompe cifrado en reposo y soberanía.
- Copiar env a datos durante la migración SQL: SQL no puede usar el cifrador runtime; además exige adivinar configuración y estado durante upgrade.
- Mantener dos llaves activas durante rotación: facilita cambiar el cerebro externo sin sincronía, pero amplía el periodo de validez y complica auditoría; la fase usa rotación inmediata con confirmación UI.
