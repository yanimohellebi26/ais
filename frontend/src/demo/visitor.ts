/**
 * Mode visiteur : l'application s'explore sans compte, sur l'échantillon NOAA embarqué.
 * Les appels à l'API sont alors calculés dans le navigateur (demoFetch) : rien n'est lu ni écrit
 * dans la vraie base, et aucun mot de passe partagé n'existe (jeton local non signé).
 */
import { IS_DEMO, loadDemoDataset, makeDemoToken } from "./demoApi";

const VISITOR_KEY = "seasight.visitor";

/** Vrai dans le build hors ligne, ou quand le visiteur a choisi « Explore as a visitor ». */
export function isVisitor(): boolean {
    if (IS_DEMO) return true;
    try {
        return localStorage.getItem(VISITOR_KEY) === "1";
    } catch {
        return false;
    }
}

export async function enterVisitorMode(login: (token: string) => void): Promise<void> {
    const ds = await loadDemoDataset();
    localStorage.setItem(VISITOR_KEY, "1");
    login(makeDemoToken(ds.user.id));
}

export function clearVisitorMode(): void {
    try {
        localStorage.removeItem(VISITOR_KEY);
    } catch {
        /* stockage indisponible : rien à effacer */
    }
}
