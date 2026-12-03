# Contrato — Configuración del cerebro

Rutas de sesión de la organización activa. Solo owner/admin de esa membresía.
Las respuestas de mutación llevan `Cache-Control: no-store`; no se guardan
secretos en logs.

## `GET /api/settings/brain`

200:

```json
{
  "connection": {
    "dispatchUrl": "http://nea:8000/vocero/dispatch",
    "healthUrl": null,
    "keyConfigured": true,
    "keyPrefix": "vbk_abcd1234",
    "keyLast4": "wxyz",
    "source": "organization",
      "updatedAt": "2026-12-02T00:00:00.000Z",
      "lastUsedAt": null,
      "revokedAt": null
  }
}
```

Sin configuración: `connection` es null. En modo heredado `source` vale
`legacy`; nunca se devuelve la llave completa. Una fila revocada devuelve
`keyConfigured: false`, sus URLs si se conservaron y `source: "organization"`.

## `PUT /api/settings/brain`

Body Zod:

```json
{
  "dispatchUrl": "http://nea:8000/vocero/dispatch",
  "healthUrl": null
}
```

Valida URLs de hasta 2.048 caracteres: solo HTTP(S), host presente, sin
usuario/contraseña, ni fragmento. `healthUrl` puede omitirse o ser null. 200
devuelve `connection`; `apiKey` aparece solo si esta operación tuvo que crear
una llave porque no había ninguna, nunca al actualizar URLs con llave vigente.
422 en valores no válidos; 403 para miembro; 401 sin sesión.

## `POST /api/settings/brain/rotate`

Sin body. Genera, cifra y activa una llave nueva en una sola escritura.
200 devuelve el valor nuevo una vez:

```json
{
  "apiKey": "vbk_…",
  "connection": { "keyConfigured": true, "keyPrefix": "vbk_…", "keyLast4": "…" }
}
```

El propietario actualiza enseguida `CRM_BOT_API_KEY` en el cerebro externo.
Desde la confirmación, la llave anterior da 401 y la firma outbound ya usa la
nueva.

## `DELETE /api/settings/brain`

Invalida la llave en el acto y conserva las URLs, sin el prefijo ni el hash; no
elimina despachos ni conversaciones. Crea/retiene la fila tombstone para
bloquear compatibilidad heredada. Responde `200 { "ok": true, "connection": … }`.

## `/api/bot/*`

Se conserva el header `X-API-Key` y `Authorization: Bearer`, todos los cuerpos,
respuestas y códigos funcionales existentes. La llave selecciona organización;
no se acepta `organization_id` como selector. Llave inválida/revocada/suspendida:
401 `{ "error": { "code": "unauthorized", "message": "No autorizado" } }`.
Límite autenticado: 1.200/min por organización; fallos: 30/min por IP.

El despacho conserva `X-Vocero-Signature`, `X-Vocero-Dispatch-Id` y
`X-Vocero-Organization`; la firma usa el secreto guardado para la organización
del outbox.
