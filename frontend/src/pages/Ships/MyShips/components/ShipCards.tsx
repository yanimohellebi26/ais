import React from "react";
import { typeLabel } from "../../../../demo/vesselLabels";
import { Vessel } from "../../interfaces";

/** Identité du navire, telle que ses messages AIS la donnent. */
const ShipCards: React.FC<{ vessel: Vessel }> = ({ vessel: v }) => {
    const imo = v.imo && !/^IMO0+$/.test(v.imo) ? v.imo.replace(/^IMO/, "") : null;
    const heard = v.baseDateTime ? new Date(v.baseDateTime) : null;
    const rows: [string, string | null][] = [
        ["Type", typeLabel(v.vesselTypeName)],
        ["Flag", v.country || null],
        ["MMSI", v.mmsi],
        ["IMO", imo],
        ["Call sign", v.callSign || null],
        ["Length and beam", v.length && v.width ? `${v.length} m by ${v.width} m` : null],
        ["Draught", v.draft ? `${v.draft} m` : null],
        ["Last message", heard && !Number.isNaN(heard.getTime())
            ? `${heard.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", hour12: false, timeZone: "UTC" })} UTC`
            : null],
    ];
    return (
        <dl className="identity">
            {rows.map(([label, value]) => (
                <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value ?? "Not given"}</dd>
                </div>
            ))}
        </dl>
    );
};

export default ShipCards;
