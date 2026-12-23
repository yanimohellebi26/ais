/**
 * Fond de carte : une carte marine papier. De loin, les couches Natural Earth et les sondes ETOPO1
 * embarquées dans public/chart (docs/chart/README.md) ; de près, les tuiles vectorielles OpenFreeMap,
 * sans clé, pour les rivières et les ports. Sans réseau vers les tuiles, le trait de côte embarqué reste.
 */
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";

export const INK = "#000000";
export const LAND = "#E8D9A0";
export const SHALLOW = "#BFDDEA";
export const DEEP = "#FFFFFF";
/** Réservé à ce que l'utilisateur choisit : navire, estimation, heure. */
export const MAGENTA = "#B0127B";

/** Italique pour ce qui est sur l'eau, romain pour la terre. MapLibre dessine ces polices dans le navigateur. */
export const FONT_LAND = ["Cabin Variable"];
export const FONT_WATER = ["Cabin Chart Italic"];

export const TILES_SOURCE = "tiles";
/** Zoom à partir duquel les tuiles remplacent les couches embarquées. */
export const TILES_FROM = 8;

const base = import.meta.env.BASE_URL;
const local = (name: string) => ({ type: "geojson" as const, data: `${base}chart/${name}.json` });

const water = ["match", ["get", "class"], ["swimming_pool"], false, true];

