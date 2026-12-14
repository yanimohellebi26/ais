"""Enregistre, depuis l'API Spring Boot de la stack ais-demo :
- les données de référence de la démo (navires, types, pays) ;
- des réponses témoins, rejouées par les tests du moteur de démo.

Usage : DEMO_PASSWORD=... python record_api.py <api_ref.json> frontend/src/demo/__fixtures__/api_responses.json
"""
import json
import sys
import urllib.parse

sys.path.insert(0, __import__("os").path.dirname(__file__))
import api_client as probe  # noqa: E402

ref_out, fix_out = sys.argv[1], sys.argv[2]
probe.wait()
tok = probe.login()
claims = json.loads(__import__("base64").urlsafe_b64decode(tok.split(".")[1] + "=="))


def get(path, body=None, method=None):
    st, res = probe.call(method or ("POST" if body is not None else "GET"), path, body, tok)
    return st, res


# --- données de référence -------------------------------------------------
vessels = []
page = 0
while True:
    st, res = get(f"/api/v1/vessels?page={page}&size=1000&sort=id,asc")
    assert st == 200, (st, res)
    vessels += res["content"]
    if page + 1 >= res["page"]["totalPages"]:
        break
    page += 1
_, vessel_types = get("/api/v1/vessel-type")
_, countries = get("/api/v1/country")
_, user = get(f"/api/v1/users/{claims['id']}")
with open(ref_out, "w") as f:
    json.dump({"vessels": vessels, "vesselTypes": vessel_types, "countries": countries, "user": user}, f,
              separators=(",", ":"))
print(f"référence : {len(vessels)} navires, {len(vessel_types)} types, {len(countries)} pays")

# --- réponses témoins -------------------------------------------------------
US = "minLat=24&maxLat=50&minLon=-100&maxLon=-60"
GULF = "minLat=28&maxLat=31&minLon=-95&maxLon=-88"
WEST = "minLat=-85&maxLat=85&minLon=-179.9999&maxLon=-0.0001"
NUL = {k: None for k in ("startDate", "endDate", "vesselType", "vesselGroup", "country",
                         "latitude", "longitude", "radius")}


def f(**kw):
    return {**NUL, **kw}


# un navire au mouvement marqué dans une zone dense (golfe du Mexique / côte est)
by_id = {v["id"]: v for v in vessels}
busy = [v["id"] for v in vessels if v.get("vesselType") == 70][:3]

cases = [
    ("GET", f"/api/v1/positions/latest/in-bounds?{GULF}&limit=5000", None),
    ("GET", "/api/v1/positions/latest/in-bounds?minLat=0&maxLat=1&minLon=0&maxLon=1&limit=10", None),
    ("GET", f"/api/v1/positions/latest?ids={','.join(map(str, busy))}", None),
    ("GET", f"/api/v1/positions?dateStart=2023-01-04&dateEnd=2023-01-04&{GULF}&limit=5000", None),
    ("GET", f"/api/v1/positions?dateStart=2022-05-01&dateEnd=2022-05-02&{US}&limit=50", None),
    ("GET", f"/api/v1/analytics/traffic-density?{US}&gridSize=0.1", None),
    ("GET", f"/api/v1/analytics/traffic-density?{WEST}&gridSize=0.5&vesselGroup=Cargo", None),
    ("GET", f"/api/v1/analytics/traffic-density?{WEST}&gridSize=1&country=Canada", None),
    ("GET", f"/api/v1/analytics/traffic-density?{US}&gridSize=0.3&startDate=2023-01-04&endDate=2023-01-04", None),
    ("GET", f"/api/v1/analytics/traffic-density?{US}&gridSize=0.3&startDate=2023-01-05&endDate=2023-01-06", None),
    ("POST", "/api/v1/analytics/country-presence?topN=10", f()),
    ("POST", "/api/v1/analytics/country-presence?topN=5", f(vesselGroup="Tanker")),
    ("POST", "/api/v1/analytics/country-presence?topN=10", f(startDate="2023-01-04", endDate="2023-01-04")),
    ("POST", "/api/v1/analytics/country-presence?topN=10", f(latitude=29.5, longitude=-90.0, radius=300000)),
    ("POST", "/api/v1/statistics/vessel-type-statistics?topN=10", f()),
    ("POST", "/api/v1/statistics/vessel-type-statistics?topN=5", f(country="United States of America")),
    ("POST", "/api/v1/statistics/vessel-type-statistics?topN=10", f(vesselGroup="Cargo")),
    ("POST", "/api/v1/statistics/vessel-type-statistics?topN=10", f(startDate="2023-01-01", endDate="2023-01-31")),
    ("POST", "/api/v1/statistics/seasonality?granularity=AUTO", f()),
    ("POST", "/api/v1/statistics/seasonality?granularity=MONTH&year=2022", f()),
    ("POST", "/api/v1/statistics/seasonality?granularity=AUTO", f(startDate="2023-01-04", endDate="2023-01-04")),
    ("POST", "/api/v1/statistics/seasonality?granularity=AUTO", f(startDate="2023-01-01", endDate="2023-01-10")),
    ("POST", "/api/v1/statistics/seasonality?granularity=AUTO", f(startDate="2022-12-01", endDate="2023-02-15")),
    ("POST", "/api/v1/statistics/seasonality?granularity=AUTO", f(startDate="2022-06-01", endDate="2023-06-01")),
    ("POST", "/api/v1/statistics/seasonality?granularity=DAY", f(startDate="2023-01-02", endDate="2023-01-06", vesselGroup="Tug Tow")),
    ("POST", "/api/v1/statistics/seasonality?granularity=AUTO", f(latitude=29.5, longitude=-90.0, radius=300000)),
    ("GET", "/api/v1/vessels?page=0&size=10&sort=length,desc", None),
    ("GET", "/api/v1/vessels?page=2&size=7&sort=id,desc&vesselGroup=Cargo", None),
    ("GET", "/api/v1/vessels?page=0&size=50&sort=id,asc&country=Canada&minLength=20", None),
    ("GET", "/api/v1/vessels?page=0&size=50&sort=id,asc&search=sea", None),
    ("GET", f"/api/v1/vessels?page=0&size=10&sort=id,asc&search={vessels[5]['mmsi']}", None),
    ("GET", "/api/v1/vessels?page=0&size=20&sort=id,asc&vesselType=31&maxDraft=3&minWidth=8", None),
    ("GET", f"/api/v1/vessels/{busy[0]}", None),
    ("GET", "/api/v1/vessels/999999", None),
]
for vid in busy:
    cases.append(("GET", f"/api/v1/positions/{vid}", None))
    cases.append(("GET", f"/api/v1/positions/{vid}?dateStart=2023-01-04&dateEnd=2023-01-04", None))
    cases.append(("GET", f"/api/v1/positions/radius?vesselId={vid}&radiusKm=50", None))
    cases.append(("GET", f"/api/v1/positions/radius?vesselId={vid}&radiusKm=120&date=2023-01-04", None))
cases.append(("GET", f"/api/v1/positions/radius?vesselId={busy[0]}&radiusKm=50&date=2022-01-04", None))

fixtures = []
for method, path, body in cases:
    st, res = get(path, body, method)
    fixtures.append({"method": method, "path": path, "body": body, "status": st,
                     "response": res if st < 400 else None})
    n = len(res) if isinstance(res, list) else len(res.get("features", res.get("content", []))) if isinstance(res, dict) else "-"
    print(f"{st} {n!s:>5} {method} {urllib.parse.unquote(path)}")
with open(fix_out, "w") as fh:
    json.dump({"user": user, "cases": fixtures}, fh, separators=(",", ":"))
