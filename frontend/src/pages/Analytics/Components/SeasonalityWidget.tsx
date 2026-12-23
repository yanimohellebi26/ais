import React from "react";
import { useSeasonality } from "../../../hooks/useSeasonality";
import { AnalyticsFilters } from "./interfaces";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Trajectoires commencées par mois, sur la dernière année chargée. */
const SeasonalityWidget: React.FC<{ filters?: AnalyticsFilters }> = ({ filters }) => {
    const { data, loading } = useSeasonality({ filters, granularity: "MONTH" });
    if (loading) return <p className="note">Loading</p>;
    const rows = data.filter((d) => d.year === data[0]?.year);
    if (!rows.length) return <p>No trajectory matches these filters.</p>;
    const max = Math.max(...rows.map((d) => d.trajectoryCount), 1);
    const label = (v: number | null) => MONTHS[(v ?? 1) - 1];
    return (
        <div className="columns" role="img" aria-label={`Trajectories started by month: ${rows.map((d) => `${label(d.value)} ${d.trajectoryCount}`).join(", ")}`}>
                {rows.map((d, i) => (
                    <span key={i} title={`${label(d.value)}: ${d.trajectoryCount}`}>
                        <i style={{ height: `${(d.trajectoryCount / max) * 100}%` }} />
                        <b>{label(d.value)}</b>
                    </span>
                ))}
        </div>
    );
};

export default SeasonalityWidget;
