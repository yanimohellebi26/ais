import React, { useEffect, useState, useMemo } from "react";
import {useLocation} from "react-router-dom";
import { useVesselTypeStats } from "../../../hooks/useVesselTypeStats";
import { VesselTypeStat } from "../../../hooks/useVesselTypeStats";
import {
    Chart as ChartJS,
    LinearScale,
    Title,
    Tooltip,
    Legend,
    RadialLinearScale,
    PointElement,
    LineElement,
    ChartOptions,
    TooltipItem
} from "chart.js";
import { Radar, Scatter } from "react-chartjs-2";
import {AnalyticsFilters} from "./interfaces";
import { typeLabel } from "../../../demo/vesselLabels";
import AnalyticsHeading from "./AnalyticsHeading";
import BarRows from "./BarRows";
import { BAR, BAR_SOFT, GRID, SERIES } from "./chartTheme";

ChartJS.register(LinearScale, Title, Tooltip, Legend, RadialLinearScale, PointElement, LineElement);

interface Props {
    filters?: AnalyticsFilters;
}


type Metric = "trajectory" | "distance" | "speed" | "avgDistance" | "totalDuration" | "avgDuration" | "efficiency";
type ChartType = "bar" | "radar" | "scatter";

const CHART_LABELS: Record<ChartType, string> = {
    bar: "Ranking",
    scatter: "Distance and speed",
    radar: "Profile",
};

const METRIC_LABELS: Record<Metric, string> = {
    trajectory: "Number of trajectories",
    distance: "Total distance (km)",
    speed: "Average speed (km/h)",
    avgDistance: "Average distance (km)",
    totalDuration: "Total duration (h)",
    avgDuration: "Average duration (h)",
    efficiency: "Distance per hour (km/h)",
};

const METRIC_ACCESSORS: Record<Metric, (d: VesselTypeStat ) => number> = {
    trajectory: d => d.trajectoryCount,
    distance: d => d.totalDistanceKm,
    speed: d => d.avgSpeedKmh,
    avgDistance: d => d.avgDistanceKm,
    totalDuration: d => d.totalDurationHours,
    avgDuration: d => d.avgDurationHours,
    efficiency: d => d.efficiencyKmh,
};

const RADAR_COLORS = SERIES.map((border) => ({ border, background: `${border}14` }));

