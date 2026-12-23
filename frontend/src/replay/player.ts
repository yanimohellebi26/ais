/** Horloge de la relecture, partagée par la carte, l'échelle des heures et la fiche du navire. */
import { useSyncExternalStore } from "react";
import { DAY_SECONDS } from "./tracks";

export const SPEEDS = [
    { factor: 60, label: "1 min/s" },
    { factor: 600, label: "10 min/s" },
    { factor: 1800, label: "30 min/s" },
] as const;

/** 14:00 UTC : le matin sur la côte est, une heure où les navires en route sont nombreux. */
const START = 14 * 3600;

type Listener = () => void;

class Player {
    t = START;
    playing = false;
    speed: number = SPEEDS[1].factor;
    private listeners = new Set<Listener>();
    private frame = 0;
    private last = 0;

    subscribe = (fn: Listener) => {
        this.listeners.add(fn);
        return () => {
            this.listeners.delete(fn);
        };
    };

    private emit() {
        this.listeners.forEach((fn) => fn());
    }

    private tick = (now: number) => {
        if (!this.playing) return;
        // Un onglet resté en arrière-plan ne doit pas sauter plusieurs heures d'un coup.
        const dt = Math.min(now - this.last, 250) / 1000;
        this.last = now;
        this.t = (this.t + dt * this.speed) % DAY_SECONDS;
        this.emit();
        this.frame = requestAnimationFrame(this.tick);
    };

    play = () => {
        if (this.playing) return;
        this.playing = true;
        this.last = performance.now();
        this.frame = requestAnimationFrame(this.tick);
        this.emit();
    };

    pause = () => {
        if (!this.playing) return;
        this.playing = false;
        cancelAnimationFrame(this.frame);
        this.emit();
    };

    toggle = () => (this.playing ? this.pause() : this.play());

    seek = (t: number) => {
        this.t = Math.max(0, Math.min(DAY_SECONDS - 1, t));
        this.emit();
    };

    setSpeed = (factor: number) => {
        this.speed = factor;
        this.emit();
    };
}

export const player = new Player();

/** Heure de la relecture arrondie à `step` secondes : le composant ne se redessine qu'à ce pas. */
export function useReplayTime(step = 60): number {
    return useSyncExternalStore(player.subscribe, () => Math.floor(player.t / step) * step);
}

export const useReplayPlaying = () => useSyncExternalStore(player.subscribe, () => player.playing);
export const useReplaySpeed = () => useSyncExternalStore(player.subscribe, () => player.speed);
