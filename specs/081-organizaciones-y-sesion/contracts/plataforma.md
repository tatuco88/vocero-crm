# Contrato interno — administración de organizaciones

Estas rutas las consume únicamente la interfaz de la misma instalación. No forman parte de `/api/v1` ni permiten elegir un tenant para las rutas de negocio.

## `GET /api/platform/organizations`

Requiere sesión y rol de `instance_admin`.

Respuesta:

```json
{
  "organizations": [
    {
      "id": "org_…",
      "name": "Negocio cliente",
      "status": "active",
      "ownerEmail": "lider@example.com",
      "invitation": null
    }
  ]
}
```

Solo devuelve metadatos administrativos mínimos; nunca contactos, chats, mensajes, fichas ni medios.

## `POST /api/platform/organizations`

Requiere sesión y rol de `instance_admin`.

Body validado con Zod:

```json
{ "name": "Negocio cliente", "ownerEmail": "lider@example.com" }
```

Respuesta `201`, con una sola copia del enlace secreto:

```json
{
  "organization": { "id": "org_…", "name": "Negocio cliente", "status": "active" },
  "invitation": { "email": "lider@example.com", "expiresAt": "2026-12-04T12:00:00.000Z" },
  "activationUrl": "https://crm.example.com/invitaciones#token=…"
}
```

Headers de respuesta: `Cache-Control: no-store`. No registrar ni devolver `activationUrl` en consultas posteriores.

Errores: `401 unauthorized`, `403 forbidden`, `409 invitation_exists` o `409 organization_conflict`, `422 invalid_body`.

## `POST /api/platform/organizations/{id}/invitations`

Requiere superadmin. Cancela la invitación pendiente anterior para ese negocio/correo y crea una nueva de 48 horas. Devuelve el enlace una sola vez con `Cache-Control: no-store`.

No se puede volver a emitir para una organización suspendida ni después de aceptar la invitación; la ruta responde `409`.

`DELETE /api/platform/organizations/{id}/invitations` cancela la invitación pendiente.

## `PATCH /api/platform/organizations/{id}`

Requiere superadmin. Body `{ "status": "active" | "suspended" }`. Es reversible e idempotente; no elimina datos. Suspender bloquea el contexto de usuarios y detiene despachos automáticos; la ingesta guarda eventos entrantes sin enviarlos al cerebro.

## `POST /api/invitations/lookup`

Ruta pública con rate limit. Body `{ "token": "…" }`; valida hash, vigencia, estado y organización activa. Respuesta `200`:

```json
{
  "invitationId": "inv_…",
  "email": "lider@example.com",
  "organizationName": "Negocio cliente",
  "expiresAt": "2026-12-04T12:00:00.000Z"
}
```

El `invitationId` interno solo se devuelve tras presentar el token válido y se usa para la aceptación nativa de Better Auth.

## Activación

El fragmento `#token=…` contiene un token aleatorio de activación; el navegador lo quita de la barra de direcciones al cargar la pantalla y solo lo envía por POST. La base guarda su hash SHA-256, nunca el token. El usuario puede:

- iniciar sesión si ya tiene cuenta con el mismo correo y aceptar la invitación; o
- crear una cuenta solo dentro del flujo de esa invitación y aceptar después de autenticarse.

El servidor rechaza el token expirado, cancelado, aceptado o asociado a otro correo. Los demás registros públicos siguen cerrados.

## Organización activa

`GET /api/organizations` lista únicamente membresías del usuario actual. `POST /api/organizations/active` valida la membresía antes de persistirla en `session.activeOrganizationId`. No se agrega `organizationId` a las rutas de dominio para cambiar el alcance de una petición.
