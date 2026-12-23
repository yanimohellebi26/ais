import React from "react";
import { useCountryPresence } from "../../../hooks/useCountryPresence";
import BarRows from "../../Analytics/Components/BarRows";
import { AnalyticsFilters } from "../../Analytics/Components/interfaces";

const CountryPresenceWidget: React.FC<{ filters?: AnalyticsFilters }> = ({ filters }) => {
    const { data, loading } = useCountryPresence({ filters, topN: 5 });
    if (loading) return <p className="note">Loading</p>;
    if (data.length === 0) return <p>No vessel matches these filters.</p>;
    return <BarRows rows={data.map((d) => ({ key: d.countryName, label: d.countryName, value: d.vesselCount, text: d.vesselCount.toLocaleString("en-US") }))} />;
};

export default CountryPresenceWidget;
