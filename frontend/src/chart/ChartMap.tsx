import React, { useCallback, useEffect, useState } from "react";
import { AttributionControl, Map, NavigationControl, type MapEvent } from "@vis.gl/react-maplibre";
import type { Map as MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import ChartFrame from "./ChartFrame";
import { CHART_STYLE, TILES_FROM, TILES_SOURCE, chartFontsReady } from "./chartStyle";
import { addShipIcon } from "./shipIcon";

interface Props {
    children?: React.ReactNode;
    interactive?: boolean;
}

type Bounds = [number, number, number, number];
const US_COASTS: Bounds = [-127, 23, -66, 49.5];
/** Sur un écran étroit, le golfe du Mexique et la côte est : assez grand pour voir les navires. */
const GULF_AND_EAST: Bounds = [-98, 23.5, -73, 42];

/** La carte marine plein cadre, avec son échelle graduée. Les couches de données sont ses enfants. */
const ChartMap: React.FC<Props> = ({ children, interactive = true }) => {
    const [fonts, setFonts] = useState(false);
    const [map, setMap] = useState<MapLibreMap | null>(null);

    useEffect(() => {
        let alive = true;
        chartFontsReady().then(() => alive && setFonts(true));
        return () => {
            alive = false;
        };
    }, []);

    const onLoad = useCallback((e: MapEvent) => {
        const m = e.target as MapLibreMap;
        addShipIcon(m);
        m.touchZoomRotate.disableRotation();
        m.keyboard.disableRotation();
        // « near-land » peint tout en terre avant l'eau des tuiles : il ne remplace le trait de côte embarqué
        // que lorsque toutes les tuiles de la vue sont là, sinon la mer passerait en terre pendant leur chargement.
        let detailed = false;
        const showDetail = (on: boolean) => {
            if (on === detailed) return;
            detailed = on;
            m.setLayoutProperty("near-land", "visibility", on ? "visible" : "none");
        };
        const ready = () => m.getZoom() >= TILES_FROM && m.isSourceLoaded(TILES_SOURCE);
        m.on("sourcedata", (ev) => {
            if (ev.sourceId === TILES_SOURCE && ev.tile && ready()) showDetail(true);
        });
        m.on("render", () => {
            if (!ready()) showDetail(false);
        });
        // Une tuile en erreur compte comme chargée pour MapLibre : on revient alors au trait de côte embarqué.
        m.on("error", (ev) => {
            if ((ev as { sourceId?: string }).sourceId === TILES_SOURCE) showDetail(false);
        });
        setMap(m);
    }, []);

    return (
        <div className="chart">
            <div className="chart-sheet">
                {fonts && (
                    <Map
                        initialViewState={{
                            bounds: window.innerWidth < 900 ? GULF_AND_EAST : US_COASTS,
                            fitBoundsOptions: { padding: 8 },
                        }}
                        mapStyle={CHART_STYLE}
                        minZoom={2}
                        maxZoom={15}
                        interactive={interactive}
                        dragRotate={false}
                        pitchWithRotate={false}
                        attributionControl={false}
                        onLoad={onLoad}
                        onError={(e) => console.warn("Chart:", e.error?.message)}
                        style={{ width: "100%", height: "100%" }}
                    >
                        <AttributionControl compact position="bottom-left" />
                        {interactive && <NavigationControl position="bottom-left" showCompass={false} />}
                        {map && children}
                    </Map>
                )}
            </div>
            <ChartFrame map={map} />
        </div>
    );
};

export default ChartMap;
