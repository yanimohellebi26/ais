import { CHART_STYLE, INK, MAGENTA } from "../../../chart/chartStyle";

/** Petites cartes intégrées à un formulaire : même fond marin que la carte principale. */
export const MAP_STYLE = CHART_STYLE;

export const CLUSTER_CONFIG = {
    RADIUS: 50,
    MAX_ZOOM_NORMAL: 6,
    MAX_ZOOM_RADIUS: 2
} as const;

export const VESSEL_COLORS = {
    SELECTED: MAGENTA,
    CLICKED_POSITION: "#FFFFFF",
    NORMAL: INK,
    RADIUS_CIRCLE: MAGENTA
} as const;

export const PORT_COLORS = {
    NORMAL: "#1F5A73"
} as const;

export const DEFAULT_VIEW_STATE_PREVIEW = {
    longitude: -95,
    latitude: 36,
    zoom: 2
} as const;
