# Modelo de datos — Cerebro por organización

## `brain_connection`

Una fila de configuración por organización.

| Columna | Tipo | Regla |
|---|---|---|
| `id` | text | PK con prefijo `brainc` |
| `organization_id` | text | NOT NULL, FK a organization con cascade, UNIQUE e indexado |
| `dispatch_url` | text | nullable; destino http(s), sin credenciales embebidas |
| `health_url` | text | nullable; http(s), sin credenciales; null deriva `/health` |
| `key_cipher`, `key_iv`, `key_tag` | text | nullable; AES-256-GCM; las tres columnas vacías o las tres presentes |
| `key_hash` | text | nullable; SHA-256 de la llave, UNIQUE cuando no es null |
| `key_prefix`, `key_last4` | text | nullable; solo presentación; nunca permiten reconstruir la llave |
| `created_at`, `updated_at` | timestamp | NOT NULL; UTC |
| `last_used_at` | timestamp | nullable; actualización en auth correcta |
| `revoked_at` | timestamp | nullable; tombstone de revocación, conserva URLs y suprime env fallback |

La conexión está activa para el dispatch si tiene `dispatch_url` válido y una
llave desencriptable de al menos 16 caracteres. La llave entrante se busca por
`key_hash`, se valida contra una organización `active` y se tasa por su
`organization_id`. La llave de un tenant no se presenta en JSON de GET ni en
logs.

Una fila sin hash/cipher es válida y significa “configuración gestionada, llave
revocada/no creada”. No se debe borrar para revocar: su existencia bloquea el
fallback heredado de `principal`.

## Compatibilidad heredada

No se rellena la tabla mediante SQL. En ausencia de fila, el adaptador puede
leer `BOT_API_KEY`, `BRAIN_DISPATCH_URL` y `BRAIN_HEALTH_URL` solo si la
organización persistida tiene slug `principal`. Al guardar la configuración por
primera vez, si la llave heredada válida existe, se cifra y se importa sin
mostrarla; al rotar se reemplaza por una llave generada. Una fila revocada o
configurada siempre tiene precedencia sobre entorno.

## Invariantes

- Una organización: como máximo una fila y una llave activa.
- Todas las lecturas/escrituras de esta tabla usan `organization_id` al operar
  desde una sesión; lookup de auth es por hash único y luego comprueba estado.
- No se borra ni comparte una fila entre tenants.
- La migración solo crea tabla, constraints e índices; no cambia datos de otras
  tablas ni los contratos de mensajes.
