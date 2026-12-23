import React, { useMemo } from "react";
import { Pause, Play } from "lucide-react";
import { SPEEDS, player, useReplayPlaying, useReplaySpeed, useReplayTime } from "./player";
import { DAY_SECONDS, formatClock, shipsAt, type Replay } from "./tracks";

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** Bord inférieur de la carte : les 24 heures en segments noirs et blancs, et le curseur en magenta. */
const TimeScale: React.FC<{ replay: Replay | null }> = ({ replay }) => {
    const t = useReplayTime(60);
    const playing = useReplayPlaying();
    const speed = useReplaySpeed();
    const counts = useMemo(() => {
        if (!replay) return null;
        const ships = shipsAt(replay, t);
        return { all: ships.length, moving: ships.filter((s) => s.underWay).length };
    }, [replay, t]);

    const at = `${(t / DAY_SECONDS) * 100}%`;

    return (
        <section className="time" aria-label="Replay of January 4, 2023">
            <div className="time-controls">
                <button
                    type="button" className="time-play" onClick={player.toggle} disabled={!replay}
                    aria-label={playing ? "Pause the replay" : "Play the replay"}
                >
                    {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
                </button>
                <p className="time-clock">
                    <strong>{formatClock(t)}</strong> <abbr title="Coordinated Universal Time">UTC</abbr>
                    <span className="time-date">January 4, 2023</span>
                </p>
                <p className="time-count" data-testid="ship-count">
                    {counts
                        ? <><strong>{counts.all.toLocaleString("en-US")}</strong> ships transmitting, <strong>{counts.moving}</strong> under way</>
                        : "Loading the day’s messages"}
                </p>
                <label className="time-speed">
                    <span className="sr-only">Replay speed</span>
                    <select value={speed} onChange={(e) => player.setSpeed(Number(e.target.value))}>
                        {SPEEDS.map((s) => <option key={s.factor} value={s.factor}>{s.label}</option>)}
                    </select>
                </label>
            </div>
            <div className="time-scale">
                <div className="time-band" aria-hidden="true">
                    {HOURS.map((h) => <i key={h} />)}
                </div>
                <div className="time-hours" aria-hidden="true">
                    {HOURS.map((h) => <span key={h}>{String(h).padStart(2, "0")}</span>)}
                </div>
                <div className="time-cursor" style={{ left: at }} aria-hidden="true" />
                <input
                    type="range" min={0} max={DAY_SECONDS - 60} step={60} value={t} disabled={!replay}
                    aria-label="Time of day" aria-valuetext={`${formatClock(t)} UTC`}
                    onPointerDown={player.pause}
                    onChange={(e) => player.seek(Number(e.target.value))}
                />
            </div>
        </section>
    );
};

export default TimeScale;
