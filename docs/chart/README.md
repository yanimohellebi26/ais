# Fond de carte marine

La carte de Sea Sight est dessinée par MapLibre avec le style de `frontend/src/chart/chartStyle.ts`, sans clé d'API.

- **De loin** (zoom inférieur à 8) : les fichiers de `frontend/public/chart/`, produits par `build_chart.py`.
- **De près** : les tuiles vectorielles [OpenFreeMap](https://openfreemap.org), pour les ports et les rivières. Si
  elles ne répondent pas, le trait de côte embarqué reste affiché.

Le fond est illustratif. Il ne sert pas à la navigation.

## Sources

| Couche | Source | Licence |
|---|---|---|
| Terre, Grands Lacs, frontières, fonds de plus de 200 m, noms | [Natural Earth](https://www.naturalearthdata.com) 1:10 m et 1:50 m | domaine public |
| Sondes (profondeurs en mètres) | ETOPO1 (NOAA), par les [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) au format terrarium | domaine public, NOAA citée |
| Tuiles de détail | OpenFreeMap, schéma OpenMapTiles, données © OpenStreetMap | ODbL, citée sur la carte |
| Police | [Cabin](https://github.com/impallari/Cabin), par Fontsource | SIL OFL 1.1 |

Les sondes sont lues au centre de pixels d'environ 5 km, à un endroit tiré au hasard dans chaque case (graine fixe).
Au-delà de 200 m, elles sont arrondies à la dizaine.

## Régénérer

```bash
mkdir -p geo/tiles
for x in $(seq 0 11); do for y in $(seq 9 14); do
  curl -sfo geo/tiles/${x}_${y}.png https://s3.amazonaws.com/elevation-tiles-prod/terrarium/5/$x/$y.png
done; done
for n in ne_10m_land ne_10m_lakes ne_10m_bathymetry_K_200 ne_10m_geography_marine_polys \
         ne_10m_populated_places_simple ne_50m_admin_0_boundary_lines_land ne_50m_admin_1_states_provinces_lines; do
  curl -sfo geo/$n.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/$n.geojson
done
pip install numpy pillow
python -I docs/chart/build_chart.py geo frontend/public/chart
```
