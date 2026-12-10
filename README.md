# AIS - Stack Docker/Compose

[![CI](https://github.com/yanimohellebi26/ais/actions/workflows/ci.yml/badge.svg)](https://github.com/yanimohellebi26/ais/actions/workflows/ci.yml)

Stack 
- frontend (Vite + React)
- backend (Spring Boot 3, Java 17)
- etl (Python)

Tous les services peuvent être lancés avec Docker Compose.

## Prérequis
- Docker et Docker Compose installés

## Lancement rapide

Créer le fichier d'environnement à partir de l'exemple (valeurs de développement) :

```bash
cp .env.example .env
```

Depuis la racine du projet (Pour forcer le build)

```bash
docker compose up --build -d
```

Pour lancer les dockers en environnement de dev :
```bash
docker compose up -d
```

Services exposés:
- Frontend: http://localhost:5173
- Backend: http://localhost:8080/
- Base de données PostGIS  http://localhost:5432 (user: postgres, mdp: postgres, db: ais)
- PgAdmin : http://localhost:5050 (user: admin@local.dev, mdp: admin).
- ETL éxution en local directement depuis un environnement poetry

## Structure des images
- frontend: construit l'app Vite et la sert avec Nginx (port 80)
- backend: construit le jar Spring Boot via Maven (port 8080)
- etl: image Python 3.12 exécutant le module `etl.cli`
- db: Postgres 16 + PostGIS avec volume persistant `db_data`

## Tests

Backend (JUnit 5 + MockMvc, base H2 en mémoire, Java 17) :

```bash
cd backend && sh mvnw test
```

ETL (pytest, Python 3.11 à 3.13) :

```bash
cd etl && poetry install && poetry run pytest
```

Le test de connexion PostgreSQL est un test d'intégration, ignoré par défaut. Pour le lancer contre la base du compose :

```bash
docker compose up -d db
cd etl && ETL_DB_TESTS=1 poetry run pytest tests/test_database_connection.py
```

## Commandes utiles
- Recompiler sans cache: `docker compose build --no-cache`
- Lancer en arrière-plan: `docker compose up -d`
- Arrêter: `docker compose down`
- Arrêter et supprimer les volumes: `docker compose down -v`

