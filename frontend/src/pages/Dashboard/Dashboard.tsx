import React from "react";
import { Navigate, Routes, Route } from "react-router-dom";
import DashboardLayout from "../../layouts/DashboardLayout";
import DashboardHome from "./DashboardHome";
import DashboardShips from "../Ships/DashboardShips";
import DashboardAdminPage from "../Admin/DashboardAdminPage";
import DashboardEtl from "../Etl/DashboardEtl";
import DashboardMap from "../Map/DashboardMap";
import DashboardAnalytics from "../Analytics/DashboardAnalytics";
import { useIsVisitor } from "../../demo/useIsVisitor";
import { DemoUnavailable } from "../../demo/DemoBanner";

const Dashboard: React.FC = () => {
    const visitor = useIsVisitor();
    return (
        <Routes>
            <Route path="/" element={<DashboardLayout />}>
                <Route index element={visitor ? <Navigate to="/dashboard/map" replace /> : <DashboardHome />} />
                <Route path="ships/*" element={<DashboardShips />} />
                <Route path="admin/*" element={visitor ? <DemoUnavailable feature="Administration" /> : <DashboardAdminPage />}/>
                <Route path="etl/*" element={visitor ? <DemoUnavailable feature="The ETL console" /> : <DashboardEtl />}></Route>
                <Route path="map/*" element={<DashboardMap />}></Route>
                <Route path="analytics/*" element={<DashboardAnalytics />}></Route>
            </Route>
        </Routes>
    );
};

export default Dashboard;
