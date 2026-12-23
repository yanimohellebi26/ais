import React, { useEffect, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { useChart } from "../../../chart/ChartContext";
import { useAuth } from "../../../context/AuthContext";
import { useIsVisitor } from "../../../demo/useIsVisitor";
import { useApi } from "../../../hooks/useApi";
import EstimatePanel from "../../../replay/EstimatePanel";
import { useReplay } from "../../../replay/useReplay";
import { CaptainDetails, Port, UserPublicDetails, Vessel } from "../interfaces";
import { useCaptainModal } from "./ModalCaptain";
import PortCard from "./components/PortCard.tsx";
import ShipCards from "./components/ShipCards";

/**
 * Fiche d'un navire, à côté de la carte qui le suit. Visiteur : estimation comparée à la route réelle.
 * Compte : port le plus proche et, pour un armateur ou un administrateur, le capitaine.
 */
const ShipDetail: React.FC = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const api = useApi();
    const { user } = useAuth();
    const visitor = useIsVisitor();
    const replay = useReplay(visitor);
    const { setVesselId } = useChart();
    const id = Number(useParams<{ id: string }>().id);

    const given = (location.state as { vessel?: Vessel } | null)?.vessel;
    const [vessel, setVessel] = useState<Vessel | null | undefined>(given?.id === id ? given : undefined);
    const [captain, setCaptain] = useState<UserPublicDetails | null>(null);
    const [captains, setCaptains] = useState<CaptainDetails[]>([]);
    const [nearestPort, setNearestPort] = useState<Port>();
    const manages = user?.role === "ROLE_ADMIN" || user?.role === "ROLE_OWNER";

    const { modalCaptain } = useCaptainModal(captains, vessel ?? undefined, api, setCaptain);

    useEffect(() => {
        setVesselId(Number.isFinite(id) ? id : null);
    }, [id, setVesselId]);
    useEffect(() => () => setVesselId(null), [setVesselId]);

    // Ouverte depuis la carte ou par son adresse, la fiche n'a que l'identifiant du navire.
    useEffect(() => {
        let alive = true;
        const show = (v: Vessel) => {
            setVessel(v);
            setCaptain(v.users?.find((u) => u.role === "CAPTAIN") ?? null);
        };
        if (given?.id === id) show(given);
        else {
            setVessel(undefined);
            api(`/api/v1/vessels/${id}`).then((v) => alive && show(v)).catch(() => alive && setVessel(null));
        }
        return () => {
            alive = false;
        };
    }, [id, api]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (visitor) return;
        let alive = true;
        setNearestPort(undefined);
        api(`/api/v1/ports/nearest?vesselId=${id}`).then((r) => {
            const f = r?.features?.[0];
            if (!alive || !f) return;
            const [longitude, latitude] = f.geometry.coordinates;
            setNearestPort({ ...f.properties, latitude, longitude });
        }).catch((err) => toast.error(err.message || "Error while retrieving port"));
        if (manages) {
            api(`/api/v1/users/role?role=CAPTAIN`).then((c) => alive && setCaptains(c))
                .catch((err) => toast.error(err.message || "Error while retrieving captains"));
        }
        return () => {
            alive = false;
        };
    }, [id, api, visitor, manages]);

    const removeCaptain = async () => {
        if (!captain || !vessel) return;
        try {
            await api(`/api/v1/vessels/unrelate`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId: captain.id, vesselId: vessel.id }),
            });
            setCaptain(null);
            toast.success("Captain removed");
        } catch (err: any) {
            toast.error(err.message || "Error while removing captain");
        }
    };

    const back = (
        <button type="button" className="panel-back" onClick={() => navigate("/dashboard/ships/list")}>
            <ArrowLeft size={16} /> Vessels
        </button>
    );
    if (vessel === null) return <>{back}<h1>Vessel not found</h1><p>No vessel has the number {id}. Pick one on the chart or in the list.</p></>;
    if (!vessel) return <>{back}<p className="note">Loading</p></>;

    return (
        <>
            {back}
            <h1 className="vessel-name">{vessel.vesselName || "Unnamed vessel"}</h1>
            {visitor && replay && <EstimatePanel replay={replay} vesselId={id} />}
            <ShipCards vessel={vessel} />
            {!visitor && <PortCard port={nearestPort} />}
            {manages && (
                <section className="analysis">
                    <h2>Captain</h2>
                    <p>{captain ? `${captain.username}, ${captain.email}` : "No captain assigned."}</p>
                    {captain
                        ? <button type="button" className="btn btn-sm" onClick={removeCaptain}>Remove captain</button>
                        : <button type="button" className="btn btn-sm btn-primary" onClick={modalCaptain}><Plus size={16} /> Assign a captain</button>}
                </section>
            )}
        </>
    );
};

export default ShipDetail;
