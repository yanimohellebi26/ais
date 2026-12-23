# Démo hors ligne et mode visiteur

La démo publiée est le frontend React compilé avec `VITE_DEMO=true` (`npm run build:demo` dans `frontend/`).
Elle tourne sans backend, sans compte et sans clé : les appels à l'API Spring Boot sont interceptés par
`frontend/src/demo/demoApi.ts` et calculés dans le navigateur par `frontend/src/demo/engine.ts`, qui reprend la
logique des services et des requêtes SQL du backend (densité de trafic, présence par pays, statistiques par
type, saisonnalité, positions, recherche de navires).

Le build normal propose le même parcours : le bouton « Explore as a visitor » de l'accueil et de la page de
connexion ouvre une session visiteur (`frontend/src/demo/visitor.ts`). Elle repose sur un drapeau du
`localStorage` et un jeton local non signé, sans compte partagé ni mot de passe. Tant qu'elle dure, `useApi`
envoie chaque appel au moteur de démonstration et jamais au backend : rien n'est lu ni écrit dans la base.
Le menu de la carte signale le mode visiteur, avec « Create an account » et « Quit » ; une vraie connexion le quitte aussi.

## Ce qui est inclus

- **Données** : `frontend/public/demo/ais-demo.json` (2,2 Mo), tiré du fichier journalier NOAA MarineCadastre
  du 4 janvier 2023 (`AIS_2023_01_04.zip`, domaine public). 2 000 navires tirés au hasard (graine 42) parmi
  ceux qui ont au moins 30 messages, un message par tranche de 5 minutes, puis chargés par les vrais
  pipelines ETL du projet (`load-vessels`, `load-positions`, `load-trajectories`) : 1 998 navires,
  33 948 positions et 608 trajectoires après filtrage.
- **Relecture** : `frontend/public/demo/replay.json` (2,6 Mo), les 414 322 messages gardés de ces mêmes
  1 998 navires, réduits à 106 007 points (un navire qui émet sans bouger ne garde que les extrémités de son
  arrêt). Le navigateur en tire la position de chaque navire à l'heure du curseur (`frontend/src/replay/`). Il
  interpole entre deux messages séparés de 12 minutes au plus ; au-delà, le navire quitte la carte.
  Le fichier de la NOAA n'a presque aucun message du golfe du Mexique autour de 11 h 00-11 h 35 et de
  12 h 10-12 h 45 UTC (moins de 600 par tranche de 10 minutes, contre 21 000 d'ordinaire) : les navires y
  disparaissent de la carte, qui le signale dans sa légende.
- **Estimation** : pour un navire en route, position à 10, 20 et 30 minutes à vitesse et cap constants, comparée au
  message réel le plus proche (± 2 min 30). Ce n'est pas le modèle de `notebooks/`, c'est la référence qu'il doit
  battre. Erreur médiane sur les 67 908 messages de 967 navires en route : 238 m, 758 m et 1 478 m.
- **Pages** : carte, analyses, liste et fiches des navires, en lecture seule, avec le rôle d'expert maritime. La
  saisonnalité et les routes entre ports, vides avec une seule journée, sont masquées.
- **Absent** : la console ETL et l'administration (elles pilotent les services Python ou modifient des
  comptes), ainsi que les ports, routes portuaires et aires protégées, qui viennent de jeux de données
  externes non inclus. La démo l'indique dans l'interface.

## Vérification

`frontend/src/demo/engine.test.ts` rejoue 47 réponses enregistrées sur la vraie API (backend + PostgreSQL/PostGIS)
chargée avec le même échantillon, et vérifie que le moteur de la démo renvoie les mêmes résultats.
`frontend/src/replay/tracks.test.ts` vérifie l'interpolation et les trous de réception, `estimate.test.ts` une route
droite, un virage et les médianes affichées.
`frontend/src/demo/visitor.test.tsx` teste le parcours visiteur du build normal : entrée sans compte, données
servies sans aucun appel au backend, écriture refusée, bandeau, « Quit » et « Create an account ».

```bash
cd frontend && npm test
```

## Régénérer les données

Les scripts de ce dossier ont produit les fichiers publiés. Il faut le zip NOAA du jour voulu
(<https://coast.noaa.gov/htdata/CMSP/AISDataHandler/2023/index.html>) et Docker.

```bash
# 1. Échantillon (environ 400 000 lignes pour 2 000 navires)
python -I docs/demo/subsample.py AIS_2023_01_04.zip AIS_DEMO.csv 2000 5

# 2. Base, migrations et API, puis chargement par les pipelines ETL
export DEMO_JWT_SECRET=$(openssl rand -base64 48) DEMO_CSV=$PWD/AIS_DEMO.csv DEMO_OUT=$PWD/demo-out
docker compose -f docs/demo/compose.demo.yml up -d db flyway backend
docker compose -f docs/demo/compose.demo.yml --profile load run --rm etl-load

# 3. Export de la base (dans l'image ETL, sur le réseau de la pile)
docker compose -f docs/demo/compose.demo.yml --profile load run --rm etl-load \
  python /scripts/export_db.py /out/db_export.json

# 4. Données de référence et réponses témoins de l'API (crée un compte de démonstration local)
DEMO_PASSWORD='un-mot-de-passe-local' python docs/demo/record_api.py demo-out/api_ref.json \
  frontend/src/demo/__fixtures__/api_responses.json

# 5. Assemblage du jeu de données de la démo
python -I docs/demo/build_bundle.py demo-out/api_ref.json demo-out/db_export.json \
  frontend/public/demo/ais-demo.json

# 6. Relecture de la journée (échantillon brut, un message par 5 minutes) et erreurs de l'estimation
python -I docs/demo/build_replay.py AIS_DEMO.csv frontend/public/demo/ais-demo.json frontend/public/demo/replay.json
(cd frontend && node --experimental-strip-types scripts/estimate-stats.mjs)

docker compose -f docs/demo/compose.demo.yml down -v
```

`api_client.py` est le petit client HTTP partagé par `record_api.py` ; lancé seul, il affiche la forme des
réponses des principaux endpoints.
