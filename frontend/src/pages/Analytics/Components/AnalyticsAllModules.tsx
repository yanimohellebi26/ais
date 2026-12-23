import React, { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useIsVisitor } from "../../../demo/useIsVisitor";
import CountryPresenceWidget from "../../Map/components/CountryPresenceWidget";
import { AnalyticsFilters } from "./interfaces";
import TrafficByHour from "../../../replay/TrafficByHour";
import SeasonalityWidget from "./SeasonalityWidget";
import TableFilters from "./TableFilters";
import VesselTypeStatisticsWidget from "./VesselTypeStatisticsWidget";

const AnalyticsAllModules: React.FC = () => {
    const location = useLocation();
    const visitor = useIsVisitor();
    const [filters, setFilters] = useState<AnalyticsFilters>((location.state as any)?.filters || {});

    const section = (title: string, to: string, children: React.ReactNode) => (
        <section className="analysis">
            <h2>
                <Link to={to} state={{ filters }}>{title} <ArrowRight size={16} aria-hidden="true" /></Link>
            </h2>
            {children}
        </section>
    );

    return (
        <>
            <h1>Analytics</h1>
            {visitor && <p>One day of traffic: January 4, 2023, 1,998 vessels.</p>}
            <TableFilters
                filters={filters}
                visitor={visitor}
                onFiltersChange={setFilters}
                onReset={() => setFilters({})}
            />
            {section("Traffic density", "traffic-density", <p>Where vessels gather, drawn on the chart.</p>)}
            {section("Vessels by flag", "country-presence", <CountryPresenceWidget filters={filters} />)}
            {section("Distance sailed by vessel type", "vessel-type-statistics", <VesselTypeStatisticsWidget filters={filters} />)}
            {/* La journée du visiteur est coupée à minuit : la saisonnalité n'y dirait rien. */}
            {visitor
                ? <section className="analysis"><h2>Ships under way, hour by hour</h2><TrafficByHour /></section>
                : section("Seasonality", "seasonality", <SeasonalityWidget filters={filters} />)}
            {!visitor && section("Routes between ports", "port-routes", <p>Corridors between ports, drawn on the chart.</p>)}
        </>
    );
};

export default AnalyticsAllModules;
