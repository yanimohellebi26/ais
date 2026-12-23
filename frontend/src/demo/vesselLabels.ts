/** Type de navire en clair. Les libellés de la norme AIS sont longs : « Tanker, all ships of this type ». */
export function typeLabel(name: string | null | undefined): string {
    if (!name || name === "-" || /^not available/i.test(name)) return "Type not given";
    return name.replace(/, (all ships of this type|no additional information)$/i, "");
}
