import { useAuth } from "../context/AuthContext";
import { isVisitor } from "./visitor";

/** Vrai quand la session en cours est celle d'un visiteur (données de démonstration, lecture seule). */
export function useIsVisitor(): boolean {
    const { isAuthenticated } = useAuth();
    return isAuthenticated && isVisitor();
}
