import React, { useEffect, useState } from "react";
import { Layer, Source, useMap } from "@vis.gl/react-maplibre";
import { useApi } from "../../../hooks/useApi";
import { INK, MAGENTA } from "../../../chart/chartStyle";

/** Fiche ouverte avec un compte : dernière position du navire et port le plus proche, sur la carte. */
const FocusVessel: React.FC<{ vesselId: number }> = ({ vesselId }) => {
    const { current: map } = useMap();
    const api = useApi();
    const [position, setPosition] = useState<any>(null);
    const [port, setPort] = useState<any>(null);

    useEffect(() => {
        let alive = true;
        setPosition(null);
        setPort(null);
        api(`/api/v1/positions/latest?ids=${vesselId}`).then((d) => alive && setPosition(d || null)).catch(() => undefined);
        api(`/api/v1/ports/nearest?vesselId=${vesselId}`).then((d) => alive && setPort(d || null)).catch(() => undefined);
        return () => {
            alive = false;
        };
    }, [vesselId, api]);

    useEffect(() => {
        const c = position?.features?.[0]?.geometry?.coordinates;
        if (!map || !c) return;
        const narrow = window.innerWidth < 900;
        map.flyTo({ center: c, zoom: 9, offset: narrow ? [0, -120] : [-200, 0] });
    }, [map, position]);

    return (
        <>
            {port?.features?.length > 0 && (
                <Source id="focus-port" type="geojson" data={port}>
                    <Layer id="focus-port" type="circle" paint={{ "circle-radius": 5, "circle-color": "#fff", "circle-stroke-width": 2, "circle-stroke-color": INK }} />
                </Source>
            )}
            {position?.features?.length > 0 && (
                <Source id="focus-vessel" type="geojson" data={position}>
                    <Layer id="focus-ring" type="circle" paint={{ "circle-radius": 15, "circle-opacity": 0, "circle-stroke-width": 1.5, "circle-stroke-color": MAGENTA }} />
                    <Layer id="focus-dot" type="circle" paint={{ "circle-radius": 5, "circle-color": MAGENTA }} />
                </Source>
            )}
        </>
    );
};

export default FocusVessel;
