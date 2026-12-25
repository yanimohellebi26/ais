import React from "react";
import { useNavigate } from "react-router-dom";
import { nextWindow, windowErrors, type ModelBundle, type ModelWindow } from "./model";
import { player } from "./player";
import { formatClock } from "./tracks";

const meters = (m: number) => `${Math.round(m).toLocaleString("en-US")} m`;

/** Ce que le modèle entraîné prédisait pour ce navire, et où il est vraiment allé. */
const ModelPanel: React.FC<{ bundle: ModelBundle; vesselId: number; shown: ModelWindow | null }> = ({ bundle, vesselId, shown }) => {
    const navigate = useNavigate();
    const { test, windows } = bundle;
    const own = windows.find((w) => w.vesselId === vesselId);
    const open = (w: ModelWindow) => {
        player.pause();
        player.seek(w.t0);
        if (w.vesselId !== vesselId) navigate(`/dashboard/ships/details/${w.vesselId}`);
    };
    const another = (
        <button type="button" className="btn btn-sm" onClick={() => open(nextWindow(bundle, vesselId))}>
            {own ? "Another ship" : "See a ship it was tried on"}
        </button>
    );

    if (!shown) {
        return (
            <section className="estimate" aria-labelledby="model-title">
                <h2 id="model-title">The trained model</h2>
                <p>It was run in advance on {windows.length} ships it had never seen, drawn at random.</p>
                <p className="estimate-actions">
                    {own && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => open(own)}>
                            Compare it on this ship, {formatClock(own.t0)}
                        </button>
                    )}
                    {another}
                </p>
            </section>
        );
    }

    const rows = [
        { name: "Trained model", errors: windowErrors(shown, "model", test.horizons) },
        { name: "Speed and course of the last 5 minutes", errors: windowErrors(shown, "constant", test.horizons) },
    ];
    const averages = [
        { name: "Trained model", errors: test.model },
        { name: "Last speed and course received", errors: test.last },
        { name: "Speed and course of the last 5 minutes", errors: test.constant },
    ];
    const gain = Math.round(100 * (1 - test.model[test.model.length - 1] / test.last[test.last.length - 1]));
    return (
        <section className="estimate" aria-labelledby="model-title">
            <h2 id="model-title">The trained model, and where it went</h2>
            <p>
                At {formatClock(shown.t0)} the model has seen the last 20 minutes and draws the next hour. Computed in
                advance; the ship was not in its training data.
            </p>
            <table>
                <thead>
                    <tr>
                        <th scope="col">Error after</th>
                        {test.horizons.map((h) => <th scope="col" key={h}>{h} min</th>)}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r) => (
                        <tr key={r.name} className="chosen">
                            <th scope="row">{r.name}</th>
                            {r.errors.map((h) => (
                                <td key={h.minutes}>
                                    {h.errorM === null ? <span className="none">no message at that time</span> : meters(h.errorM)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
            <table>
                <thead>
                    <tr>
                        <th scope="col">Average on the test day</th>
                        {test.horizons.map((h) => <th scope="col" key={h}>{h} min</th>)}
                    </tr>
                </thead>
                <tbody>
                    {averages.map((a) => (
                        <tr key={a.name}>
                            <th scope="row">{a.name}</th>
                            {a.errors.map((m, i) => <td key={i}>{meters(m)}</td>)}
                        </tr>
                    ))}
                </tbody>
            </table>
            <ul className="estimate-key">
                <li><i className="key-model" />Trained model</li>
                <li><i className="key-estimate" />Speed and course of the last 5 minutes</li>
                <li><i className="key-actual" />Route actually sailed</li>
            </ul>
            <p className="estimate-actions">{another}</p>
            <p className="note">
                Test day: {test.windows.toLocaleString("en-US")} one-hour predictions for {test.vessels} ships kept out of training.
                Holding the last speed and course received is the best simple guess; the model's error is {gain}% lower after{" "}
                {test.horizons[test.horizons.length - 1]} minutes. On a single ship, either method can win.
            </p>
        </section>
    );
};

export default ModelPanel;
