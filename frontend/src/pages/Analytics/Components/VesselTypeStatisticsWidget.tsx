import React, { useMemo } from "react";
import { typeLabel } from "../../../demo/vesselLabels";
import { useVesselTypeStats } from "../../../hooks/useVesselTypeStats";
import BarRows from "./BarRows";
import { AnalyticsFilters } from "./interfaces";

/** Les cinq types qui ont parcouru le plus de distance. */
const VesselTypeWidget: React.FC<{ filters?: AnalyticsFilters }> = ({ filters }) => {
    const { data, loading } = useVesselTypeStats({ filters, topN: 5 });
    const rows = useMemo(() => [...(data ?? [])]
        .sort((a, b) => b.totalDistanceKm - a.totalDistanceKm)
        .map((d) => ({
            key: `${d.vesselTypeDescription}-${d.trajectoryCount}`, label: typeLabel(d.vesselTypeDescription), value: d.totalDistanceKm,
            text: `${Math.round(d.totalDistanceKm).toLocaleString("en-US")} km`,
        })), [data]);
    if (loading) return <p className="note">Loading</p>;
    if (rows.length === 0) return <p>No trajectory matches these filters.</p>;
    return <BarRows rows={rows} />;
};

export default VesselTypeWidget;
