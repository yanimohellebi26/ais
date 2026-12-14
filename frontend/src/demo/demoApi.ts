import type { ApiError } from "../types";
import { buildDataset, type DemoBundle, type DemoDataset } from "./dataset";
import { handleDemoRequest } from "./engine";

/** Build de démonstration : `npm run build:demo` (VITE_DEMO=true), sans backend. */
export const IS_DEMO = import.meta.env.VITE_DEMO === "true";

let datasetPromise: Promise<DemoDataset> | null = null;

export function loadDemoDataset(): Promise<DemoDataset> {
    if (!datasetPromise) {
        datasetPromise = fetch(`${import.meta.env.BASE_URL}demo/ais-demo.json`)
            .then((r) => {
                if (!r.ok) throw new Error(`Demo dataset unavailable (${r.status})`);
                return r.json() as Promise<DemoBundle>;
            })
            .then(buildDataset)
            .catch((e) => {
                datasetPromise = null;
                throw e;
            });
    }
    return datasetPromise;
}

/** Remplace fetch() vers l'API Spring Boot : mêmes chemins, mêmes formes de réponse. */
export async function demoFetch(
    endpoint: string,
    options: { method?: string; body?: unknown; responseType?: string } = {},
): Promise<unknown> {
    const ds = await loadDemoDataset();
    let body = options.body;
    if (typeof body === "string") {
        try {
            body = JSON.parse(body);
        } catch {
            /* corps non JSON (fichier) : ignoré, l'écriture est refusée */
        }
    }
    const res = handleDemoRequest(ds, options.method ?? "GET", endpoint, body);
    if (res.status >= 400) {
        const d = res.data as { message: string; path: string; timestamp: string };
        const err: ApiError = {
            name: "ApiError",
            message: d.message,
            statusCode: res.status,
            path: d.path,
            timestamp: d.timestamp,
        };
        throw err;
    }
    return res.data;
}

function b64url(obj: unknown): string {
    return btoa(JSON.stringify(obj)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** Jeton non signé, lu seulement par jwtDecode côté client : rôle MARITIME_EXPERT, valable 7 jours. */
export function makeDemoToken(userId: number): string {
    const now = Math.floor(Date.now() / 1000);
    return [
        b64url({ alg: "none", typ: "JWT" }),
        b64url({ sub: "demo@example.com", role: "ROLE_MARITIME_EXPERT", id: userId, iat: now, exp: now + 7 * 86400 }),
        "demo",
    ].join(".");
}

export async function demoLogin(login: (token: string) => void): Promise<void> {
    const ds = await loadDemoDataset();
    login(makeDemoToken(ds.user.id));
}