const layers: LayerSpecification[] = [
    { id: "shallow", type: "background", paint: { "background-color": SHALLOW } },
    { id: "deep", type: "fill", source: "deep", maxzoom: TILES_FROM, paint: { "fill-color": DEEP } },
    {
        id: "deep-line", type: "line", source: "contour", maxzoom: TILES_FROM,
        paint: { "line-color": INK, "line-width": 0.4, "line-opacity": 0.45 },
    },
    { id: "land", type: "fill", source: "land", paint: { "fill-color": LAND } },
    { id: "lakes", type: "fill", source: "lakes", maxzoom: TILES_FROM, paint: { "fill-color": SHALLOW } },
    {
        id: "coast", type: "line", source: "land", maxzoom: TILES_FROM,
        paint: { "line-color": INK, "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.5, 8, 1] },
    },
    {
        id: "lakes-line", type: "line", source: "lakes", maxzoom: TILES_FROM,
        paint: { "line-color": INK, "line-width": 0.6 },
    },
    // De près : terre partout, puis l'eau des tuiles par-dessus. Masqué tant qu'aucune tuile n'est arrivée.
    {
        id: "near-land", type: "fill", source: "everywhere", minzoom: TILES_FROM,
        layout: { visibility: "none" }, paint: { "fill-color": LAND, "fill-antialias": false },
    },
    {
        id: "near-water", type: "fill", source: TILES_SOURCE, "source-layer": "water", minzoom: TILES_FROM,
        filter: water as never, paint: { "fill-color": SHALLOW },
    },
    {
        id: "near-coast", type: "line", source: TILES_SOURCE, "source-layer": "water", minzoom: TILES_FROM,
        filter: water as never, paint: { "line-color": INK, "line-width": 0.7 },
    },
    {
        id: "near-rivers", type: "line", source: TILES_SOURCE, "source-layer": "waterway", minzoom: 10,
        paint: { "line-color": SHALLOW, "line-width": 1.2 },
    },
    { id: "near-deep", type: "fill", source: "deep", minzoom: TILES_FROM, paint: { "fill-color": DEEP } },
    {
        id: "near-deep-line", type: "line", source: "contour", minzoom: TILES_FROM,
        paint: { "line-color": INK, "line-width": 0.5, "line-opacity": 0.45 },
    },
    {
        id: "borders", type: "line", source: "borders",
        paint: { "line-color": INK, "line-width": 0.6, "line-opacity": 0.35, "line-dasharray": [6, 3, 1, 3] },
    },
    {
        id: "soundings", type: "symbol", source: "soundings",
        filter: ["<=", ["get", "rank"], ["step", ["zoom"], 0, 4.6, 1, 5.8, 2]] as never,
        layout: {
            "text-field": ["to-string", ["get", "depth"]], "text-font": FONT_WATER,
            "text-size": ["interpolate", ["linear"], ["zoom"], 3, 9, 8, 12],
            "text-padding": 6, "symbol-sort-key": ["get", "rank"],
        },
        paint: { "text-color": INK, "text-opacity": 0.55 },
    },
    {
        id: "sea-names", type: "symbol", source: "labels",
        filter: ["all", ["==", ["get", "kind"], "sea"], ["<=", ["get", "rank"], ["+", ["zoom"], 0.5]]] as never,
        layout: {
            "text-field": ["get", "name"], "text-font": FONT_WATER, "text-letter-spacing": 0.08, "text-max-width": 7,
            "text-size": ["interpolate", ["linear"], ["zoom"], 3, 13, 8, 17], "symbol-sort-key": ["get", "rank"],
        },
        paint: { "text-color": INK, "text-halo-color": DEEP, "text-halo-width": 1 },
    },
    {
        id: "towns-dot", type: "circle", source: "labels",
        filter: ["all", ["==", ["get", "kind"], "town"], ["<=", ["get", "rank"], ["-", ["zoom"], 1.2]]] as never,
        paint: { "circle-radius": 1.8, "circle-color": LAND, "circle-stroke-color": INK, "circle-stroke-width": 0.9 },
    },
    {
        id: "towns", type: "symbol", source: "labels",
        filter: ["all", ["==", ["get", "kind"], "town"], ["<=", ["get", "rank"], ["-", ["zoom"], 1.2]]] as never,
        layout: {
            "text-field": ["get", "name"], "text-font": FONT_LAND, "text-size": 12.5, "symbol-sort-key": ["get", "rank"],
            "text-variable-anchor": ["right", "left", "top", "bottom"], "text-radial-offset": 0.5, "text-justify": "auto",
        },
        paint: { "text-color": INK, "text-halo-color": LAND, "text-halo-width": 1.2 },
    },
    {
        id: "near-places", type: "symbol", source: TILES_SOURCE, "source-layer": "place", minzoom: 9,
        filter: ["match", ["get", "class"], ["town", "village", "island"], true, false] as never,
        layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": FONT_LAND, "text-size": 12 },
        paint: { "text-color": INK, "text-halo-color": LAND, "text-halo-width": 1 },
    },
    {
        id: "near-water-names", type: "symbol", source: TILES_SOURCE, "source-layer": "water_name", minzoom: 9,
        layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": FONT_WATER, "text-size": 13 },
        paint: { "text-color": INK, "text-halo-color": SHALLOW, "text-halo-width": 1 },
    },
];

export const CHART_STYLE: StyleSpecification = {
    version: 8,
    sources: {
        land: { ...local("land"), attribution: "Natural Earth" },
        deep: local("deep"),
        contour: local("contour"),
        lakes: local("lakes"),
        borders: local("borders"),
        soundings: { ...local("soundings"), attribution: "ETOPO1, NOAA" },
        labels: local("labels"),
        everywhere: {
            type: "geojson",
            data: {
                type: "Feature", properties: {},
                geometry: { type: "Polygon", coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]] },
            },
        },
        [TILES_SOURCE]: {
            type: "vector", url: "https://tiles.openfreemap.org/planet",
            attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        },
    },
    layers,
};

/** Charge les polices avant la carte : MapLibre dessine chaque lettre une fois pour toutes. */
export function chartFontsReady(): Promise<unknown> {
    if (!document.fonts?.load) return Promise.resolve();
    return Promise.all([
        document.fonts.load('48px "Cabin Variable"', "Aé0"),
        document.fonts.load('italic 48px "Cabin Chart Italic"', "Aé0"),
    ]).catch(() => undefined);
}
