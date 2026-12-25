#!/bin/sh
# Sauvegarde la base et les pièces justificatives dans /backups, puis recommence toutes les BACKUP_INTERVAL secondes.
#   ais-backup        boucle (service db-backup de docker-compose.yml)
#   ais-backup once   une seule sauvegarde
# Restauration : voir README.md, « Sauvegarde et restauration ».
set -eu

: "${BACKUP_INTERVAL:=86400}" "${BACKUP_KEEP_DAYS:=14}"

backup() {
    stamp=$(date -u +%Y%m%dT%H%M%SZ)
    # Écriture sous un nom provisoire : un fichier .dump ou .tar.gz est toujours complet.
    pg_dump --format=custom --file="/backups/db-$stamp.partial"
    mv "/backups/db-$stamp.partial" "/backups/db-$stamp.dump"
    tar -czf "/backups/uploads-$stamp.partial" -C /uploads .
    mv "/backups/uploads-$stamp.partial" "/backups/uploads-$stamp.tar.gz"
    find /backups -type f \( -name 'db-*' -o -name 'uploads-*' \) -mtime "+$BACKUP_KEEP_DAYS" -delete
    echo "Sauvegarde $stamp terminée"
}

if [ "${1:-}" = once ]; then
    backup
    exit
fi
while true; do
    # Un échec se voit dans les journaux et l'état du service ; la boucle réessaie au prochain passage.
    if (backup); then touch /tmp/last-backup; else echo "Échec de la sauvegarde" >&2; fi
    sleep "$BACKUP_INTERVAL" & wait $!
done
