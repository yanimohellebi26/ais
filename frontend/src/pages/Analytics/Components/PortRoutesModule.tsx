import React, { useEffect, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useChart } from "../../../chart/ChartContext";
import type { AnalyticsFilters } from "./interfaces";
import AnalyticsHeading from "./AnalyticsHeading";

/** Routes entre ports, tracées sur la carte principale. */
const PortRoutesModule: React.FC = () => {
    const location = useLocation();
    const filters = useMemo<AnalyticsFilters>(() => (location.state as any)?.filters || {}, [location.state]);
    const { setOverlay } = useChart();

    useEffect(() => {
        setOverlay({ kind: "routes", filters });
        return () => setOverlay(null);
    }, [filters, setOverlay]);

    return (
        <>
            <AnalyticsHeading title="Routes between ports" filters={filters} />
            <p>The thicker the line, the more vessels sailed that route. Point at a line to see its traffic and average time.</p>
        </>
    );
};

export default PortRoutesModule;
