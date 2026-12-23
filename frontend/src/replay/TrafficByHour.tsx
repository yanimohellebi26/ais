import React, { useMemo } from "react";
import { player, useReplayTime } from "./player";
import { shipsAt } from "./tracks";
import { useReplay } from "./useReplay";

/** Navires en route au milieu de chaque heure ; une colonne amène la carte à cette heure. */
const TrafficByHour: React.FC = () => {
    const replay = useReplay();
    const hour = useReplayTime(3600) / 3600;
    const counts = useMemo(
        () => replay && Array.from({ length: 24 }, (_, h) => shipsAt(replay, (h + 0.5) * 3600).filter((s) => s.underWay).length),
        [replay],
    );
    if (!counts) return <p className="note">Loading</p>;
    const max = Math.max(...counts);
    return (
        <>
            <div className="columns">
                {counts.map((n, h) => (
                    <button
                        type="button" key={h} className={h === hour ? "is-now" : undefined}
                        aria-label={`${String(h).padStart(2, "0")}:30 UTC, ${n} ships under way. Show on the chart`}
                        title={`${String(h).padStart(2, "0")}:30 UTC: ${n} ships`}
                        onClick={() => { player.pause(); player.seek((h + 0.5) * 3600); }}
                    >
                        <i style={{ height: `${(n / max) * 100}%` }} />
                        <b>{h % 3 === 0 ? String(h).padStart(2, "0") : ""}</b>
                    </button>
                ))}
            </div>
            <p className="note">From {Math.min(...counts)} to {max} ships, hours in UTC. Select a column to move the chart to that hour.
                The dip at 11 and 12 is a gap in the NOAA file over the Gulf of Mexico, not less traffic.</p>
        </>
    );
};

export default TrafficByHour;
