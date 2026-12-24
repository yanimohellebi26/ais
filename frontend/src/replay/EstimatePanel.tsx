import React, { useMemo } from "react";
import { formatPosition } from "../chart/graticule";
import { estimatesAt, nearestFullEstimate, originAt } from "./estimate";
import stats from "./estimate-stats.json";
import ModelPanel from "./ModelPanel";
import { useModel, windowAt } from "./model";
import { player, useReplayPlaying, useReplayTime } from "./player";
import { formatClock, shipAt, type Replay } from "./tracks";

const meters = (m: number) =>
    m < 1000 ? `${Math.round(m)} m` : `${Math.round(m).toLocaleString("en-US")} m`;

/** Où sera le navire dans 10, 20 et 30 minutes s'il garde sa vitesse et son cap, et où il était vraiment. */
const EstimatePanel: React.FC<{ replay: Replay; vesselId: number }> = ({ replay, vesselId }) => {
    // À l'arrêt, l'heure exacte : arrondie, elle ferait partir l'estimation du message précédent.
    const t = useReplayTime(useReplayPlaying() ? 30 : 1);
    const track = replay.byVessel.get(vesselId);
    const suggestion = useMemo(
        () => (track ? nearestFullEstimate(track, t) : null),
        [track, t],
    );
    const model = useModel();
    const shown = windowAt(model, vesselId, t);
    if (!track) return <p>This vessel sent no message on January 4, 2023.</p>;

    const origin = originAt(track, t);
    const ship = shipAt(track, t);
    if (model && shown) return <ModelPanel bundle={model} vesselId={vesselId} shown={shown} />;

    return (
        <>
        <section className="estimate" aria-labelledby="estimate-title">
            <h2 id="estimate-title">Where it will be, and where it went</h2>
            {typeof origin === "string" ? (
                <>
                    <p>
                        {origin === "silent"
                            ? `No message received around ${formatClock(t)} UTC: the vessel is off the chart.`
                            : `At ${formatClock(t)} UTC the vessel is stopped, so there is nothing to estimate.`}
                    </p>
                    {suggestion !== null
                        ? (
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => { player.pause(); player.seek(suggestion); }}>
                                Go to {formatClock(suggestion)}, under way
                            </button>
                        )
                        : <p>It never sails for 30 minutes with messages to compare on that day.</p>}
                </>
            ) : (
                <>
                    <p>
                        From the {formatClock(origin.t)} message: {origin.sog.toFixed(1)} knots, course {String(Math.round(origin.cog) % 360).padStart(3, "0")}°.
                        Constant speed and course, not the trained model.
                    </p>
                    <table>
                        <thead>
                            <tr>
                                <th scope="col">Error after</th>
                                {estimatesAt(track, origin)[0].horizons.map((h) => <th scope="col" key={h.minutes}>{h.minutes} min</th>)}
                            </tr>
                        </thead>
                        <tbody>
                            {estimatesAt(track, origin).map((e) => (
                                <tr key={e.method} className="chosen">
                                    <th scope="row">{e.label}</th>
                                    {e.horizons.map((h) => (
                                        <td key={h.minutes}>
                                            {h.errorM === null ? <span className="none">no message at that time</span> : meters(h.errorM)}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                            <tr>
                                <th scope="row">Median, all ships under way</th>
                                {stats.horizons.map((h) => <td key={h.minutes}>{meters(h.medianM)}</td>)}
                            </tr>
                        </tbody>
                    </table>
                    <ul className="estimate-key">
                        <li><i className="key-estimate" />Estimated route</li>
                        <li><i className="key-actual" />Route actually sailed</li>
                    </ul>
                    <p className="note">
                        Errors are measured against the real message closest to each time, within 2 min 30 s. The median
                        covers {stats.origins.toLocaleString("en-US")} messages from {stats.vessels} ships; stopped ships are left out.
                    </p>
                </>
            )}
            {ship && <p className="note">Position at {formatClock(t)}: {formatPosition(ship.lat, ship.lon)}</p>}
        </section>
        {model && <ModelPanel bundle={model} vesselId={vesselId} shown={null} />}
        </>
    );
};

export default EstimatePanel;
