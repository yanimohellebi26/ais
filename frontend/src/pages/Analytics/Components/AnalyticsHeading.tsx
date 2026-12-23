import React from "react";
import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type { AnalyticsFilters } from "./interfaces";

/** Titre d'une analyse et retour à la liste, en gardant les filtres. */
const AnalyticsHeading: React.FC<{ title: string; filters: AnalyticsFilters }> = ({ title, filters }) => {
    const navigate = useNavigate();
    return (
        <>
            <button type="button" className="panel-back" onClick={() => navigate("/dashboard/analytics", { state: { filters } })}>
                <ArrowLeft size={16} /> Analytics
            </button>
            <h1>{title}</h1>
        </>
    );
};

export default AnalyticsHeading;
