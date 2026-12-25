# Sea Sight — plateforme d'analyse du trafic maritime (AIS)

[![CI](https://github.com/yanimohellebi26/ais/actions/workflows/ci.yml/badge.svg)](https://github.com/yanimohellebi26/ais/actions/workflows/ci.yml)

> **In English.** A platform for ship traffic data, built by a team of nine: a Python ETL for NOAA's AIS messages, a PostgreSQL/PostGIS database, a Spring Boot API and a React map. My part covers the front-end setup, the accounts and a model that predicts a ship's route. One hour ahead, it is 4.2 km off on average, against 5.3 km when speed and course are held constant. That comes from one seed and one test day in January, in US waters. [Replay a day of traffic](https://sea-sight-delta.vercel.app).

**Démo en ligne : <https://sea-sight-delta.vercel.app>** — sans compte ni installation (bouton « Explore as a visitor »). La carte y rejoue la journée du 4 janvier 2023 à partir des messages de 1 998 navires réels (NOAA). Tout est calculé dans le navigateur, en lecture seule. La console ETL, l'administration, les ports et les aires protégées demandent la stack complète. Le même mode visiteur existe dans la stack complète, à côté de la connexion, sans rien lire ni écrire dans la base. Détails : [`docs/demo/`](docs/demo/README.md).

![Carte marine des côtes américaines : 1 589 navires à 14 h 15 UTC](docs/images/dashboard_map.png)

Plateforme web qui ingère les données AIS publiques de la NOAA, les stocke dans PostgreSQL/PostGIS et les restitue sous forme de carte du trafic, de tableaux de bord analytiques et d'outils de pilotage des chargements. Un volet d'apprentissage profond prédit la suite de la trajectoire d'un navire.

Projet d'équipe de Master (Université de Bourgogne), 2025-2026.

## Le problème

Chaque navire équipé d'un transpondeur AIS diffuse sa position, sa vitesse et son cap toutes les quelques secondes. La NOAA publie ces messages pour les eaux américaines, en fichiers CSV quotidiens de plusieurs millions de lignes. Les exploiter suppose de :

- télécharger, nettoyer et dédoublonner des volumes importants (positions incohérentes, champs manquants, navires à l'arrêt) ;
- les stocker de façon interrogeable dans l'espace et dans le temps ;
- les rendre lisibles pour des profils différents (armateur, capitaine, expert maritime, analyste financier, administrateur) ;
- prédire où un navire se trouvera dans les prochaines minutes.

## Fonctionnalités

- **Relecture d'une journée** (mode visiteur) : curseur d'heure, lecture accélérée, navires orientés selon leur cap et sillage de la dernière heure. Un navire qui n'émet plus depuis 12 minutes quitte la carte.
- **Estimation à 10, 20 et 30 minutes** d'un navire choisi, à vitesse et cap constants, tracée à côté de sa route réelle avec l'erreur en mètres. Ce calcul n'utilise pas le modèle ci-dessous : c'est la référence qu'il devra battre (erreur médiane de 238 m à 10 minutes sur l'échantillon).
- **Carte du trafic** (MapLibre) : dernières positions des navires, ports, routes portuaires, aires marines protégées (WDPA), densité de trafic.
- **Analyses** : présence par pays, statistiques par type de navire, saisonnalité, routes entre ports, densité.
- **Navires** : liste filtrable, fiche détaillée, « mes navires » pour un armateur, demandes de propriété avec pièces justificatives validées par un administrateur.
- **Pilotage de l'ETL depuis l'interface** : lancement de pipelines, téléversement de fichiers, historique des tâches, journaux en direct (WebSocket), gestion des clés d'API.
- **Comptes et rôles** : inscription, authentification JWT, cinq rôles (`ADMIN`, `OWNER`, `CAPTAIN`, `MARITIME_EXPERT`, `FINANCIAL_ANALYST`).
- **Supervision** : métriques Spring Boot, PostgreSQL et conteneurs collectées par Prometheus, affichées dans Grafana.
- **Prédiction de trajectoire** (travail de recherche dans `notebooks/`) : modèle entraîné sur GPU, comparé à la vitesse constante ; la démo montre ses prédictions calculées d'avance sur 50 navires (voir plus bas).

### Captures

![Estimation à 10, 20 et 30 minutes d'un cargo qui entre dans la baie de Brunswick (Géorgie), et sa route réelle](docs/images/vessel_estimate.png)

| Analyses | Liste des navires |
|---|---|
| ![Volet des analyses](docs/images/dashboard_analytics.png) | ![Volet de la liste des navires](docs/images/dashboard_ships.png) |

Captures de la démo faites le 23 décembre 2026, en mode visiteur (données du 4 janvier 2023). Fond de carte : Natural Earth, ETOPO1 (NOAA) et OpenFreeMap, © OpenStreetMap ; voir [`docs/chart/`](docs/chart/README.md).

## Architecture

```mermaid
flowchart LR
    NOAA[(AIS NOAA<br/>CSV quotidiens)] --> W
    subgraph ETL [ETL Python]
        API[API FastAPI<br/>:8000] -- tâches --> R[(Redis)]
        R --> W[Worker Celery<br/>pipelines YAML]
    end
    W --> DB[(PostgreSQL 16<br/>PostGIS · pg_partman)]
    FW[Flyway<br/>migrations SQL] --> DB
    DB --> BE[Backend Spring Boot 3<br/>JWT · Actuator :8080]
    BE --> FE[Frontend React 19<br/>Vite · Tailwind · MapLibre]
    API -- REST + WebSocket --> FE
    DB --> NB[Notebooks / train_eco.py<br/>LSTM-Transformer PyTorch]
    BE & DB --> P[Prometheus] --> G[Grafana]
```

| Composant | Rôle | Technologies |
|---|---|---|
| `frontend/` | Application web | React 19, TypeScript, Vite, Tailwind CSS 4 + daisyUI, MapLibre GL, Chart.js, TanStack Table |
| `backend/` | API métier, authentification | Java 17, Spring Boot 3.5 (Web, Data JPA, Security, Validation, Actuator), JJWT, Micrometer |
| `etl/` | Ingestion et transformation | Python 3.12, pandas, GeoPandas, SQLAlchemy, FastAPI, Celery + Redis, Click |
| `db/` | Schéma et migrations | PostgreSQL 16 + PostGIS, Flyway, pg_partman (partitionnement des positions), vue matérialisée des dernières positions |
| `notebooks/` | Exploration et modèle | Jupyter, PyTorch, scikit-learn |
| `prometheus.yml`, compose | Supervision | Prometheus, Grafana, cAdvisor, postgres-exporter |

Les pipelines ETL sont décrits dans [`etl/pipelines.yaml`](etl/pipelines.yaml) comme une suite d'étapes (extraction, normalisation, filtrage des petits déplacements, détection des positions incohérentes, sous-échantillonnage, chargement par lots, rafraîchissement de la vue `latest_positions`).

## Modèle de prédiction de trajectoire

À partir des 20 dernières minutes d'une trajectoire (rééchantillonnée à une minute), le modèle prédit les 10 minutes suivantes.

| Élément | Valeur |
|---|---|
| Script | [`notebooks/train_eco.py`](notebooks/train_eco.py) |
| Données chargées | NOAA, 1er au 6 janvier 2024 : 22,25 M positions, 21 014 navires |
| Données gardées après filtrage | 13,15 M positions, 18 524 navires, 53 986 trajectoires |
| Découpage | par trajectoire, 70 / 15 / 15 % (≈ 7,0 M / 1,5 M / 1,5 M séquences) |
| Entrées | 6 variables par pas : déplacements `dx`, `dy` en mètres depuis le premier point, vitesse normalisée, `sin`/`cos` du cap, `dt` |
| Architecture | projection linéaire, LSTM bidirectionnel (2 couches), encodeur Transformer (4 couches, 8 têtes) avec connexion résiduelle, 512 dimensions cachées, 15,9 M paramètres |
| Perte | perte composite position / vitesse / direction (poids 2 / 1 / 1) |
| Matériel | 1 GPU NVIDIA L40S, 24 époques, 142 min |

### Résultats du premier entraînement

![Courbes d'entraînement du premier modèle](docs/images/training_curves.png)

Évaluation du meilleur point de contrôle (époque 4, choisi sur la perte de validation) sur le jeu de test, d'après [`train.log`](notebooks/eco_output_final/train.log) :

| Métrique | Valeur |
|---|---|
| ADE, erreur moyenne de déplacement | 4 420 m |
| FDE, erreur à 10 minutes | 4 774 m |
| Erreur moyenne de vitesse | 5,1 nœuds |

Ces chiffres sont ceux d'une première version, pas d'un modèle abouti. La perte de validation ne baisse plus après l'époque 4 alors que la perte d'entraînement continue de descendre. Le point de contrôle est choisi sur cette perte, alors que l'ADE de validation continue de baisser (2,8 km à l'époque 21).

Trois défauts du script limitent aussi la portée de ces chiffres (l'effet des deux premiers sur l'ADE n'est pas mesuré) :

- **projection inadaptée** : [`train_eco.py`, ligne 79](notebooks/train_eco.py#L79), calcule les distances en UTM zone 31 (Europe de l'Ouest) alors que les données sont américaines : sur un échantillon de la NOAA, les distances y sont 1,9 fois trop grandes en médiane. La vitesse recalculée, donc l'erreur de vitesse ci-dessus, et les corrections de position en sont faussées ;
- **découpage par trajectoire** : un même navire peut se trouver dans l'entraînement et dans le test ;
- **aucune référence** : l'ADE n'était comparé à rien. [`evaluate_baselines.py`](notebooks/evaluate_baselines.py) l'a fait ensuite, sur les mêmes 1 523 647 fenêtres de test (il y retrouve l'ADE et le FDE de `train.log`) :

| Sur le jeu de test v1, à 10 minutes | ADE | FDE |
|---|---|---|
| Modèle v1 | 4 420 m | 4 774 m |
| Navire immobile | 1 167 m | 2 093 m |
| Vitesse constante | 434 m | 823 m |

**Le modèle v1 fait moins bien qu'un navire supposé immobile.** Il n'est donc pas utilisable.

### Version 2

[`train_eco_v2.py`](notebooks/train_eco_v2.py) corrige ces défauts : distances locales, positions relatives au dernier point reçu, écart à la vitesse constante comme cible, découpage par navire, et le dernier jour (6 janvier 2024) réservé au test sur des navires absents de l'entraînement. Le modèle a 3 265 144 paramètres ; le point de contrôle est choisi sur l'ADE de validation (époque 39). Sur 37 084 fenêtres de 626 navires, ADE / FDE :

| Méthode | 10 min | 30 min | 60 min |
|---|---|---|---|
| **Modèle v2** | 180 / 359 m | 775 / 1 734 m | 1 901 / 4 245 m |
| Dernière vitesse et dernier cap reçus | 203 / 407 m | 896 / 2 042 m | 2 286 / 5 258 m |
| Vitesse constante (5 dernières minutes) | 269 / 498 m | 994 / 2 162 m | 2 395 / 5 373 m |
| Navire immobile | 1 460 / 2 407 m | 3 749 / 6 863 m | 6 949 / 12 954 m |

Le modèle bat les trois références aux trois horizons. L'écart avec la plus forte, la dernière vitesse reçue, reste modeste : 12 % de FDE en moins à 10 minutes, 19 % à 60 minutes. Par type de navire, FDE à 60 minutes :

| Type | Fenêtres | Modèle v2 | Dernière vitesse et dernier cap |
|---|---|---|---|
| Cargo | 8 885 | 4 209 m | 4 584 m |
| Tanker | 2 463 | 3 614 m | 3 845 m |
| Passenger | 2 477 | 7 778 m | 11 948 m |
| Fishing | 2 276 | 3 770 m | 4 300 m |
| Tug/Tow | 16 272 | 3 602 m | 4 583 m |
| Pleasure/Sailing | 1 677 | 4 023 m | 4 735 m |
| Other | 3 034 | 5 907 m | 7 542 m |

Limites : une seule graine, un seul jour de test, six jours de janvier dans les eaux américaines. Rapport complet : [`notebooks/results/v2_report.json`](notebooks/results/v2_report.json).

**Dans la démo**, la fiche d'un navire superpose la route prédite par le modèle, celle à vitesse constante et la route réelle, avec les erreurs en mètres. Ces prédictions sont **calculées d'avance** pour 50 navires absents de l'entraînement, une fenêtre chacun, tirée au hasard et non choisie sur le résultat ([`export_predictions.py`](notebooks/export_predictions.py), puis `python docs/demo/build_predictions.py`).

Le diagnostic de la v1 est dans [`notebooks/ANALYSE_ET_PLAN_V2.md`](notebooks/ANALYSE_ET_PLAN_V2.md).

Les poids des deux versions ne sont pas versionnés (releases [`model-v1`](https://github.com/yanimohellebi26/ais/releases/tag/model-v1) et [`model-v2`](https://github.com/yanimohellebi26/ais/releases/tag/model-v2)) ; voir [`notebooks/README.md`](notebooks/README.md). La figure se régénère avec `python docs/scripts/plot_training_curves.py`.

## Lancer le projet

Prérequis : Docker et Docker Compose.

```bash
cp .env.example .env          # valeurs de développement
docker compose up --build -d  # premier lancement
```

`docker-compose.override.yml` est chargé automatiquement : il lance le frontend avec le serveur de développement Vite et le backend en mode `dev`, qui crée un compte par rôle au mot de passe public (liste dans [`backend/readme.MD`](backend/readme.MD)). Dans ce mode, rien n'est joignable du réseau.

| Service | Adresse |
|---|---|
| Frontend | http://localhost:5173 (http://localhost en production) |
| Backend | http://localhost:8080 |
| API ETL | http://localhost:8000 |
| PostgreSQL / PostGIS | `localhost:5432`, base `ais` (identifiants dans `.env`) |
| pgAdmin | http://localhost:5050 |
| Prometheus | http://localhost:9090 |
| Grafana | http://localhost:3000 |

La base démarre vide : les données AIS se chargent depuis la page ETL de l'interface, ou depuis l'API ETL.

### En production

Dans `.env`, remplacer toutes les valeurs d'exemple, en particulier `POSTGRES_PASSWORD` (et sa forme encodée), `REDIS_PASSWORD`, `JWT_SECRET`, `SUPER_API_KEY`, `PG_ADMIN_PASSWORD` et `GRAFANA_PASSWORD`, ainsi que les adresses `VITE_*` si le navigateur n'est pas sur la même machine. Puis :

```bash
docker compose -f docker-compose.yml up --build -d
```

Le backend et l'API ETL refusent de démarrer si `JWT_SECRET` ou `SUPER_API_KEY` gardent leur valeur d'exemple. Si la base a déjà servi en développement, les comptes de démonstration encore au mot de passe public sont verrouillés au démarrage. PostgreSQL, Redis, pgAdmin, Prometheus et Grafana n'écoutent que sur `127.0.0.1` ; les ouvrir à distance se fait par un tunnel SSH. Le frontend et les deux API sont servis en HTTP : un proxy TLS reste à placer devant.

Aucun administrateur n'existe au départ. Créer un compte depuis l'interface, puis lui donner le rôle :

```bash
docker compose -f docker-compose.yml exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
UPDATE users SET role_id = (SELECT id FROM role WHERE name = 'ADMIN') WHERE email = 'vous@exemple.fr';
SQL
```

Les fichiers de l'ETL sont dans le volume `ais-etl-data` et non plus dans `etl/data/`. Pour y copier des fichiers : `docker compose cp fichier.csv etl-api:/app/data/downloads/`.

### Sauvegarde et restauration

Le service `db-backup` sauvegarde chaque jour la base et les pièces justificatives dans le volume `ais-backups`, et garde 14 jours (`BACKUP_INTERVAL` et `BACKUP_KEEP_DAYS` dans `.env`). Ce volume est sur la même machine : le copier ailleurs régulièrement.

```bash
C="docker compose -f docker-compose.yml"
$C exec db-backup ais-backup once      # sauvegarder maintenant
$C exec db-backup ls -l /backups       # lister
$C cp db-backup:/backups ./sauvegardes # copier hors du volume
```

Pour restaurer, choisir la date `D` dans la liste. La base actuelle est effacée :

```bash
D=20261225T020000Z
$C stop backend etl-api etl-worker postgres-exporter pgadmin
$C exec db-backup sh -c 'dropdb --force "$PGDATABASE" && createdb "$PGDATABASE"'
$C exec db-backup sh -c "pg_restore --exit-on-error -d \"\$PGDATABASE\" /backups/db-$D.dump"
$C run --rm --no-deps -v ais-backups:/backups:ro --entrypoint sh backend -c "tar -xzf /backups/uploads-$D.tar.gz -C /app/uploads"
$C up -d
```

Commandes utiles : `docker compose build --no-cache`, `docker compose down`, `docker compose down -v` (supprime aussi les volumes, sauvegardes comprises).

## Tests

La CI GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) lance les quatre suites à chaque push et pull request. Elle construit aussi toutes les images, démarre la stack de production et la contrôle avec [`.github/smoke.py`](.github/smoke.py) : secrets d'exemple refusés, ports fermés, conteneurs sans privilège, pièces conservées, sauvegarde restaurée.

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

Frontend (ESLint, tests Vitest du moteur de la démo, de la relecture et de l'estimation, build) :

```bash
cd frontend && npm ci && npm run lint && npm test && npm run build
```

Modèle (pytest : distances, fenêtres, références) :

```bash
pip install numpy pandas pyproj pytest && python -m pytest notebooks/tests
```

Démo hors ligne (le build déployé sur Vercel) : `cd frontend && npm run build:demo && npx vite preview`.

## Structure du dépôt

```
backend/     API Spring Boot (contrôleurs, services, entités JPA, sécurité JWT)
frontend/    application React (pages Map, Analytics, Ships, Etl, Admin)
etl/         api/ (FastAPI), worker/ (Celery), etl/ (extract, transform, load), cli/, tests/
db/          image PostGIS, migrations Flyway V1 à V28
notebooks/   exploration, profilage, script d'entraînement et journaux
docs/        figures du README, données de la démo et fond de carte, avec leurs scripts
```

## Équipe et contribution personnelle

Projet réalisé en équipe (neuf contributeurs dans l'historique git) de septembre 2025 à avril 2026, d'abord sur GitLab, avec des cas d'usage (« UC ») répartis entre les membres.

Ma part (Yani Mohellebi) :

- **Socle** : initialisation du frontend (React, Vite, Tailwind CSS) et premières versions des Dockerfiles et du `docker-compose`.
- **Fonctionnalités** : création de compte (UC-1) et pages par rôle ; téléversement de fichiers côté backend (service, contrôleur, table, tests) ; gestion par un administrateur des demandes de propriété d'un navire (UC-43, backend et frontend, avec aperçu des pièces jointes PDF).
- **Volet IA** : table de trajectoires dédiée à l'entraînement, prétraitement et correction des trajectoires, profilage des données, script d'entraînement GPU `train_eco.py` exécuté sur un serveur de calcul, analyse du premier entraînement et plan de la version 2.
- **Mise à niveau pour publication** : CI GitHub Actions, réparation des suites de tests, retrait des secrets et des poids du modèle, documentation.

Le pipeline ETL, la carte et les modules d'analyse sont pour l'essentiel le travail des autres membres de l'équipe.

## Données et licence

Les données AIS ne sont pas incluses, hormis de petits échantillons : ce sont les données ouvertes publiées par la NOAA (MarineCadastre.gov), téléchargées par l'ETL.

Le code, écrit par une équipe de neuf contributeurs, est publié sous licence [MIT](LICENSE) avec l'accord des coauteurs.
