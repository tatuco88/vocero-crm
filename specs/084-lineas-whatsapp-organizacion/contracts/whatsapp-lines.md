# Contrato: Líneas de WhatsApp por organización

## Conexiones

### `GET /api/settings/whatsapp`

Respuesta no-store y autenticada:

```json
{
  "connections": [{
    "id": "cred_…",
    "wabaId": "…",
    "messagingAccountId": null,
    "phoneNumberId": "…",
    "displayPhoneNumber": "+1…",
    "verifiedName": "Negocio",
    "status": "connected",
    "tokenLast4": "1234",
    "accountId": "…"
  }],
  "connection": null
}
```

`connection` conserva el DTO histórico solo cuando existe exactamente una
conexión; con varias vale `null`. Nunca se devuelve el token.

### `PUT /api/settings/whatsapp`

Mantiene la forma existente `{wabaId, phoneNumberId, token,
messagingAccountId?}`. Valida token/Phone Number ID con Meta, cifra el token y
crea o actualiza solo esa línea. 409 `phone_in_use`/`account_in_use` si ya
pertenece a otro negocio; el resto de conexiones no cambia. GET/PUT requieren
sesión; PUT solo owner/admin.

### `DELETE /api/settings/whatsapp/[connectionId]`

Desconecta solo la fila que pertenezca a la organización de sesión. El webhook
por número se quita best-effort; el override de Messaging Account se quita solo
al desconectar su última línea. Conserva conversaciones y mensajes. La ruta
histórica `DELETE /api/settings/whatsapp` se mantiene: desconecta si hay una
sola línea y devuelve 409 `connection_id_required` si hay varias.

### `POST /api/settings/webhook`

Body `{phoneNumberId, recuperar?}`. La línea se valida por organización. Si solo
existe una puede omitirse para compatibilidad; con varias es obligatoria.

## Conversaciones y salida

- `ConversationDto` agrega `phoneNumberId: string | null` y `phoneNumber: string
  | null`; son metadatos públicos de la línea, nunca credenciales.
- La bandeja muestra el número de origen. El cliente no puede cambiar la línea
  de una conversación existente desde el cuerpo de envío.
- `POST /api/contacts/{id}/start-conversation` recibe `phoneNumberId` junto con
  `templateId` y variables. El servidor comprueba línea, organización y cuenta
  de plantilla. Si hay una sola línea, un request legado sin ID la usa; con
  varias responde 422 `phone_number_required`.
- Texto, medios, reacciones, plantillas y typing resuelven la credencial desde
  `conversation.phone_number_id`. Si ya no existe esa conexión: 409
  `not_connected`; no cambia de línea.

## Plantillas

- `GET /api/templates?conversationId=…` devuelve las plantillas de la cuenta
  de la línea asociada a esa conversación. También admite `accountId` para
  filtrar por cuenta dentro de la organización; sin filtros devuelve todas
  (compatibilidad). Cada DTO incluye `accountId`.
- `POST /api/templates` acepta `accountId` para crear la plantilla en esa
  cuenta. Si se omite, el servidor solo procede cuando hay una conexión
  inequívoca.
- `POST /api/templates/sync` recibe `{accountId}`; si se omite solo se acepta
  cuando hay una cuenta inequívoca.
- El servidor persiste y actualiza estado por `organizationId + accountId` y
  rechaza enviar una plantilla desde un account distinto al del chat.

## Webhooks

La forma de Meta no cambia. `metadata.phone_number_id` determina credenciales,
organización y línea; no se acepta un tenant del payload. Eventos de cuenta con
resolución ambigua se descartan de forma cerrada.
