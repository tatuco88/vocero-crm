# Research: Varias líneas de WhatsApp por organización

## Fuentes

- El código actual guarda un registro por organización en `meta_credentials`,
  pero ya busca webhooks entrantes por `phone_number_id`.
- `conversation` aún no guarda la línea; `send.ts`, descargas de medios,
  reacciones, typing, estado del canal y plantillas resuelven una credencial por
  organización.
- La Bandeja conserva una conversación por contacto. Con dos números, el mismo
  contacto necesita una conversación independiente por línea, con la identidad
  del contacto aún compartida dentro del tenant.
- `template` no almacena la cuenta Meta que la originó; las plantillas se crean
  y sincronizan contra la primera conexión encontrada.
- Fuentes oficiales Meta consultadas: [WhatsApp Business Platform overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)
  muestra el endpoint de mensajes con `WHATSAPP_BUSINESS_PHONE_NUMBER_ID`;
  [referencia de plantillas de WABA](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/)
  identifica la colección de plantillas en la cuenta WhatsApp Business; los
  ejemplos de webhook incluyen `metadata.phone_number_id`.
- La búsqueda del skill web moderno no pudo resolver npm en este entorno
  (`ENOTFOUND registry.npmjs.org`). La UI seguirá los componentes y tokens
  existentes del proyecto; no se añade una dependencia frontend.

## Decisiones

1. **Una fila de credenciales por número.** Quitar la unicidad por organización,
   conservar el índice global único por Phone Number ID y agregar índice por
   organización. Las escrituras bloquean IDs externos concurrentes y rechazan
   pertenencia a otra organización.
2. **Línea en la conversación.** Guardar `phone_number_id` y una copia de
   `display_phone_number`; la copia conserva el rótulo histórico al desconectar.
   No se crea FK desde la conversación a la fila de credenciales, porque al
   desconectar se debe conservar el historial y la identidad de la línea.
3. **Una conversación por contacto y línea.** Reemplazar el índice único actual
   por índices parciales que distinguen cada línea WhatsApp, las conversaciones
   WhatsApp aún sin línea y los demás canales. Mantener el contacto deduplicado.
4. **Sin línea predeterminada.** La conversación entrante hereda su línea. La
   conversación iniciada a mano la exige cuando hay varias; con una sola se
   conserva compatibilidad para clientes y guiones antiguos.
5. **Selección cerrada de credenciales.** Todas las operaciones con contexto de
   conversación resuelven por su `phone_number_id` y verifican tenant. Un helper
   de compatibilidad solo puede devolver la única conexión disponible; con
   varias devuelve `null` en vez de escoger una arbitrariamente.
6. **Plantillas por cuenta Meta.** Agregar `account_id` y backfill con la
   Messaging Account/WABA existente. Sync y creación seleccionan una conexión;
   la lista se filtra por cuenta y `sendTemplate` valida que coincide con la
   línea de la conversación.
7. **Cuenta usada por varias líneas.** Un desconectado elimina solo el override
   por número. El override de Messaging Account se elimina únicamente cuando no
   quedan líneas de esa cuenta, ni siquiera en otra organización. Resolver
   webhooks de cuenta devuelve `null` si detecta datos heredados ambiguos.
8. **Actualización histórica.** La migración asigna a todos los chats WhatsApp
   existentes la única línea guardada por organización, preservando envío y
   lectura tras desplegar.

## Alternativas descartadas

- **Duplicar la instancia por número:** mantiene el consumo de recursos que esta
  fase busca evitar y rompe la bandeja compartida del cliente.
- **Elegir siempre `LIMIT 1` por organización:** puede mandar respuestas,
  archivos o reacciones desde un número distinto al que recibió al cliente.
- **Crear una conversación por contacto sin distinguir línea:** un contacto que
  escribe a dos números perdería cuál recibió cada mensaje y no podría recibir
  una respuesta coherente desde ambos.
- **Borrar conversaciones al desconectar:** la información comercial pertenece
  a la organización, no a la conexión de Meta.
