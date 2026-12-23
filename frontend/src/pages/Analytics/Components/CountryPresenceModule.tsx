import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { useCountryPresence } from "../../../hooks/useCountryPresence";
import { AnalyticsFilters } from "./interfaces";
import AnalyticsHeading from "./AnalyticsHeading";
import BarRows from "./BarRows";

interface Props {
    filters?: AnalyticsFilters;
}

const CountryPresenceModule: React.FC<Props> = ({ filters }) => {
    const location = useLocation();
    const initialFilters: AnalyticsFilters =
        filters || (location.state as { filters?: AnalyticsFilters } | null)?.filters || {};
    const [topN, setTopN] = useState(10);
    const { data, loading } = useCountryPresence({ filters: initialFilters, topN });

    return (
        <>
            <AnalyticsHeading title="Vessels by flag" filters={initialFilters} />
            <label className="block mb-5">
                <span className="flex justify-between"><span>Flags shown</span><strong>{topN}</strong></span>
                <input
                    type="range" min={5} max={20} step={5} value={topN} className="range range-sm w-full mt-2"
                    onChange={(e) => setTopN(Number(e.target.value))}
                />
            </label>
            {loading && data.length === 0
                ? <p className="note">Loading</p>
                : data.length === 0
                    ? <p>No vessel matches these filters.</p>
                    : (
                        <BarRows
                            rows={data.map((d) => ({
                                key: d.countryName, label: d.countryName, value: d.vesselCount,
                                text: d.vesselCount.toLocaleString("en-US"),
                            }))}
                        />
                    )}
        </>
    );
};

export default CountryPresenceModule;
