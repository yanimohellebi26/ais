import React from "react";
import { formatPosition } from "../../../../chart/graticule";
import { Port } from "../../interfaces";

const PortCard: React.FC<{ port: Port | undefined }> = ({ port }) => (
    <section className="analysis">
        <h2>Nearest port</h2>
        {port ? (
            <p>
                {port.name} ({port.code}), {port.country}
                <br />{(port.distance / 1852).toFixed(1)} nautical miles away
                <br />{formatPosition(port.latitude, port.longitude)}
            </p>
        ) : <p>No port found near the last position.</p>}
    </section>
);

export default PortCard;
