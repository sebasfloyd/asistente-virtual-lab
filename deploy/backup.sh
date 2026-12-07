#!/bin/sh
# Backup diario de los datos de la prueba (cuentas, OAuth, sesión de WhatsApp). Guarda 14 días.
set -eu
DESTINO=/opt/asistente-prueba/backups
mkdir -p "$DESTINO"
tar -czf "$DESTINO/datos-$(date +%F).tgz" -C /opt/asistente-prueba datos
chmod 600 "$DESTINO/datos-$(date +%F).tgz"
find "$DESTINO" -name 'datos-*.tgz' -mtime +14 -delete
