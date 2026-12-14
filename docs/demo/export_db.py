"""Exporte de la base de démo (compose.demo.yml) les données brutes utilisées par la démo hors ligne.

Exécuté dans l'image ETL, sur le réseau de la stack (voir README.md) :
  python /scripts/export_db.py /out/db_export.json
"""
import json
import os
import sys

from sqlalchemy import create_engine, text

url = "postgresql+psycopg://{u}:{p}@{h}:{port}/{db}".format(
    u=os.environ["POSTGRES_USER"], p=os.environ["POSTGRES_PASSWORD"], h=os.environ["POSTGRES_HOST"],
    port=os.environ.get("POSTGRES_PORT", "5432"), db=os.environ["POSTGRES_DB"])
engine = create_engine(url)

with engine.connect() as c:
    positions = c.execute(text("""
        SELECT p.id, p.vessel_id,
               EXTRACT(EPOCH FROM p.base_date_time)::bigint AS t,
               ST_X(p.geom::geometry) AS lon, ST_Y(p.geom::geometry) AS lat,
               p.sog, p.cog, p.heading, s.description AS status
        FROM position_vessel p
        LEFT JOIN vessel_status s ON s.id = p.status_id
        ORDER BY p.vessel_id, p.base_date_time, p.id
    """)).mappings().all()

    trajectories = c.execute(text("""
        SELECT t.vessel_id,
               EXTRACT(EPOCH FROM t.start_time)::bigint AS start,
               EXTRACT(EPOCH FROM t.end_time)::bigint AS "end",
               t.duration_minutes, t.distance_nm, t.avg_speed, t.point_count,
               ST_AsGeoJSON(ST_Simplify(t.geom, 0.005), 5)::json -> 'coordinates' AS coords
        FROM trajectories t
        ORDER BY t.vessel_id, t.start_time
    """)).mappings().all()

    vessel_mid = c.execute(text("""
        SELECT v.id, c.name AS country
        FROM vessel v
        JOIN mid m ON v.mid_code = m.mid
        JOIN country c ON m.country_id = c.id
    """)).mappings().all()


def num(x, nd=5):
    return None if x is None else round(float(x), nd)


out = {
    "positions": {
        "id": [r["id"] for r in positions],
        "vesselId": [r["vessel_id"] for r in positions],
        "t": [int(r["t"]) for r in positions],
        "lon": [num(r["lon"]) for r in positions],
        "lat": [num(r["lat"]) for r in positions],
        "sog": [num(r["sog"], 1) for r in positions],
        "cog": [num(r["cog"], 1) for r in positions],
        "heading": [r["heading"] for r in positions],
        "status": [r["status"] for r in positions],
    },
    "trajectories": [
        {
            "vesselId": r["vessel_id"], "start": int(r["start"]), "end": int(r["end"]),
            "durationMinutes": num(r["duration_minutes"], 4), "distanceNm": num(r["distance_nm"], 6),
            "avgSpeed": num(r["avg_speed"], 6), "pointCount": r["point_count"], "coords": r["coords"],
        }
        for r in trajectories
    ],
    # Pays obtenu par jointure interne vessel -> mid -> country (comme les requêtes de densité et de présence).
    "midCountry": {str(r["id"]): r["country"] for r in vessel_mid},
}
with open(sys.argv[1], "w") as f:
    json.dump(out, f, separators=(",", ":"))
print(f"positions={len(positions)} trajectoires={len(trajectories)} navires_avec_pays={len(vessel_mid)}")
