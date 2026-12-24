import React, { useEffect, useRef, useState } from "react";
import { useMap } from "@vis.gl/react-maplibre";
import type { ExpressionSpecification, GeoJSONSource, MapMouseEvent } from "maplibre-gl";
import { DEEP, FONT_WATER, INK, MAGENTA } from "../chart/chartStyle";
import { SHIP_ICON } from "../chart/shipIcon";
import { loadDemoDataset } from "../demo/demoApi";
import { typeLabel } from "../demo/vesselLabels";
import { HORIZONS, estimatesAt, originAt } from "./estimate";
import { loadModel, windowAt, windowErrors, type ModelBundle } from "./model";
import { player } from "./player";
import { lastMessageIndex, pathBetween, shipAt, shipsAt, type Replay, type ShipState } from "./tracks";

/** Durée du sillage dessiné derrière chaque navire en route. */
const WAKE_SECONDS = 3600;

type Feature = GeoJSON.Feature;
const collection = (features: Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const EMPTY = collection([]);
const point = (c: [number, number], properties: Record<string, unknown> = {}): Feature =>
    ({ type: "Feature", properties, geometry: { type: "Point", coordinates: c } });
const line = (coordinates: [number, number][], properties: Record<string, unknown> = {}): Feature =>
    ({ type: "Feature", properties, geometry: { type: "LineString", coordinates } });

const shipFeature = (s: ShipState) => point([s.lon, s.lat], { id: s.vesselId, bearing: s.bearing });

const iconSize: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 3, 0.5, 6, 0.75, 11, 1.1];

interface Props {
    replay: Replay;
    selectedId?: number | null;
    onSelect?: (vesselId: number) => void;
}

