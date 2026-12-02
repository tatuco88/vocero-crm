# Modelo de datos — Organizaciones múltiples y sesión activa

## Entidades actuales reutilizadas

### `organization`

Representa el negocio cliente. Conserva `id`, `name`, `slug`, `logo`, `createdAt` y `metadata`. Las migraciones agregan `status` con valores `active` y `suspended`, por defecto `active` para no interrumpir instalaciones actuales.

### `member`

Relación de Better Auth entre usuario y organización; `role` es local al tenant (`owner`, `admin`, `member`). Una persona puede tener múltiples filas y roles en diferentes organizaciones. Esta tabla no se usa para superadmin global.

### `invitation`

Registro de Better Auth reutilizado para invitar al propietario inicial y a los usuarios de equipo. La invitación de dueño lleva `role=owner`, correo normalizado, organización destino, superadmin como `inviterId`, `status=pending` y `expiresAt` 48 horas después. `activation_token_hash` guarda SHA-256 del token aleatorio; el token no se guarda en claro y se muestra una sola vez.

### `session.activeOrganizationId`

Campo existente. Se convierte en la organización que el usuario está atendiendo; cada petición vuelve a comprobar su fila `member` correspondiente. El campo no es prueba de autorización por sí solo.

## Nueva entidad

### `instance_admin`

Rol de la instalación sin `organization_id`, distinto de `member`.

| Campo | Regla | Propósito |
|---|---|---|
| `user_id` | PK, FK a `user.id`, cascade al eliminar usuario | Identifica al superadmin autorizado |
| `created_at` | NOT NULL, UTC | Momento de concesión del rol |

La tabla permite administrar el rol con una comprobación explícita de servidor. Ningún endpoint de negocio la serializa al cliente como rol de organización.

## Migración

1. Crear `instance_admin`.
2. Agregar `organization.status text NOT NULL DEFAULT 'active'` con check `active/suspended`.
3. Añadir `invitation.activation_token_hash` nullable con índice único para tokens de activación propios de la consola.
4. Identificar al propietario de la organización `slug='principal'` y añadir su `user_id` como superadmin.
5. Si `principal` no tiene exactamente un `owner` identificable, conservar el resto del esquema/datos, no escoger una cuenta por heurística y dejar el alta administrativa cerrada hasta resolver el bootstrap de forma explícita.
6. No tocar IDs de organizaciones, usuarios, membresías ni conversaciones.

## Invariantes

- Una invitación aceptada tiene un solo usuario y produce como máximo una membresía en la organización destino.
- El superadmin no obtiene una fila `member` automática al crear una organización.
- Una organización suspendida no se elimina ni pierde su contenido.
- Todo dominio consultado usa el `organization_id` validado por `requireSession`; el `activeOrganizationId` del navegador nunca sustituye esa comprobación.
- El estado de la organización no se devuelve junto a sus conversaciones a usuarios de otros tenants.
