import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { IS_DEMO } from "./demoApi";
import { useIsVisitor } from "./useIsVisitor";

const REPO_URL = "https://github.com/yanimohellebi26/ais";

/** Marque, dans l'état de navigation, une page atteinte en quittant le mode visiteur. */
const LEAVING = { leaveVisitor: true };

/**
 * Ferme la session visiteur une fois la page de sortie affichée : fermée avant, ProtectedRoute renverrait
 * d'abord vers /login. À monter une fois, hors des pages protégées.
 */
export const VisitorExit: React.FC = () => {
    const visitor = useIsVisitor();
    const { logout } = useAuth();
    const { state } = useLocation();
    const leaving = !!(state as { leaveVisitor?: boolean } | null)?.leaveVisitor;
    useEffect(() => {
        if (visitor && leaving) logout();
    }, [visitor, leaving]); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
};

/** Rappel du mode visiteur dans le cartouche de la carte, avec « Create an account » et « Quit ». */
export const DemoBanner: React.FC = () => {
    const visitor = useIsVisitor();
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    if (!visitor) return null;

    return (
        <div role="status" aria-label="Visitor mode" className="visitor">
            <button type="button" className="link" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
                Visitor mode, sample data
            </button>
            {open && (
                <div className="visitor-about">
                    <p>
                        Real NOAA AIS messages from January 4, 2023, for vessels drawn at random. Everything is
                        computed in your browser: read-only, nothing is written to a database.
                    </p>
                    <p>
                        Ports, protected areas and the data loading console need the full stack.{" "}
                        <a className="link" href={REPO_URL} target="_blank" rel="noreferrer">Source code</a>
                    </p>
                </div>
            )}
            <div className="visitor-actions">
                {IS_DEMO ? (
                    <a className="link" href={`${REPO_URL}#lancer-le-projet`} target="_blank" rel="noreferrer">Run the full stack</a>
                ) : (
                    <button type="button" className="link" onClick={() => navigate("/register", { state: LEAVING })}>Create an account</button>
                )}
                <button type="button" className="link" onClick={() => navigate("/", { replace: true, state: LEAVING })}>Quit</button>
            </div>
        </div>
    );
};

/** Remplace, pour un visiteur, les pages qui pilotent l'ETL ou modifient des comptes. */
export const DemoUnavailable: React.FC<{ feature: string }> = ({ feature }) => (
    <>
        <h1>{feature} needs an account</h1>
        <p>
            This page drives the Python loading services or edits accounts. Sign in, or run the full stack locally
            with <code>docker compose up</code> (see the{" "}
            <a className="link" href={REPO_URL} target="_blank" rel="noreferrer">README</a>).
        </p>
    </>
);
