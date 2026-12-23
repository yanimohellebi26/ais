/**
 * Erreur médiane de l'estimation à vitesse et cap constants sur toute la journée de démonstration.
 * Usage, depuis frontend/ : node --experimental-strip-types scripts/estimate-stats.mjs
 * Écrit src/replay/estimate-stats.json, affiché dans la fiche navire ; estimate.test.ts le recalcule.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { sampleStats } from "../src/replay/estimate.ts";
import { decodeReplay } from "../src/replay/tracks.ts";

const replay = decodeReplay(JSON.parse(readFileSync("public/demo/replay.json", "utf8")));
const stats = sampleStats(replay.tracks);
writeFileSync("src/replay/estimate-stats.json", JSON.stringify(stats, null, 2) + "\n");
console.log(stats);
