import React, { useEffect, useRef } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import { formatDegrees, stepMinutes } from "./graticule";

/** Largeur du cadre gradué, en pixels ; index.css réserve la même place (--frame). */
export const FRAME = 22;

/**
 * Cadre de la carte : latitude à gauche et à droite, longitude en haut, en segments noirs et blancs
 * alternés. Il se redessine avec la carte et sert de règle (1′ de latitude = 1 mille marin).
 */
const ChartFrame: React.FC<{ map: MapLibreMap | null }> = ({ map: m }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!m || !canvas) return;
        const parent = canvas.parentElement!;

        const draw = () => {
            const w = parent.clientWidth, h = parent.clientHeight;
            const ratio = window.devicePixelRatio || 1;
            if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
                canvas.width = Math.round(w * ratio);
                canvas.height = Math.round(h * ratio);
            }
            const c = canvas.getContext("2d");
            if (!c) return;
            c.setTransform(ratio, 0, 0, ratio, 0, 0);
            c.clearRect(0, 0, w, h);
            const right = w - FRAME;

            c.fillStyle = "#fff";
            c.fillRect(0, 0, FRAME, h);
            c.fillRect(right, 0, FRAME, h);
            c.fillRect(0, 0, w, FRAME);

            // Échelle : une bande de 5 px collée à la carte, les nombres dans la marge.
            const band = 5;
            const bounds = m.getBounds();
            const mapH = h - FRAME, mapW = right - FRAME;
            const y = (lat: number) => FRAME + m.project([m.getCenter().lng, lat]).y;
            const x = (lon: number) => FRAME + m.project([lon, m.getCenter().lat]).x;
            c.font = '600 10px "Cabin Variable", sans-serif';
            c.textBaseline = "middle";
            c.textAlign = "center";

            const south = bounds.getSouth(), north = bounds.getNorth();
            const latStep = stepMinutes(mapH / (north - south), 26);
            c.save();
            c.beginPath();
            c.rect(0, FRAME, w, mapH);
            c.clip();
            for (let k = Math.floor((south * 60) / latStep); k * latStep < north * 60; k++) {
                const y0 = y(((k + 1) * latStep) / 60), y1 = y((k * latStep) / 60);
                c.fillStyle = k % 2 === 0 ? "#000" : "#fff";
                c.fillRect(FRAME - band, y0, band, y1 - y0);
                c.fillRect(right, y0, band, y1 - y0);
                if (k % 2 === 0) {
                    const label = formatDegrees(k * latStep, "N", "S");
                    c.fillStyle = "#000";
                    for (const cx of [(FRAME - band) / 2, right + band + (FRAME - band) / 2]) {
                        c.save();
                        c.translate(cx, y1);
                        c.rotate(-Math.PI / 2);
                        c.fillText(label, 0, 0.5);
                        c.restore();
                    }
                }
            }
            c.restore();

            const west = bounds.getWest(), east = bounds.getEast();
            const lonStep = stepMinutes(mapW / (east - west), 34);
            c.save();
            c.beginPath();
            c.rect(FRAME, 0, mapW, FRAME);
            c.clip();
            for (let k = Math.floor((west * 60) / lonStep); k * lonStep < east * 60; k++) {
                const x0 = x((k * lonStep) / 60), x1 = x(((k + 1) * lonStep) / 60);
                c.fillStyle = k % 2 === 0 ? "#000" : "#fff";
                c.fillRect(x0, FRAME - band, x1 - x0, band);
                if (k % 2 === 0) {
                    c.fillStyle = "#000";
                    c.fillText(formatDegrees(k * lonStep, "E", "W"), x0, (FRAME - band) / 2 + 0.5);
                }
            }
            c.restore();

            c.strokeStyle = "#000";
            c.lineWidth = 1;
            c.beginPath();
            for (const d of [FRAME - 0.5, FRAME - band - 0.5]) {
                c.moveTo(d, h);
                c.lineTo(d, d);
                c.lineTo(w - d, d);
                c.lineTo(w - d, h);
            }
            c.stroke();
        };

        draw();
        document.fonts?.ready.then(draw);
        m.on("move", draw);
        const observer = new ResizeObserver(draw);
        observer.observe(parent);
        return () => {
            m.off("move", draw);
            observer.disconnect();
        };
    }, [m]);

    return <canvas ref={canvasRef} aria-hidden="true" className="chart-frame" />;
};

export default ChartFrame;
