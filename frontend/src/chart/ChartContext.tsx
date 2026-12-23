import React, { createContext, useContext, useMemo, useState } from "react";
import { useMapFilters } from "../pages/Map/hooks/useMapFilters";
import type { AnalyticsFilters } from "../pages/Analytics/Components/interfaces";

/** Couche d'analyse posée sur la carte par le volet ouvert. */
export type ChartOverlay =
    | { kind: "density"; filters: AnalyticsFilters; gridSize: number }
    | { kind: "routes"; filters: AnalyticsFilters };

interface ChartState {
    /** Filtres de la carte connectée (positions lues dans la base). */
    filters: ReturnType<typeof useMapFilters>;
    /** Navire dont la fiche est ouverte. */
    vesselId: number | null;
    setVesselId: (id: number | null) => void;
    overlay: ChartOverlay | null;
    setOverlay: (o: ChartOverlay | null) => void;
}

const ChartContext = createContext<ChartState | null>(null);

export const ChartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const filters = useMapFilters();
    const [vesselId, setVesselId] = useState<number | null>(null);
    const [overlay, setOverlay] = useState<ChartOverlay | null>(null);
    const value = useMemo(
        () => ({ filters, vesselId, setVesselId, overlay, setOverlay }),
        [filters, vesselId, overlay],
    );
    return <ChartContext.Provider value={value}>{children}</ChartContext.Provider>;
};

export function useChart(): ChartState {
    const c = useContext(ChartContext);
    if (!c) throw new Error("useChart must be used within a ChartProvider");
    return c;
}
