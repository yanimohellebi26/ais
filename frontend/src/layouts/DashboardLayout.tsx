import React, { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMap } from "@vis.gl/react-maplibre";
import { Menu, X } from "lucide-react";
import ChartMap from "../chart/ChartMap";
import { ChartProvider, useChart } from "../chart/ChartContext";
import ChartLegend from "../chart/ChartLegend";
import { menuItems, type Role } from "../configs/sidebarConfig";
import { useAuth } from "../context/AuthContext";
import { DemoBanner } from "../demo/DemoBanner";
import { useIsVisitor } from "../demo/useIsVisitor";
import { useLastVisitedRoute } from "../hooks/useLastVisitedRoute";
import ConnectedLayers from "../pages/Map/components/ConnectedLayers";
import PortRoutesLayer from "../pages/Map/layers/PortRoutesLayer";
import TrafficDensityLayer from "../pages/Map/layers/TrafficDensityLayer";
import ReplayLayer from "../replay/ReplayLayer";
import TimeScale from "../replay/TimeScale";
import { player } from "../replay/player";
import { prefersReducedMotion, useReplay } from "../replay/useReplay";

/** Pages de gestion (tableaux larges) : le volet prend presque toute la carte. */
const WIDE = /^\/dashboard\/(etl|admin|ships\/my-ships)/;

/**
 * À l'ouverture d'un volet, la carte glisse de la moitié de la place qu'il prend, puis revient à la fermeture :
 * le centre de ce que l'on regardait reste visible. La fiche d'un navire cadre ensuite la carte elle-même.
 */
const PanelShift: React.FC<{ open: boolean }> = ({ open }) => {
    const { current } = useMap();
    useEffect(() => {
        const map = current?.getMap();
        const panel = document.querySelector<HTMLElement>(".panel");
        if (!open || !map || !panel) return;
        const beside = window.innerWidth >= 900;
        const shift: [number, number] = beside ? [panel.offsetWidth / 2, 0] : [0, panel.offsetHeight / 2];
        const duration = prefersReducedMotion() ? 0 : 400;
        map.panBy(shift, { duration });
        return () => {
            // La carte a pu être démontée avec le volet.
            if (map.style) map.panBy([-shift[0], -shift[1]], { duration });
        };
    }, [open, current]);
    return null;
};

/**
 * Tout le tableau de bord tient sur la carte : elle reste affichée, et chaque page s'ouvre dans un volet
 * attaché à son bord. Visiteur : relecture de la journée embarquée. Compte : positions lues dans la base.
 */
const Shell: React.FC = () => {
    const visitor = useIsVisitor();
    const { user, logout } = useAuth();
    const { overlay, vesselId } = useChart();
    const replay = useReplay(visitor);
    const location = useLocation();
    const navigate = useNavigate();
    const [menuOpen, setMenuOpen] = useState(false);
    const panelRef = useRef<HTMLElement>(null);
    useLastVisitedRoute();

    const path = location.pathname.replace(/\/+$/, "");
    // Pour un visiteur, la carte seule suffit ; avec un compte, son volet porte les filtres.
    const onMap = path === "/dashboard/map";
    const hasPanel = !(onMap && visitor);
    const [filtersOpen, setFiltersOpen] = useState(() => window.innerWidth >= 900);
    const wide = !visitor && WIDE.test(path);
    const panelOpen = hasPanel && (!onMap || filtersOpen);

    useEffect(() => {
        setMenuOpen(false);
        panelRef.current?.scrollTo({ top: 0 });
    }, [path]);

    // La journée se joue à l'ouverture de la carte, sauf si le visiteur préfère moins d'animations.
    useEffect(() => {
        if (visitor && replay && onMap && !prefersReducedMotion()) player.play();
        return player.pause;
    }, [visitor, replay]); // eslint-disable-line react-hooks/exhaustive-deps

    const openVessel = useCallback((id: number) => {
        player.pause();
        navigate(`/dashboard/ships/details/${id}`);
    }, [navigate]);

    const allowed = (roles?: Role[]) => !roles?.length || roles.includes(user.role as Role);
    const links = menuItems.filter((i) => allowed(i.roles)).flatMap((item) => {
        const children = (item.children ?? []).filter((c) => allowed(c.roles));
        return children.length ? children : [item];
    });

    const closePanel = () => {
        if (onMap) setFiltersOpen(false);
        else navigate("/dashboard/map");
    };

    return (
        <div className={`shell${panelOpen ? " has-panel" : ""}${panelOpen && wide ? " is-wide" : ""}`}>
            <div className="shell-chart">
                <ChartMap>
                    <PanelShift open={panelOpen && !wide} />
                    {overlay?.kind === "density" && <TrafficDensityLayer filters={overlay.filters} gridSize={overlay.gridSize} />}
                    {overlay?.kind === "routes" && <PortRoutesLayer filters={overlay.filters} />}
                    {visitor
                        ? replay && !overlay && <ReplayLayer replay={replay} selectedId={vesselId} onSelect={openVessel} />
                        : !overlay && <ConnectedLayers />}
                </ChartMap>

                <header className="cartouche">
                    <div className="cartouche-title">
                        <NavLink to="/">Sea Sight</NavLink>
                        <button
                            type="button" className="menu-toggle" aria-expanded={menuOpen} aria-controls="main-menu"
                            onClick={() => setMenuOpen((o) => !o)}
                        >
                            {menuOpen ? <X size={18} /> : <Menu size={18} />} Menu
                        </button>
                    </div>
                    <div id="main-menu" className={`cartouche-menu${menuOpen ? " is-open" : ""}`}>
                        <nav aria-label="Main">
                            {links.map((l) => (
                                <NavLink key={l.path} to={l.path!} onClick={() => setMenuOpen(false)}>{l.label}</NavLink>
                            ))}
                        </nav>
                        {visitor
                            ? <DemoBanner />
                            : (
                                <p className="cartouche-account">
                                    <NavLink to="/dashboard" end>Account</NavLink>
                                    <button type="button" className="link" onClick={logout}>Log out</button>
                                </p>
                            )}
                    </div>
                </header>

                <ChartLegend visitor={visitor} />

                {onMap && !visitor && !filtersOpen && (
                    <button type="button" className="btn btn-sm open-filters" onClick={() => setFiltersOpen(true)}>Filters</button>
                )}
                {hasPanel && (
                    <main className="panel" ref={panelRef} hidden={!panelOpen}>
                        <button type="button" className="panel-close" onClick={closePanel} aria-label="Close and go back to the chart">
                            <X size={20} />
                        </button>
                        <Outlet />
                    </main>
                )}
            </div>
            {visitor && <TimeScale replay={replay} />}
        </div>
    );
};

const DashboardLayout: React.FC = () => (
    <ChartProvider>
        <Shell />
    </ChartProvider>
);

export default DashboardLayout;
