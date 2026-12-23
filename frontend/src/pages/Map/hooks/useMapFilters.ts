import { useCallback, useMemo, useState } from "react";
import { DateRange } from "react-day-picker";

/** Filtres de la carte connectée. L'objet rendu est stable tant qu'aucun filtre ne change. */
export const useMapFilters = () => {
    const [limit, setLimit] = useState(500);
    const [selectedRange, setSelectedRange] = useState<DateRange | undefined>();
    const [showPorts, setShowPorts] = useState(true);
    const [showPA, setShowPA] = useState(false);
    const [selectedVesselId, setSelectedVesselId] = useState<number | null>(null);
    const [selectedPositionId, setSelectedPositionId] = useState<number | null>(null);
    const [targetDate, setTargetDate] = useState<string | undefined>();
    const [targetRadiusKm, setTargetRadiusKm] = useState<number | undefined>();

    const handleVesselClick = useCallback((vesselId: number, positionId: number, date: string) => {
        setSelectedVesselId(vesselId);
        setSelectedPositionId(positionId);
        setTargetDate(date);
        setTargetRadiusKm(50);
    }, []);

    const handleUpdateFilters = useCallback((date?: string, radiusKm?: number) => {
        setTargetDate(date);
        setTargetRadiusKm(radiusKm);
    }, []);

    const handleReset = useCallback(() => {
        setSelectedVesselId(null);
        setSelectedPositionId(null);
        setTargetDate(undefined);
        setTargetRadiusKm(undefined);
    }, []);

    return useMemo(() => ({
        limit, selectedRange, showPorts, showPA, selectedVesselId, selectedPositionId, targetDate, targetRadiusKm,
        setLimit, setSelectedRange, setShowPorts, setShowPA,
        handleVesselClick, handleUpdateFilters, handleReset,
    }), [limit, selectedRange, showPorts, showPA, selectedVesselId, selectedPositionId, targetDate, targetRadiusKm,
        handleVesselClick, handleUpdateFilters, handleReset]);
};
