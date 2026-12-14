import React, { useState } from "react";
import { Info, X } from "lucide-react";
import { IS_DEMO } from "./demoApi";

const REPO_URL = "https://github.com/yanimohellebi26/ais";

/** Pastille discrète rappelant que l'application tourne en démo hors ligne. */
export const DemoBanner: React.FC = () => {
    const [open, setOpen] = useState(false);
    if (!IS_DEMO) return null;

    return (
        <div className="fixed bottom-4 right-4 z-[1000] max-w-sm text-sm">
            {open ? (
                <div className="rounded-xl border border-base-300 bg-base-100 p-4 shadow-lg">
                    <div className="mb-2 flex items-start justify-between gap-2">
                        <span className="font-semibold">Offline demo</span>
                        <button className="btn btn-ghost btn-xs" onClick={() => setOpen(false)} aria-label="Close">
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                    <p className="mb-2">
                        Real NOAA AIS data from January 4, 2023: 2,000 vessels drawn at random, loaded by the
                        project's ETL pipelines. API responses are computed in your browser with the backend's
                        query logic; nothing is sent to a server.
                    </p>
                    <p className="mb-2 text-base-content/70">
                        Read-only. Ports, port routes and protected areas come from external datasets that are not
                        included, and the ETL console needs the Python services.
                    </p>
                    <a className="link link-primary" href={REPO_URL} target="_blank" rel="noreferrer">
                        Source code and full stack (Docker Compose)
                    </a>
                </div>
            ) : (
                <button
                    className="btn btn-sm btn-primary gap-2 shadow-lg"
                    onClick={() => setOpen(true)}
                >
                    <Info className="h-4 w-4" />
                    Offline demo · sample data
                </button>
            )}
        </div>
    );
};

/** Remplace les pages qui exigent les services absents de la démo (API ETL, administration). */
export const DemoUnavailable: React.FC<{ feature: string }> = ({ feature }) => (
    <div className="mx-auto mt-16 max-w-lg rounded-2xl border border-base-300 bg-base-100 p-8 text-center">
        <h2 className="mb-3 text-xl font-semibold">{feature} is not part of the offline demo</h2>
        <p className="text-base-content/70">
            This page drives the Python ETL services or edits accounts, which only exist in the full stack.
            Run it locally with <code>docker compose up</code> (see the{" "}
            <a className="link link-primary" href={REPO_URL} target="_blank" rel="noreferrer">README</a>).
        </p>
    </div>
);
