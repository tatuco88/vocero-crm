# Organizaciones, invitaciones y sesión activa (081)

Automatizado en `scripts/e2e-organizaciones.mjs`. Conduce la app real contra
una base local, vacía y desechable `vocero_multi_*` que ya tenga las
migraciones aplicadas. El guion se detiene si encuentra usuarios u
organizaciones preexistentes; nunca se ejecuta contra una base remota ni contra
una base que no tenga ese prefijo.

1. El primer registro crea la organización `principal` y el superadmin.
2. Solo el superadmin puede crear empresas; el registro público y un correo
   distinto al invitado quedan rechazados.
3. La invitación válida permite crear una cuenta y aceptarse una sola vez; el
   token no vuelve a consultarse y no aparece en el listado administrativo.
4. El mismo usuario puede pertenecer a dos organizaciones, elegir cualquiera
   de sus membresías y no activar una organización ajena.
5. Un contacto creado en la primera empresa responde 404 al leerlo o editarlo
   por ID desde la segunda; tampoco aparece en su lista.
6. La sesión queda bloqueada si se suspende su organización y vuelve al
   reactivarla.
7. Cancelar y volver a emitir una invitación revoca el token anterior; una
   invitación vencida deja de consultarse.
8. Una etapa de pipeline de otra organización no se acepta al crear un contacto
   y la petición no deja una fila parcial.
9. Con fixtures SQL deliberadamente cruzados, la lista e hilo ocultan una
   conversación cuyo contacto pertenece a otro tenant; un mensaje de A no
   muestra metadatos ni permite descargar un adjunto de B.
10. La búsqueda de A no encuentra el texto de un mensaje de B, Resultados no
    cuenta una respuesta de B ligada a su conversación, y la corrida de
    Laboratorio de A no devuelve un caso asociado a B.

La fase 2 también añade pruebas unitarias para separar un webhook mixto por
organización, conservar su idempotencia y entregar los eventos SSE solo a los
suscriptores del tenant correspondiente.

Ejecución manual:

```bash
APP_BASE_URL=http://localhost:3210 \
DATABASE_URL=postgresql://tatuc@127.0.0.1:5432/vocero_multi_e2e \
node scripts/e2e-organizaciones.mjs
```
