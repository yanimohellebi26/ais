import React, { useEffect } from "react";
import ChartMap from "../../chart/ChartMap";
import ReplayLayer from "../../replay/ReplayLayer";
import TimeScale from "../../replay/TimeScale";
import { player } from "../../replay/player";
import { prefersReducedMotion, useReplay } from "../../replay/useReplay";

/** Carte de l'accueil : la journée s'y joue toute seule, l'échelle des heures reste utilisable. */
const HomeChart: React.FC = () => {
    const replay = useReplay();
    useEffect(() => {
        if (replay && !prefersReducedMotion()) player.play();
        return player.pause;
    }, [replay]);
    return (
        <>
            <div className="shell-chart">
                <ChartMap interactive={false}>{replay && <ReplayLayer replay={replay} />}</ChartMap>
            </div>
            <TimeScale replay={replay} />
        </>
    );
};

export default HomeChart;
