import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useIsVisitor } from "../../demo/useIsVisitor";
import AnalyticsAllModules from "./Components/AnalyticsAllModules";
import TrafficDensityModule from "./Components/TrafficDensityModule";
import CountryPresenceModule from "./Components/CountryPresenceModule";
import VesselTypeStatisticsModule from "./Components/VesselTypeStatisticsModule";
import SeasonalityModule from "./Components/SeasonalityModule";
import PortRoutesModule from "./Components/PortRoutesModule";

const DashboardAnalytics: React.FC = () => {
    // Un visiteur n'a ni plusieurs mois de données ni les ports : ces deux pages seraient vides.
    const visitor = useIsVisitor();
    const back = <Navigate to="/dashboard/analytics" replace />;
    return (
        <Routes>
            <Route index element={<AnalyticsAllModules />} />
            <Route path="traffic-density" element={<TrafficDensityModule />} />
            <Route path="country-presence" element={<CountryPresenceModule />} />
            <Route path="vessel-type-statistics" element={<VesselTypeStatisticsModule />} />
            <Route path="seasonality" element={visitor ? back : <SeasonalityModule />} />
            <Route path="port-routes" element={visitor ? back : <PortRoutesModule />} />
        </Routes>
    );
};
export default DashboardAnalytics;