# 📓 Notebooks

Ce dossier contient des **Jupyter Notebooks** utilisés pour explorer, analyser et visualiser des données dans le cadre du projet.  
Les notebooks permettent de combiner du code (Python), des visualisations et de la documentation dans un même document interactif.

---

## 🚀 Lancer un notebook

### 1. Installer les dépendances
Assurez-vous d’avoir **Python** installé, puis installez les paquets nécessaires :  

```bash
pip install -r requirement.txt
```

### 2. Lancer JupyterLab (que si pas d'IDE)
Les IDE propose normalemnet un serveur jupyter intégré, si non faite ceci

Dans le dossier du projet `/notebooks`, exécutez : (L'IDE peut l'avoir fait automatiquement)
```bash 
jupyter lab 
```

Dans le shell, utiliser le lien donné avec le token pour accéder a une interface web pour travailler sur le notebook.

### 3. 📂 Organisation
- Chaque notebook est stocké dans ce dossier /notebooks.

- Les notebooks peuvent contenir :
  - du code Python pour tester et analyser,
  - des visualisations de données,
  - des explications/documentation pour mieux comprendre le travail effectué.

### 4. Dataset

Les fichiers de **dataset** (**.csv**,**.json** ...) ne doivent pas être push sur github (normalement bloqué par le **.gitignore**)

Si vous voulez partager un fichier de dataset spécifique pour des tests, ajouter le manuellement (**via git add**) mais veillez 
à ce qu'il soit minimale (petit fichier)

`dataset/AIS_temp.csv` (≈ 100 lignes, 11 Ko, extrait des données AIS publiques de la NOAA) est conservé volontairement :
il sert d'échantillon à `main.ipynb`.

### 5. Poids du modèle LSTM-Transformer

Les artefacts d'entraînement produits par `train_eco.py` ne sont pas versionnés (`.gitignore` : `*.pth`, `*.pkl`) :

| Fichier | Contenu |
|---|---|
| `best_model.pth` | poids du meilleur modèle (≈ 190 Mo) |
| `scaler.pkl` | `StandardScaler` ajusté sur les déplacements `dx`, `dy` (en mètres), nécessaire à l'inférence |
| `history.pkl` | historique des pertes et métriques par époque |

Ils sont publiés comme pièces jointes de la release GitHub `model-v1` :

```bash
gh release download model-v1 --repo yanimohellebi26/ais --dir notebooks/eco_output_final
```

Les journaux texte (`training_log.txt`, `train.log`) restent dans `eco_output_final/`.
Ne chargez des fichiers `.pkl` que s'ils viennent de cette release : `pickle.load` exécute du code arbitraire.

### 6. Références et version 2 du modèle

| Script | Rôle |
|---|---|
| `evaluate_baselines.py` | reconstruit le jeu de test du premier entraînement et y compare le modèle v1 à « navire immobile » et « vitesse constante » |
| `train_eco_v2.py` | entraîne la version 2 et écrit l'ADE/FDE à 10, 30 et 60 minutes par type de navire, à côté des références |
| `export_predictions.py` | précalcule des prédictions v2 pour la démo, sur des navires absents de l'entraînement |
| `ais_tracks.py` | distances, fenêtres, références et métriques communes (sans PyTorch) |

Ces trois scripts sont prêts et essayés sur un petit échantillon ; **les calculs complets restent à faire**, aucun
résultat n'est donc publié ici. À lancer sur le serveur de calcul, dans un dossier qui contient les scripts,
`train_eco.py`, `eco_output_final/` (fichiers de la release) et `ais_data.csv` :

```bash
python -u evaluate_baselines.py --data ais_data.csv --source v1 --output results/baselines_v1.json
python -u train_eco_v2.py --data ais_data.csv --output-dir eco_output_v2 --report results/v2_report.json
python -u export_predictions.py --data AIS_DEMO.csv --model-dir eco_output_v2 --output results/demo-predictions.json
```

`ais_data.csv` est l'export d'origine de la base (22 250 708 lignes). S'il manque, `evaluate_baselines.py --source noaa`
et `train_eco_v2.py` acceptent les zips quotidiens de la NOAA (`--data AIS_2024_01_0[1-6].zip`) ; le test v1 n'est alors
plus celui du premier entraînement. `AIS_DEMO.csv` s'obtient avec
`python -I ../docs/demo/subsample.py AIS_2023_01_04.zip AIS_DEMO.csv 2000 1`.

Tests : `python -m pytest notebooks/tests` (ceux qui demandent PyTorch sont ignorés s'il est absent).