const VesselTypeStatisticsModule: React.FC<Props> = ({ filters }) => {
    const location = useLocation();

    const initialFilters: AnalyticsFilters = useMemo( () =>
        filters || (location.state as any)?.filters || {},
        [filters, location.state]
    );

    const [metric, setMetric] = useState<Metric>("efficiency");
    const [chartType, setChartType] = useState<ChartType>("bar");
    const [topN, setTopN] = useState(10);
    const isSliderDisabled = chartType === "radar";

    useEffect(() => {
        if (chartType !== "bar") {
            setMetric("efficiency");
            if (chartType === "radar") setTopN(5);
            else { setTopN(10); }
        }
    }, [chartType]);

    const { data, loading } = useVesselTypeStats({ filters: initialFilters, topN });

    const metricData = useMemo(() => {
        if (!data) return [];
        return [...data].sort((a, b) => METRIC_ACCESSORS[metric](b) - METRIC_ACCESSORS[metric](a));
    }, [data, metric]);

    const maxTrajectories = useMemo(
        () => Math.max(...metricData.map(d => d.trajectoryCount), 1),
        [metricData]
    );

    const normalizedRadarData = useMemo(() => {
        if (metricData.length === 0) return [];

        const fields: (keyof VesselTypeStat)[] = [
            "trajectoryCount",
            "totalDistanceKm",
            "avgSpeedKmh",
            "avgDistanceKm",
            "totalDurationHours",
            "avgDurationHours",
            "efficiencyKmh",
        ];
        const n = metricData.length;
        const ranks: Record<string, number[]> = {};

        fields.forEach((f) => {
            const indexed = metricData.map((d, idx) => ({
                value: d[f] as number,
                index: idx,
            }));
            indexed.sort((a, b) => a.value - b.value);
            const ranksArray = new Array(n);

            let i = 0;
            while (i < indexed.length) {
                let j = i;
                while (
                    j < indexed.length &&
                    indexed[j].value === indexed[i].value
                    ) {
                    j++;
                }
                const avgRank = (i + j - 1) / 2;
                for (let k = i; k < j; k++) {
                    ranksArray[indexed[k].index] = avgRank;
                }
                i = j;
            }
            ranks[f] = ranksArray;
        });

        return metricData.slice(0, 5).map((_, idx) =>
            fields.map((f) => {
                const rank = ranks[f][idx];
                return n > 1 ? rank / (n - 1) : 1;
            })
        );
    }, [metricData]);

    const backgroundColors = metricData.map((_, index) =>
        index === 0 ? BAR : BAR_SOFT
    );

    const radarData = {
        labels: [
            "Trajectories",
            "Total km",
            "Speed",
            "Average km",
            "Total hours",
            "Average hours",
            "Km per hour",
        ],

        datasets: metricData.slice(0, 5).map((d, idx) => ({
            label: typeLabel(d.vesselTypeDescription),
            data: normalizedRadarData[idx],
            backgroundColor: RADAR_COLORS[idx].background,
            borderColor:  RADAR_COLORS[idx].border,
            borderWidth: idx === 0 ? 2 : 1.5,
        })),
    };

    const radarOptions: ChartOptions<"radar"> = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: {
                position: "top",
            },
            tooltip: {
                callbacks: {
                    label: (ctx: TooltipItem<"radar">) => {
                        const vessel = metricData[ctx.datasetIndex];
                        if (!vessel) return "";

                        const realValues = [
                            `Trajectories: ${vessel.trajectoryCount}`,
                            `Total Distance: ${vessel.totalDistanceKm} km`,
                            `Average speed: ${vessel.avgSpeedKmh} km/h`,
                            `Average distance: ${vessel.avgDistanceKm} km`,
                            `Total Duration: ${vessel.totalDurationHours} h`,
                            `Average duration: ${vessel.avgDurationHours} h`,
                            `Distance per hour: ${vessel.efficiencyKmh} km/h`,
                        ];

                        return realValues[ctx.dataIndex] ?? "";
                    },
                },
            },
        },
        scales: {
            r: {
                beginAtZero: true,
                min: 0,
                max: 1,
                ticks: {
                    display: false,
                },
                pointLabels: {
                    font: {size: 11},
                },
            },
        },
    };

    const scatterData = {
        datasets: [{
            label: "Vessel Types",
            data: metricData.map(d => ({
                x: d.totalDistanceKm,
                y: d.efficiencyKmh,
            })),

            backgroundColor: backgroundColors,
            borderWidth: metricData.map((_, i) => (i === 0 ? 2 : 1)),
            borderColor: "#000000",
            pointRadius: metricData.map(d =>
                6 + (d.trajectoryCount / maxTrajectories) * 18
            ),
            pointHoverRadius: metricData.map(d =>
                8 + (d.trajectoryCount / maxTrajectories) * 18
            ),
        }],
    };

    const scatterOptions: ChartOptions<"scatter"> = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: {
                display: false,
            },
            tooltip: {
                callbacks: {
                    label: (ctx: TooltipItem<"scatter">) => {
                        const d = metricData[ctx.dataIndex];
                        return [
                            d.vesselTypeDescription,
                            `Distance: ${d.totalDistanceKm} km`,
                            `Distance per hour: ${d.efficiencyKmh} km/h`,
                            `Trajectories: ${d.trajectoryCount}`,
                        ];
                    },
                },
            },
        },
        scales: {
            x: {
                title: {
                    display: true,
                    text: "Total distance (km)",
                },
                grid: { color: GRID },
            },
            y: {
                title: {
                    display: true,
                    text: "Distance per hour (km/h)",
                },
                grid: { color: GRID },
            },
        },
    };

    return (
        <>
            <AnalyticsHeading title="Vessel types" filters={initialFilters} />

            <div className="flex gap-2 mt-4">
                {(["bar", "radar", "scatter"] as ChartType[]).map((type) => (
                    <button
                        key={type}
                        className={`btn btn-sm ${chartType === type ? "btn-primary" : "btn-outline"}`}
                        onClick={() => setChartType(type)}
                    >
                        {CHART_LABELS[type]}
                    </button>
                ))}
            </div>

            {chartType === "bar" && (
                <label className="block mt-4">
                    <span className="block mb-1">Rank by</span>
                    <select className="select select-sm w-full" value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
                        {(Object.keys(METRIC_LABELS) as Metric[]).map((m) => <option key={m} value={m}>{METRIC_LABELS[m]}</option>)}
                    </select>
                </label>
            )}

            <div className="mt-4 mb-4">
                <label className="label">
                    <span className="label-text font-medium">Types shown</span>
                </label>
                <input
                    type="range"
                    min={5}
                    max={20}
                    step={5}
                    value={topN}
                    disabled={isSliderDisabled}
                    className={`range range-sm ${isSliderDisabled ? "range-ghost opacity-40 cursor-not-allowed" : "w-full"}`}
                    onChange={(e) => !isSliderDisabled && setTopN(Number(e.target.value))}
                />
                <div className="text-right">
                    {isSliderDisabled
                        ? "Always the top 5 in this view"
                        : `Top ${topN}`
                    }
                </div>
            </div>

            {loading && (
                <div className="mt-6 text-center">
                    <span className="loading loading-spinner loading-lg"></span>
                </div>
            )}
            {!loading && metricData.length === 0 && (
                <div className="mt-6 text-center ">
                    No data available for the selected filters.
                </div>
            )}

            {!loading && metricData.length > 0 && chartType === "bar" && (
                <BarRows
                    rows={metricData.map((d) => ({
                        key: d.vesselTypeDescription,
                        label: typeLabel(d.vesselTypeDescription),
                        value: METRIC_ACCESSORS[metric](d),
                        text: METRIC_ACCESSORS[metric](d).toLocaleString("en-US", { maximumFractionDigits: 1 }),
                    }))}
                />
            )}
            {!loading && metricData.length > 0 && chartType !== "bar" && (
                <div className="h-[400px]">
                    {chartType === "radar" && <Radar data={radarData} options={radarOptions} />}
                    {chartType === "scatter" && <Scatter data={scatterData} options={scatterOptions} />}
                </div>
            )}
        </>
    );
};

export default VesselTypeStatisticsModule;