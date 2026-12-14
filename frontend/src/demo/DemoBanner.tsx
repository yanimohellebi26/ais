import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Info } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { IS_DEMO } from "./demoApi";
import { useIsVisitor } from "./useIsVisitor";

const REPO_URL = "https://github.com/yanimohellebi26/ais";

/** Bandeau discret du mode visiteur, avec « Create an account » et « Quit ». */
export const DemoBanner: React.FC = () => {
    const visitor = useIsVisitor();
    const { logout } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [open, setOpen] = useState(false);
    // La session n'est fermée qu'une fois la page de sortie affichée : fermée avant, ProtectedRoute
    // renverrait d'abord vers /login.
    const [exitTo, setExitTo] = useState<string | null>(null);
    useEffect(() => {
        if (exitTo && location.pathname === exitTo) {
            setExitTo(null);
            logout();
        }
    }, [exitTo, location.pathname, logout]);
    if (!visitor) return null;

    const leave = (to: string) => {
        setExitTo(to);
        navigate(to, { replace: to === "/" });
    };
    const quit = () => leave("/");
    const createAccount = () => leave("/register");

    return (
        <div
            role="status"
            aria-label="Visitor mode"
            className="fixed bottom-4 right-4 z-[1000] max-w-md text-sm"
        >
            <div className="rounded-xl border border-base-300 bg-base-100 p-2 shadow-lg">
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        className="btn btn-ghost btn-xs gap-1"
                        onClick={() => setOpen((o) => !o)}
                        aria-expanded={open}
                    >
                        <Info className="h-4 w-4 text-primary" />
                        <span className="font-semibold">Visitor mode</span>
                        <span className="text-base-content/70">· sample data</span>
                    </button>
                    <div className="ml-auto flex gap-2">
                        {IS_DEMO ? (
                            <a
                                className="btn btn-primary btn-xs"
                                href={`${REPO_URL}#lancer-le-projet`}
                                target="_blank"
                                rel="noreferrer"
                            >
                                Create an account
                            </a>
                        ) : (
                            <button className="btn btn-primary btn-xs" onClick={createAccount}>
                                Create an account
                            </button>
                        )}
                        <button className="btn btn-outline btn-xs" onClick={quit}>
                            Quit
                        </button>
                    </div>
                </div>
                {open && (
                    <div className="mt-2 px-2 pb-1">
                        <p className="mb-2">
                            Real NOAA AIS data from January 4, 2023: 2,000 vessels drawn at random, loaded by the
                            project's ETL pipelines. API responses are computed in your browser with the backend's
                            query logic; nothing is read from or written to the database.
                        </p>
                        <p className="mb-2 text-base-content/70">
                            Read-only. Ports, port routes and protected areas come from external datasets that are not
                            included, and the ETL console needs the Python services.
                            {IS_DEMO && " Accounts exist only in the full stack (Docker Compose)."}
                        </p>
                        <a className="link link-primary" href={REPO_URL} target="_blank" rel="noreferrer">
                            Source code and full stack
                        </a>
                    </div>
                )}
            </div>
        </div>
    );
};

/** Remplace, pour un visiteur, les pages qui pilotent l'ETL ou modifient des comptes. */
export const DemoUnavailable: React.FC<{ feature: string }> = ({ feature }) => (
    <div className="mx-auto mt-16 max-w-lg rounded-2xl border border-base-300 bg-base-100 p-8 text-center">
        <h2 className="mb-3 text-xl font-semibold">{feature} is not available in visitor mode</h2>
        <p className="text-base-content/70">
            This page drives the Python ETL services or edits accounts. Sign in with an account, or run the full
            stack locally with <code>docker compose up</code> (see the{" "}
            <a className="link link-primary" href={REPO_URL} target="_blank" rel="noreferrer">README</a>).
        </p>
    </div>
);
