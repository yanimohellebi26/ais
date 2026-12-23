/** Graphiques Chart.js à l'encre : mêmes noirs et bleu d'eau que la carte. */
import { Chart as ChartJS } from "chart.js";

export const BAR = "#1F5A73";
export const BAR_SOFT = "#BFDDEA";
export const GRID = "rgba(0,0,0,0.12)";

/** Séries du radar : distinctes par la teinte et par la clarté. */
export const SERIES = ["#000000", "#1F5A73", "#8A6D1B", "#5E97AE", "#7A7A7A"];

ChartJS.defaults.font.family = '"Cabin Variable", sans-serif';
ChartJS.defaults.font.size = 12;
ChartJS.defaults.color = "#000000";
