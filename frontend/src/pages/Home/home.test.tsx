// @vitest-environment jsdom
/** L'accueil ne promet que ce que l'application fait, et dit d'où viennent les données. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../../context/AuthContext";
import Home from "./Home";

// jsdom n'a pas WebGL : la carte est vérifiée dans un navigateur, ici on lit les textes.
vi.mock("./HomeChart", () => ({ default: () => null }));

afterEach(cleanup);

const homeText = () =>
    render(<AuthProvider><MemoryRouter><Home /></MemoryRouter></AuthProvider>).container.textContent ?? "";

it("ne promet ni temps réel, ni optimisation de route, ni suivi des coûts", () => {
    const text = homeText();
    expect(text).not.toMatch(/real-time|live AIS|optimi[sz]|navigate routes|track costs|AIS Tracker|\.\.\./i);
    expect(text).toContain("Sea Sight");
});

it("indique la source et la date de l'échantillon embarqué", () => {
    const { meta } = JSON.parse(readFileSync(join(process.cwd(), "public/demo/ais-demo.json"), "utf8"));
    expect(meta.source).toContain("2023-01-04");
    const text = homeText().replace(/\s+/g, " ");
    expect(text).toContain("NOAA");
    expect(text).toContain("January 4, 2023");
});
