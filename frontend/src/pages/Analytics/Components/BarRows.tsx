import React from "react";

/** Barres horizontales : le nom au-dessus, la valeur au bout. Lisible dans un volet étroit. */
const BarRows: React.FC<{ rows: { key: string; label: string; value: number; text: string }[] }> = ({ rows }) => {
    const max = Math.max(...rows.map((r) => r.value), 1);
    return (
        <ul className="bars">
            {rows.map((r) => (
                <li key={r.key}>
                    <span className="bars-label">{r.label}</span>
                    <span className="bars-value">{r.text}</span>
                    <i style={{ width: `${(r.value / max) * 100}%` }} />
                </li>
            ))}
        </ul>
    );
};

export default BarRows;
