# Modelo de datos: Varias líneas de WhatsApp por organización

## `meta_credentials` — una conexión por número

- Conserva `organization_id`, WABA/Messaging Account, Phone Number ID, rótulo,
  estado y campos AES-256-GCM del token.
- Se elimina `UNIQUE (organization_id)` y se conserva `UNIQUE (phone_number_id)`.
- Se agrega índice `(organization_id, phone_number_id)`.
- La escritura valida con bloqueo transaccional que Phone Number ID, WABA y
  Messaging Account no estén asignados a otra organización. Si el mismo WABA
  tiene más líneas en el mismo tenant, permite agregarlas.

## `conversation` — línea persistida

- `phone_number_id TEXT NULL`: Phone Number ID que recibió o iniciará la
  conversación.
- `phone_number TEXT NULL`: copia de `display_phone_number` para conservar el
  rótulo aunque se desconecte la fila de credenciales.
- Sin FK a `meta_credentials`: el historial no se borra al desconectar.
- Backfill: `UPDATE conversation ... JOIN meta_credentials` por organización
  para canales `whatsapp`, antes de habilitar varias filas por org.
- Índices únicos parciales para conversaciones reales:
  - WhatsApp con línea: `(organization_id, contact_id, phone_number_id)`.
  - WhatsApp sin línea: `(organization_id, contact_id)`.
  - Otros canales: `(organization_id, contact_id)`.
  En todos, `is_test = false` y el predicado por canal evita que las de prueba
  compitan.

## `template` — cuenta de Meta

- `account_id TEXT NOT NULL`: `messagingAccountId || wabaId` donde vive la
  plantilla. El literal de compatibilidad `legacy` queda solo para una fila
  histórica sin credencial con la que asociarla.
- Migración: backfill desde `meta_credentials` por organización; para plantillas
  sin conexión, usar `legacy` y no ofrecerlas para enviar desde una cuenta real.
- La unicidad cambia a `(organization_id, account_id, name, language)`.

## Invariantes

- Todo lookup de credenciales para enviar requiere `organization_id` y
  `phone_number_id` o `connection_id`; nunca se acepta `organization_id` del
  navegador para ampliar el alcance.
- El ID de línea en conversación sobrevive a desconexión, pero sin una conexión
  de ese mismo tenant enviar queda bloqueado (`not_connected`).
- Las plantillas, los tokens y estados de reconexión pertenecen a la línea/cuenta
  correspondiente; una caída de un token no pausa las demás líneas.
- No se cambia `contact.wa_identity`: la identidad es el cliente, y el hilo es
  la relación cliente × línea.
