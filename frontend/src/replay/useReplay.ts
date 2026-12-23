import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { loadReplay, type Replay } from "./tracks";

export function useReplay(enabled = true): Replay | null {
    const [replay, setReplay] = useState<Replay | null>(null);
    useEffect(() => {
        if (!enabled) return;
        let alive = true;
        loadReplay()
            .then((r) => alive && setReplay(r))
            .catch(() => alive && toast.error("The replay could not be loaded. Reload the page to try again."));
        return () => {
            alive = false;
        };
    }, [enabled]);
    return enabled ? replay : null;
}

export const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
