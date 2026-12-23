import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { useIsVisitor } from "../../../demo/useIsVisitor";
import { typeLabel } from "../../../demo/vesselLabels";
import { useApi } from "../../../hooks/useApi";
import { ApiError } from "../../../types";
import { Vessel } from "../interfaces";
import RequestModal from "./RequestModal";
import TableFilters from "./TableFilters";
import TablePagination from "./TablePagination";
import { VesselFilters } from "./interfaces";

const PAGE_SIZE = 50;

const SORTS = [
    { value: "vesselName,asc", label: "Name" },
    { value: "length,desc", label: "Longest first" },
    { value: "baseDateTime,desc", label: "Last heard first" },
    { value: "mmsi,asc", label: "MMSI" },
];

/** Liste des navires dans un volet : une ligne par navire, son type en toutes lettres, lien vers sa fiche. */
const TableShips: React.FC = () => {
    const visitor = useIsVisitor();
    const api = useApi();
    const [data, setData] = useState<Vessel[] | null>(null);
    const [totalItems, setTotalItems] = useState(0);
    const [pageIndex, setPageIndex] = useState(0);
    const [input, setInput] = useState("");
    const [searchTerm, setSearchTerm] = useState("");
    const [filters, setFilters] = useState<VesselFilters>({});
    const [sort, setSort] = useState(SORTS[0].value);
    const [requested, setRequested] = useState<Vessel | null>(null);

    useEffect(() => {
        const handler = setTimeout(() => {
            setSearchTerm(input.trim());
            setPageIndex(0);
        }, 300);
        return () => clearTimeout(handler);
    }, [input]);

    useEffect(() => {
        let alive = true;
        const params = new URLSearchParams({ page: String(pageIndex), size: String(PAGE_SIZE), sort });
        if (searchTerm) params.set("search", searchTerm);
        for (const [key, value] of Object.entries(filters)) {
            if (value !== undefined && value !== "") params.set(key, String(value));
        }
        api(`/api/v1/vessels?${params}`)
            .then((r) => {
                if (!alive) return;
                setData(r.content ?? []);
                setTotalItems(r.page?.totalElements ?? 0);
            })
            .catch((e: ApiError) => {
                if (!alive) return;
                setData([]);
                toast.error(e.message || "The vessels could not be loaded");
            });
        return () => {
            alive = false;
        };
    }, [api, pageIndex, searchTerm, sort, filters]);

    const changeFilters = useCallback((next: VesselFilters) => {
        setFilters((old) => {
            if (JSON.stringify(old) === JSON.stringify(next)) return old;
            setPageIndex(0);
            return next;
        });
    }, []);

    return (
        <>
            <h1>Vessels</h1>
            <div className="list-controls">
                <label>
                    <span>Name or MMSI</span>
                    <input type="search" className="input input-sm w-full" value={input} onChange={(e) => setInput(e.target.value)} />
                </label>
                <label>
                    <span>Sort by</span>
                    <select className="select select-sm w-full" value={sort} onChange={(e) => { setSort(e.target.value); setPageIndex(0); }}>
                        {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                </label>
            </div>
            <TableFilters filters={filters} onFiltersChange={changeFilters} onReset={() => changeFilters({})} />

            <p className="note" role="status">
                {data === null ? "Loading" : `${totalItems.toLocaleString("en-US")} ${totalItems === 1 ? "vessel" : "vessels"}`}
            </p>
            {data?.length === 0 && <p>No vessel matches. Check the spelling, or reset the filters.</p>}
            <ul className="ships">
                {data?.map((v) => (
                    <li key={v.id}>
                        <Link to={`/dashboard/ships/details/${v.id}`} state={{ vessel: v }}>
                            <strong>{v.vesselName || "Unnamed vessel"}</strong>
                            <span>{typeLabel(v.vesselTypeName)}{v.length ? `, ${v.length} m` : ""}</span>
                            <span className="ships-flag">{v.country ?? "Flag unknown"}</span>
                        </Link>
                        {!visitor && !v.locked && (
                            <button type="button" className="btn btn-xs" onClick={() => setRequested(v)}>Request ownership</button>
                        )}
                    </li>
                ))}
            </ul>
            {totalItems > PAGE_SIZE && (
                <TablePagination pageIndex={pageIndex} totalItems={totalItems} pageSize={PAGE_SIZE} setPageIndex={setPageIndex} />
            )}
            {requested && <RequestModal vessel={requested} onClose={() => setRequested(null)} />}
        </>
    );
};

export default TableShips;