/** Navires, sillages et estimation, redessinés à chaque pas de l'horloge de relecture. */
const ReplayLayer: React.FC<Props> = ({ replay, selectedId = null, onSelect }) => {
    const { current } = useMap();
    const [hover, setHover] = useState<{ x: number; y: number; name: string; type: string } | null>(null);
    const selected = useRef(selectedId);
    const select = useRef(onSelect);
    const redraw = useRef<() => void>(() => {});
    const model = useRef<ModelBundle | null>(null);

    useEffect(() => {
        loadModel().then((b) => {
            model.current = b;
            redraw.current();
        }).catch(() => undefined);
    }, []);

    useEffect(() => {
        select.current = onSelect;
    }, [onSelect]);

    useEffect(() => {
        const map = current?.getMap();
        if (!map) return;
        const small = window.innerWidth < 700;

        const sources = ["wakes", "ships-still", "ships-moving", "chosen-lines", "chosen-points"];
        for (const id of sources) map.addSource(id, { type: "geojson", data: EMPTY });

        map.addLayer({
            id: "wakes", type: "line", source: "wakes", layout: { "line-join": "round" },
            paint: { "line-color": INK, "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.8, 9, 1.4], "line-opacity": 0.55 },
        });
        map.addLayer({
            id: "ships-still", type: "circle", source: "ships-still",
            paint: {
                "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 1.3, 7, 2.4, 12, 4.5],
                "circle-color": DEEP, "circle-stroke-color": INK,
                "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 3, 0.7, 10, 1.2],
            },
        });
        map.addLayer({
            id: "ships-moving", type: "symbol", source: "ships-moving",
            layout: {
                "icon-image": SHIP_ICON, "icon-size": iconSize, "icon-rotate": ["get", "bearing"],
                "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true,
            },
            paint: { "icon-color": INK, "icon-halo-color": DEEP, "icon-halo-width": 1 },
        });
        // Tout ce que l'utilisateur a choisi est en magenta ; la route réelle reste en noir.
        map.addLayer({
            id: "chosen-actual", type: "line", source: "chosen-lines", filter: ["==", ["get", "kind"], "actual"],
            layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": INK, "line-width": 2 },
        });
        map.addLayer({
            id: "chosen-track", type: "line", source: "chosen-lines", filter: ["==", ["get", "kind"], "track"],
            layout: { "line-join": "round" }, paint: { "line-color": MAGENTA, "line-width": 1.4, "line-opacity": 0.45 },
        });
        map.addLayer({
            id: "chosen-estimate", type: "line", source: "chosen-lines", filter: ["==", ["get", "kind"], "estimate"],
            paint: { "line-color": MAGENTA, "line-width": 2, "line-dasharray": [3, 2] },
        });
        map.addLayer({
            id: "chosen-model", type: "line", source: "chosen-lines", filter: ["==", ["get", "kind"], "model"],
            layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": MAGENTA, "line-width": 3 },
        });
        map.addLayer({
            id: "chosen-error", type: "line", source: "chosen-lines", filter: ["==", ["get", "kind"], "error"],
            paint: { "line-color": MAGENTA, "line-width": 1 },
        });
        map.addLayer({
            id: "chosen-ticks", type: "circle", source: "chosen-points", filter: ["!=", ["get", "kind"], "ship"],
            paint: {
                "circle-radius": 4, "circle-stroke-width": 1.5, "circle-color": DEEP,
                "circle-stroke-color": ["match", ["get", "kind"], "actual", INK, MAGENTA],
            },
        });
        map.addLayer({
            id: "chosen-ring", type: "circle", source: "chosen-points", filter: ["==", ["get", "kind"], "ship"],
            paint: { "circle-radius": 15, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": MAGENTA, "circle-stroke-width": 1.5 },
        });
        map.addLayer({
            id: "chosen-ship", type: "symbol", source: "chosen-points", filter: ["==", ["get", "kind"], "ship"],
            layout: {
                "icon-image": SHIP_ICON, "icon-size": 1, "icon-rotate": ["get", "bearing"],
                "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true,
            },
            paint: { "icon-color": MAGENTA, "icon-halo-color": DEEP, "icon-halo-width": 1 },
        });
        map.addLayer({
            id: "chosen-labels", type: "symbol", source: "chosen-points", filter: ["==", ["get", "kind"], "estimate"],
            minzoom: 8,
            layout: {
                "text-field": ["get", "label"], "text-font": FONT_WATER, "text-size": 13, "text-anchor": "left",
                "text-offset": [0.8, 0], "text-ignore-placement": false,
                "symbol-sort-key": ["-", 0, ["get", "minutes"]],
            },
            paint: { "text-color": MAGENTA, "text-halo-color": DEEP, "text-halo-width": 1.5 },
        });

        const set = (id: string, features: Feature[]) =>
            (map.getSource(id) as GeoJSONSource | undefined)?.setData(collection(features));

        let stillKey = "";
        const draw = () => {
            const t = player.t;
            const ships = shipsAt(replay, t);
            const id = selected.current;

            set("ships-moving", ships.filter((s) => s.underWay && s.vesselId !== id).map(shipFeature));
            // Les navires immobiles sont les plus nombreux et changent peu : une mise à jour par minute.
            const key = `${Math.floor(t / 60)}|${id}`;
            if (key !== stillKey) {
                stillKey = key;
                set("ships-still", ships.filter((s) => !s.underWay && s.vesselId !== id).map(shipFeature));
            }
            set("wakes", ships.filter((s) => s.underWay && s.vesselId !== id).flatMap((s) =>
                pathBetween(replay.byVessel.get(s.vesselId)!, t - WAKE_SECONDS, t).map((l) => line(l))));

            const lines: Feature[] = [], points: Feature[] = [];
            const track = id === null ? undefined : replay.byVessel.get(id);
            if (track) {
                const ship = ships.find((s) => s.vesselId === id);
                pathBetween(track, 0, t).forEach((l) => lines.push(line(l, { kind: "track" })));
                const origin = originAt(track, t);
                const w = windowAt(model.current, id, t);
                if (w) {
                    const start = w.observed[w.observed.length - 1];
                    const horizons = model.current!.test.horizons;
                    lines.push(line([start, ...w.actual.filter((p) => p !== null)], { kind: "actual" }));
                    lines.push(line([start, ...w.constant], { kind: "estimate" }));
                    lines.push(line([start, ...w.model], { kind: "model" }));
                    for (const h of windowErrors(w, "model", horizons)) {
                        if (h.actual) {
                            lines.push(line([h.predicted, h.actual.position], { kind: "error" }));
                            points.push(point(h.actual.position, { kind: "actual" }));
                        }
                        points.push(point(h.predicted, { kind: "estimate", label: `+${h.minutes} min`, minutes: h.minutes }));
                    }
                } else if (typeof origin !== "string") {
                    const last = HORIZONS[HORIZONS.length - 1] * 60;
                    pathBetween(track, origin.t, origin.t + last).forEach((l) => lines.push(line(l, { kind: "actual" })));
                    for (const e of estimatesAt(track, origin)) {
                        lines.push(line([origin.position, ...e.horizons.map((h) => h.predicted)], { kind: "estimate" }));
                        for (const h of e.horizons) {
                            if (h.actual) {
                                lines.push(line([h.predicted, h.actual.position], { kind: "error" }));
                                points.push(point(h.actual.position, { kind: "actual" }));
                            }
                            points.push(point(h.predicted, { kind: "estimate", label: `+${h.minutes} min`, minutes: h.minutes }));
                        }
                    }
                }
                if (ship) points.push(point([ship.lon, ship.lat], { kind: "ship", bearing: ship.bearing }));
            }
            set("chosen-lines", lines);
            set("chosen-points", points);
        };

        // Horloge à 60 images par seconde, carte à 25 (15 sur mobile) : assez fluide, et moitié moins de calcul.
        const interval = small ? 66 : 40;
        let last = 0, timer = 0;
        const schedule = () => {
            const wait = interval - (performance.now() - last);
            if (wait <= 0) {
                window.clearTimeout(timer);
                timer = 0;
                last = performance.now();
                draw();
            } else if (!timer) {
                timer = window.setTimeout(() => {
                    timer = 0;
                    last = performance.now();
                    draw();
                }, wait);
            }
        };
        redraw.current = draw;
        draw();
        const stop = player.subscribe(schedule);

        const hits = ["ships-moving", "ships-still"];
        const pick = (e: MapMouseEvent, r: number): number | null => {
            const { x, y } = e.point;
            const found = map.queryRenderedFeatures([[x - r, y - r], [x + r, y + r]], { layers: hits });
            let best: number | null = null, d = Infinity;
            for (const f of found) {
                const p = map.project((f.geometry as GeoJSON.Point).coordinates as [number, number]);
                // À distance comparable, un navire en route passe avant un navire à quai.
                const dist = Math.hypot(p.x - x, p.y - y) + (f.layer.id === "ships-still" ? 3 : 0);
                if (dist < d) {
                    d = dist;
                    best = Number(f.properties.id);
                }
            }
            return best;
        };
        const click = (e: MapMouseEvent) => {
            const id = pick(e, small ? 16 : 8);
            if (id !== null) select.current?.(id);
        };
        const move = async (e: MapMouseEvent) => {
            const id = pick(e, 5);
            map.getCanvas().style.cursor = id === null ? "" : "pointer";
            if (id === null) return setHover(null);
            const v = (await loadDemoDataset()).vesselById.get(id);
            setHover({ x: e.point.x, y: e.point.y, name: v?.vesselName ?? "Unnamed vessel", type: typeLabel(v?.vesselTypeName) });
        };
        const out = () => setHover(null);
        const interactive = !!select.current;
        if (interactive) {
            map.on("click", click);
            if (!small) {
                map.on("mousemove", move);
                map.on("mouseout", out);
            }
        }

        return () => {
            stop();
            window.clearTimeout(timer);
            map.off("click", click);
            map.off("mousemove", move);
            map.off("mouseout", out);
            // La carte a pu être démontée avant cette couche.
            if (!map.style) return;
            for (const l of ["wakes", "ships-still", "ships-moving", "chosen-actual", "chosen-track", "chosen-estimate", "chosen-model",
                "chosen-error", "chosen-ticks", "chosen-ring", "chosen-ship", "chosen-labels"]) {
                if (map.getLayer(l)) map.removeLayer(l);
            }
            for (const id of sources) if (map.getSource(id)) map.removeSource(id);
        };
    }, [current, replay]);

    // Navire choisi : la carte se cadre sur sa route de la demi-heure, à côté du volet.
    useEffect(() => {
        selected.current = selectedId;
        redraw.current();
        const map = current?.getMap();
        // Les sillages des autres navires s'effacent : le trait noir est alors la route réelle du navire choisi.
        if (map?.getLayer("wakes")) map.setPaintProperty("wakes", "line-opacity", selectedId === null ? 0.55 : 0.15);
        const track = selectedId === null ? undefined : replay.byVessel.get(selectedId);
        if (!map || !track) return;
        const narrow = window.innerWidth < 900;
        const padding = narrow
            ? { top: 90, left: 50, right: 50, bottom: Math.round(map.getContainer().clientHeight * 0.55) + 30 }
            // À gauche, le menu (232 px et ses marges) dès que la carte a la place de l'éviter.
            : { top: 90, left: window.innerWidth < 1200 ? 120 : 310, right: 460, bottom: 100 };

        const frame = () => {
            const i = Math.max(0, lastMessageIndex(track, player.t));
            const origin = originAt(track, player.t);
            const pts: [number, number][] = [[track.lon[i], track.lat[i]]];
            const w = windowAt(model.current, track.vesselId, player.t);
            if (w) {
                pts.push(...w.model, ...w.constant, ...w.actual.filter((p) => p !== null));
            } else if (typeof origin !== "string") {
                for (const h of estimatesAt(track, origin)[0].horizons) {
                    pts.push(h.predicted);
                    if (h.actual) pts.push(h.actual.position);
                }
            }
            const lons = pts.map((p) => p[0]), lats = pts.map((p) => p[1]);
            map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], {
                maxZoom: 12, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1200,
                padding,
            });
        };
        frame();
        // Heure choisie à la main : si le navire est sorti de la partie visible, la carte le rejoint.
        // Pendant un mouvement de carte, la vérification attend la fin ; un déplacement de l'utilisateur est respecté.
        let pending = false;
        const follow = () => {
            const ship = player.playing ? null : shipAt(track, player.t);
            if (!ship) return;
            if (map.isMoving()) {
                pending = true;
                return;
            }
            pending = false;
            const { x, y } = map.project([ship.lon, ship.lat]);
            const { clientWidth: w, clientHeight: h } = map.getContainer();
            if (x < padding.left || x > w - padding.right || y < padding.top || y > h - padding.bottom) frame();
        };
        const settled = () => {
            if (pending) follow();
        };
        map.on("moveend", settled);
        const stop = player.subscribe(follow);
        return () => {
            stop();
            map.off("moveend", settled);
        };
    }, [selectedId, current, replay]);

    if (!hover) return null;
    return (
        <div className="ship-tip" style={{ left: hover.x + 12, top: hover.y + 12 }}>
            <strong>{hover.name}</strong>
            <span>{hover.type}</span>
        </div>
    );
};

export default ReplayLayer;
