import React, { Suspense, lazy, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { useAuth } from "../../context/AuthContext";
import { IS_DEMO } from "../../demo/demoApi";
import { useIsVisitor } from "../../demo/useIsVisitor";
import { enterVisitorMode } from "../../demo/visitor";

/** La carte pèse l'essentiel du code : le texte et le bouton s'affichent sans l'attendre. */
const HomeChart = lazy(() => import("./HomeChart"));

const Home: React.FC = () => {
    const navigate = useNavigate();
    const { login, isAuthenticated } = useAuth();
    const visitor = useIsVisitor();
    const [opening, setOpening] = useState(false);

    const explore = async () => {
        setOpening(true);
        try {
            await enterVisitorMode(login);
            navigate("/dashboard/map");
        } catch {
            toast.error("The sample data could not be loaded. Check your connection and try again.");
            setOpening(false);
        }
    };

    return (
        <div className="shell home">
            <Suspense fallback={<div className="shell-chart" />}>
                <HomeChart />
            </Suspense>
            <main className="cartouche home-title">
                <h1>Sea Sight</h1>
                <p>
                    A day of ship traffic along the US coasts, replayed on a chart from the position messages that NOAA
                    recorded on January 4, 2023.
                </p>
                {isAuthenticated && !visitor ? (
                    <button type="button" className="btn btn-primary" onClick={() => navigate("/dashboard/map")}>Open the chart</button>
                ) : (
                    <button type="button" className="btn btn-primary" onClick={explore} disabled={opening}>Explore as a visitor</button>
                )}
                {IS_DEMO
                    ? <a className="link" href="https://github.com/yanimohellebi26/ais" target="_blank" rel="noreferrer">Accounts and roles: see the source code</a>
                    : !isAuthenticated && <Link className="link" to="/login">Sign in with an account</Link>}
            </main>
        </div>
    );
};

export default Home;
