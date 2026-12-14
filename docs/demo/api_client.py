"""Client minimal de l'API Spring Boot de la stack de démo (compose.demo.yml).

Le compte de démonstration (rôle MARITIME_EXPERT) est créé au premier appel ; son mot de passe est lu dans
la variable d'environnement DEMO_PASSWORD (8 caractères au moins, avec majuscule, minuscule, chiffre et
caractère spécial).

Lancé seul, le module affiche la forme des réponses des principaux endpoints.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

API = os.environ.get("DEMO_API", "http://127.0.0.1:28080")
EMAIL = "demo@example.com"


def call(method, path, body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read().decode()
            return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300]


def wait():
    for _ in range(60):
        try:
            if call("GET", "/actuator/health")[0] == 200:
                return
        except OSError:
            pass
        time.sleep(3)
    sys.exit("backend injoignable")


def login():
    password = os.environ.get("DEMO_PASSWORD")
    if not password:
        sys.exit("définir DEMO_PASSWORD")
    call("POST", "/api/v1/auth/register", {"username": "demo", "email": EMAIL,
                                            "password": password, "role": "MARITIME_EXPERT"})
    st, body = call("POST", "/api/v1/auth/login", {"email": EMAIL, "password": password})
    assert st == 200, (st, body)
    return body.get("token") or body.get("accessToken")


if __name__ == "__main__":
    wait()
    tok = login()
    world_west = "minLat=-85&maxLat=85&minLon=-179.9999&maxLon=-0.0001"
    nul = {k: None for k in ("startDate", "endDate", "vesselType", "vesselGroup", "country",
                             "latitude", "longitude", "radius")}
    for m, p, b in [
        ("GET", f"/api/v1/positions/latest/in-bounds?{world_west}&limit=5", None),
        ("GET", "/api/v1/vessels?page=0&size=2&sort=id,asc", None),
        ("GET", f"/api/v1/analytics/traffic-density?{world_west}&gridSize=0.1", None),
        ("POST", "/api/v1/analytics/country-presence?topN=10", nul),
        ("POST", "/api/v1/statistics/vessel-type-statistics?topN=10", nul),
        ("POST", "/api/v1/statistics/seasonality?granularity=AUTO", nul),
    ]:
        st, body = call(m, p, b, tok)
        print(f"\n== {m} {p} -> {st}\n{json.dumps(body)[:500]}")
