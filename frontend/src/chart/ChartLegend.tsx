import React from "react";
import { MAX_GAP } from "../replay/tracks";

/** Légende repliable : ce que disent les symboles, et ce que la carte ne montre pas. */
const ChartLegend: React.FC<{ visitor: boolean }> = ({ visitor }) => (
    <details className="legend">
        <summary>Legend</summary>
        <ul>
            {visitor && <li><i className="key-moving" />Ship under way, with its last hour</li>}
            {visitor && <li><i className="key-still" />Ship stopped or moored</li>}
            <li><i className="key-shallow" />Less than 200 m of water</li>
            <li><em className="key-depth">3240</em>Depth in metres</li>
        </ul>
        {visitor && (
            <p>
                The NOAA file has two gaps over the Gulf of Mexico between 11:00 and 12:50 UTC: most ships there
                leave the chart, then come back.
            </p>
        )}
        {visitor && (
            <p>
                Positions are drawn between two messages at most {MAX_GAP / 60} minutes apart. After a longer silence
                the ship leaves the chart until its next message.
            </p>
        )}
        <p>Not for navigation.</p>
    </details>
);

export default ChartLegend;
