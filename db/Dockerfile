# PostgreSQL 16 + PostGIS 3 + pg_partman, sur Debian bookworm.
# L'ancienne base postgis/postgis:16-3.5 repose sur Debian bullseye, dont les
# dépôts PGDG et debian-security ne servent plus les paquets (404 au build).
FROM postgres:16-bookworm

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        postgresql-16-postgis-3 \
        postgresql-16-postgis-3-scripts \
        postgresql-16-partman \
    && rm -rf /var/lib/apt/lists/*

# Crée l'extension PostGIS dans $POSTGRES_DB au premier démarrage (volume vide),
# comme le faisait l'image postgis/postgis ; pg_partman est créé par Flyway (V17).
COPY initdb/10_postgis.sql /docker-entrypoint-initdb.d/

# Service db-backup de docker-compose.yml
COPY --chmod=755 backup.sh /usr/local/bin/ais-backup
RUN install -d -o postgres -g postgres /backups
