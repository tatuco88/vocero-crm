#!/bin/sh
# Arranque de Vocero en Blockshift cuando el despliegue se construye desde Git.
# El worker recibe un ejecutable y argumentos, no una cadena de shell.
set -eu

# El migrador se ejecuta desde scripts/ en este despliegue, por lo que fijamos
# explícitamente la carpeta de migraciones en la raíz del checkout.
export MIGRATIONS_DIR="$(pwd)/drizzle"

# Next standalone no copia estos recursos al directorio de salida por defecto.
# Copiar su contenido permite repetir el arranque sin crear carpetas anidadas.
mkdir -p .next/standalone/.next/static .next/standalone/public
cp -R .next/static/. .next/standalone/.next/static/
cp -R public/. .next/standalone/public/

node --env-file=../../vocero.env scripts/migrate.mjs

export HOSTNAME=0.0.0.0
export PORT=3000
exec node --env-file=../../vocero.env .next/standalone/server.js
