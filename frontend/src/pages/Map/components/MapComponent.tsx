import React from "react";
import { DateRange } from "react-day-picker";
import { useChart } from "../../../chart/ChartContext";
import DatePicker from "../../../components/BaseComponents/DatePicker";
import Slider from "../../../components/BaseComponents/Slider";
import SelectedVesselPanel from "../filters/SelectedVesselPanel";

/** Volet de la carte, avec un compte : filtres des positions lues dans la base. La carte est derrière. */
const MapComponent: React.FC = () => {
    const { filters: f } = useChart();
    return (
        <>
            <h1>Chart filters</h1>
            <div className="flex flex-col gap-5">
                {f.selectedVesselId && (
                    <SelectedVesselPanel
                        vesselId={f.selectedVesselId}
                        initialDate={f.targetDate}
                        initialRadiusKm={f.targetRadiusKm}
                        onSearch={f.handleUpdateFilters}
                        onReset={f.handleReset}
                    />
                )}
                <label className="flex items-center gap-3">
                    <input type="checkbox" className="checkbox checkbox-sm" checked={f.showPorts} onChange={(e) => f.setShowPorts(e.target.checked)} />
                    Show ports
                </label>
                <label className="flex items-center gap-3">
                    <input type="checkbox" className="checkbox checkbox-sm" checked={f.showPA} onChange={(e) => f.setShowPA(e.target.checked)} />
                    Show protected areas
                </label>
                <Slider label="Positions drawn at most" min={400} max={2000} step={400} value={f.limit} onChange={f.setLimit} />
                <DatePicker
                    mode="range"
                    selected={f.selectedRange}
                    onSelect={(value) => f.setSelectedRange(value as DateRange | undefined)}
                />
            </div>
        </>
    );
};

export default MapComponent;
