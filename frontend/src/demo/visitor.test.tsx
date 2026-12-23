// @vitest-environment jsdom
/**
 * Parcours visiteur dans le build normal (avec backend configuré) : entrée sans compte, données de
 * démonstration servies sans aucun appel au backend, écriture refusée, bandeau, sortie.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useEffect, useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const BACKEND = "http://backend.invalid";
// Sous jsdom, import.meta.url n'est pas une URL file: ; vitest tourne depuis frontend/.
const bundle = JSON.parse(readFileSync(join(process.cwd(), "public/demo/ais-demo.json"), "utf8"));
const requested: string[] = [];

type Modules = {
    AuthProvider: typeof import("../context/AuthContext").AuthProvider;
    Login: typeof import("../pages/Authentication/Login").default;
    DemoBanner: typeof import("./DemoBanner").DemoBanner;
    VisitorExit: typeof import("./DemoBanner").VisitorExit;
    ProtectedRoute: typeof import("../components/ProtectedRoute").ProtectedRoute;
    useApi: typeof import("../hooks/useApi").useApi;
};
let m: Modules;

beforeAll(async () => {
    // useApi lit l'URL du backend au chargement du module : l'environnement est posé avant l'import.
    vi.stubEnv("VITE_API_URL", BACKEND);
    m = {
        AuthProvider: (await import("../context/AuthContext")).AuthProvider,
        Login: (await import("../pages/Authentication/Login")).default,
        DemoBanner: (await import("./DemoBanner")).DemoBanner,
        VisitorExit: (await import("./DemoBanner")).VisitorExit,
        ProtectedRoute: (await import("../components/ProtectedRoute")).ProtectedRoute,
        useApi: (await import("../hooks/useApi")).useApi,
    };
});

beforeEach(() => {
    localStorage.clear();
    requested.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requested.push(url);
        if (url.endsWith("demo/ais-demo.json")) return { ok: true, status: 200, json: async () => bundle };
        throw new Error(`network call refused in test: ${url}`);
    }));
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

/** Page témoin du tableau de bord : une lecture et une tentative d'écriture via useApi. */
function DashboardProbe() {
    const api = m.useApi();
    const [total, setTotal] = useState<number | null>(null);
    const [write, setWrite] = useState<string>("pending");
    useEffect(() => {
        api<{ page: { totalElements: number } }>("/api/v1/vessels?page=0&size=1&sort=id,asc")
            .then((r) => setTotal(r.page.totalElements));
        api("/api/v1/vessels", { method: "POST", body: JSON.stringify({ mmsi: "123456789" }) })
            .then(() => setWrite("accepted"))
            .catch((e: { statusCode?: number }) => setWrite(`refused ${e.statusCode}`));
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return (
        <div>
            <p>{total === null ? "loading" : `${total} vessels`}</p>
            <p>write {write}</p>
        </div>
    );
}

function renderApp(path: string) {
    const { AuthProvider, Login, DemoBanner, VisitorExit, ProtectedRoute } = m;
    return render(
        <AuthProvider>
            <MemoryRouter initialEntries={[path]}>
                <VisitorExit />
                <DemoBanner />
                <Routes>
                    <Route path="/" element={<p>home page</p>} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<p>register page</p>} />
                    <Route path="/dashboard/map" element={<ProtectedRoute><DashboardProbe /></ProtectedRoute>} />
                </Routes>
            </MemoryRouter>
        </AuthProvider>,
    );
}

async function enterAsVisitor() {
    renderApp("/login");
    fireEvent.click(screen.getByRole("button", { name: "Explore as a visitor" }));
    await screen.findByText("1998 vessels");
}

describe("mode visiteur", () => {
    it("ouvre le tableau de bord sans compte, sur les données de démonstration, sans appeler le backend", async () => {
        await enterAsVisitor();
        expect(localStorage.getItem("seasight.visitor")).toBe("1");
        expect(localStorage.getItem("token")).toBeTruthy();
        expect(await screen.findByText("write refused 403")).toBeTruthy();
        expect(requested.every((u) => u.endsWith("demo/ais-demo.json"))).toBe(true);
        expect(requested.some((u) => u.startsWith(BACKEND))).toBe(false);
    });

    it("affiche le bandeau avec « Create an account » et « Quit »", async () => {
        await enterAsVisitor();
        const banner = screen.getByRole("status", { name: "Visitor mode" });
        expect(banner.textContent).toContain("Visitor mode");
        expect(screen.getByRole("button", { name: "Create an account" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Quit" })).toBeTruthy();
    });

    it("« Quit » ferme la session visiteur et revient à l'accueil", async () => {
        await enterAsVisitor();
        fireEvent.click(screen.getByRole("button", { name: "Quit" }));
        await screen.findByText("home page");
        expect(screen.queryByRole("status", { name: "Visitor mode" })).toBeNull();
        expect(localStorage.getItem("seasight.visitor")).toBeNull();
        expect(localStorage.getItem("token")).toBeNull();
    });

    it("« Create an account » quitte le mode visiteur et ouvre l'inscription", async () => {
        await enterAsVisitor();
        fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
        await screen.findByText("register page");
        expect(localStorage.getItem("seasight.visitor")).toBeNull();
    });

    it("une vraie connexion part vers le backend, même après une visite", async () => {
        localStorage.setItem("seasight.visitor", "1"); // drapeau resté sans jeton
        renderApp("/login");
        fireEvent.change(screen.getByPlaceholderText("Enter your mail"), { target: { value: "a@b.c" } });
        fireEvent.change(screen.getByPlaceholderText("Enter your password"), { target: { value: "x" } });
        fireEvent.click(screen.getByRole("button", { name: "Sign In" }));
        await waitFor(() => expect(requested).toContain(`${BACKEND}/api/v1/auth/login`));
        expect(localStorage.getItem("seasight.visitor")).toBeNull();
    });
});
