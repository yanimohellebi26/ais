import React from "react";
import { useChart } from "../../../chart/ChartContext";
import VesselLayer from "../layers/VesselLayer";
import PortLayer from "../layers/PortLayer";
import ProtectedAreaLayer from "../layers/ProtectedAreaLayer";
import FocusVessel from "../layers/FocusVessel";

/** Couches de la version connectée : positions, ports et aires protégées lus par l'API. */
const ConnectedLayers: React.FC = () => {
    const { filters: f, vesselId } = useChart();
    if (vesselId !== null) return <FocusVessel vesselId={vesselId} />;
    return (
        <>
            <VesselLayer
                limit={f.limit}
                dateRange={f.selectedRange}
                targetVesselId={f.selectedVesselId ?? undefined}
                targetPositionId={f.selectedPositionId ?? undefined}
                targetDate={f.targetDate}
                targetRadiusKm={f.targetRadiusKm}
                onVesselClick={f.handleVesselClick}
            />
            {f.showPorts && <PortLayer />}
            {f.showPA && <ProtectedAreaLayer />}
        </>
    );
};

export default ConnectedLayers;
