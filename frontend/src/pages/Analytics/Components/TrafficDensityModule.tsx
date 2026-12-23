import React, { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useChart } from "../../../chart/ChartContext";
import type { AnalyticsFilters } from "./interfaces";
import AnalyticsHeading from "./AnalyticsHeading";

/** Densité du trafic : la couche est posée sur la carte principale, le volet n'a que ses réglages. */
const TrafficDensityModule: React.FC = () => {
    const location = useLocation();
    const filters = useMemo<AnalyticsFilters>(() => (location.state as any)?.filters || {}, [location.state]);
    const [gridSize, setGridSize] = useState(0.1);
    const { setOverlay } = useChart();

    useEffect(() => {
        setOverlay({ kind: "density", filters, gridSize });
    }, [filters, gridSize, setOverlay]);
    useEffect(() => () => setOverlay(null), [setOverlay]);

    return (
        <>
            <AnalyticsHeading title="Traffic density" filters={filters} />
            <p>
                The darker the spot, the more vessels were last heard there. Zoom in on a harbour to count them cell
                by cell.
            </p>
            <label className="block mt-5">
                <span className="flex justify-between"><span>Cell size</span><strong>{gridSize.toFixed(1)}°</strong></span>
                <input
                    type="range" min={0.1} max={2} step={0.1} value={gridSize} className="range range-sm w-full mt-2"
                    onChange={(e) => setGridSize(Number(e.target.value))}
                />
            </label>
        </>
    );
};

export default TrafficDensityModule;
