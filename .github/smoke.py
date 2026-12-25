#!/usr/bin/env python3
"""Vérifie la stack de production une fois démarrée : docker-compose.yml seul, avec des secrets propres.

    docker compose -f docker-compose.yml up --build -d frontend etl-api etl-worker db-backup
    python3 .github/smoke.py

À lancer sur une stack jetable : le script crée un compte, un fichier et une base de contrôle.
SMOKE_COMPOSE, SMOKE_BACKEND, SMOKE_ETL et SMOKE_FRONTEND remplacent la commande et les adresses.
"""
import json
import os
import shlex
import subprocess
import time
import urllib.error
import urllib.request
import uuid

COMPOSE = shlex.split(os.environ.get("SMOKE_COMPOSE", "docker compose -f docker-compose.yml"))
BACKEND = os.environ.get("SMOKE_BACKEND", "http://127.0.0.1:8080")
ETL = os.environ.get("SMOKE_ETL", "http://127.0.0.1:8000")
FRONTEND = os.environ.get("SMOKE_FRONTEND", "http://127.0.0.1:80")


def compose(*args, check=True):
    done = subprocess.run([*COMPOSE, *args], capture_output=True, text=True, timeout=180)
    if check and done.returncode:
        raise SystemExit(f"{' '.join(args)} : code {done.returncode}\n{done.stdout}{done.stderr}")
    return done


def inside(service, script):
    return compose("exec", "-T", service, "sh", "-c", script).stdout.strip()


def sql(query, base='"$POSTGRES_DB"'):
    return inside("db", f'psql -U "$POSTGRES_USER" -d {base} -v ON_ERROR_STOP=1 -Atc {shlex.quote(query)}')


def http(url, body=None, headers=None, upload=None):
    headers = dict(headers or {})
    data = None
    if upload:
        name, content = upload
        mark = uuid.uuid4().hex
        data = (f'--{mark}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\n'
                f"Content-Type: text/csv\r\n\r\n{content}\r\n--{mark}--\r\n").encode()
        headers["Content-Type"] = f"multipart/form-data; boundary={mark}"
    elif body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=20) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def until(what, probe, seconds=180):
    end = time.monotonic() + seconds
    while True:
        try:
            if probe():
                return
        except OSError:
            pass
        if time.monotonic() > end:
            raise SystemExit(f"Délai dépassé : {what}\n{compose('ps', '-a').stdout}")
        time.sleep(2)


def check(what, ok, seen=""):
    print(("ok     " if ok else "ÉCHEC  ") + what, flush=True)
    if not ok:
        raise SystemExit(f"Reçu : {seen}")


def login(email, password):
    return http(f"{BACKEND}/api/v1/auth/login", {"email": email, "password": password})


def main():
    until("backend", lambda: http(f"{BACKEND}/actuator/health")[0] == 200)
    until("API ETL", lambda: http(f"{ETL}/health")[0] == 200)
    until("frontend", lambda: http(FRONTEND)[0] == 200)
    print("ok     backend, API ETL et frontend répondent")

    for service in ("backend", "etl-api", "etl-worker", "frontend", "db-backup"):
        uid = inside(service, "id -u")
        check(f"{service} tourne sans privilège (uid {uid})", uid != "0", uid)
    for service, port in (("db", "5432"), ("redis", "6379")):
        address = compose("port", service, port).stdout.strip()
        check(f"{service} n'écoute que sur la machine", address.startswith("127.0.0.1:"), address)

    # Aucun compte ni clé de développement
    code, body = login("dev_admin@sea.com", "Sea@1234")
    check("pas d'administrateur au mot de passe public", code != 200 and "Bad credentials" in body, (code, body))
    code, body = http(f"{BACKEND}/api/v1/users", headers={"X-API-KEY": "apikey_admin"})
    check("clé apikey_admin refusée", code in (401, 403), (code, body))
    code, body = http(f"{ETL}/files/", headers={"X-API-Key": "superapikey"})
    check("super-clé d'exemple refusée", code == 401, (code, body))
    for service, variable in (("backend", "JWT_SECRET=change-me-dev-only-jwt-secret-at-least-32-chars"),
                              ("etl-api", "SUPER_API_KEY=superapikey")):
        done = compose("run", "--rm", "--no-deps", "-T", "-e", variable, service, check=False)
        name = variable.split("=")[0]
        check(f"{service} refuse de démarrer avec le {name} d'exemple",
              done.returncode != 0 and name in done.stdout + done.stderr, (done.returncode, done.stderr[-800:]))
    answer = inside("redis", "REDISCLI_AUTH= redis-cli ping 2>&1 || true")
    check("Redis demande un mot de passe", "NOAUTH" in answer, answer)

    # ETL : fichier confiné, tâche passée par Redis jusqu'au worker
    key = {"X-API-Key": inside("etl-api", 'printf %s "$SUPER_API_KEY"')}
    code, body = http(f"{ETL}/files/upload", headers=key, upload=("../../evade.csv", "mmsi\n1"))
    places = inside("etl-worker", "find /app /tmp -name evade.csv 2>/dev/null || true")
    check("téléversement confiné à data/downloads", code == 200 and places == "/app/data/downloads/evade.csv",
          (code, body, places))
    code, body = http(f"{ETL}/commands/hello", {"time_sleep": 1}, key)
    check("tâche ETL acceptée", code == 200, (code, body))
    task = json.loads(body)["task_id"]
    until("tâche ETL terminée", lambda: json.loads(http(f"{ETL}/tasks/{task}", headers=key)[1]).get("status") == "success", 60)
    print("ok     tâche ETL exécutée par le worker")

    # Pièce justificative : elle survit à la recréation du conteneur
    email, password = "smoke@example.com", f"Aa1#{uuid.uuid4().hex}"
    code, body = http(f"{BACKEND}/api/v1/auth/register",
                      {"username": "smoke", "email": email, "password": password, "role": "OWNER"})
    check("création d'un compte", code == 201, (code, body))
    sql(f"UPDATE users SET role_id = (SELECT id FROM role WHERE name = 'ADMIN') WHERE email = '{email}'")
    token = {"Authorization": "Bearer " + json.loads(login(email, password)[1])["token"]}
    code, body = http(f"{BACKEND}/api/v1/uploads", headers=token, upload=("piece.csv", "preuve"))
    check("pièce justificative enregistrée", code == 201, (code, body))
    piece = f"{BACKEND}/api/v1/uploads/{json.loads(body)['id']}/download"
    compose("up", "-d", "--no-deps", "--no-build", "--force-recreate", "backend")
    until("backend recréé", lambda: http(f"{BACKEND}/actuator/health")[0] == 200)
    code, body = http(piece, headers=token)
    check("pièce encore lisible après recréation du backend", (code, body) == (200, "preuve"), (code, body))

    # Sauvegarde, puis restauration dans une base neuve
    inside("db-backup", "ais-backup once")
    dump = inside("db-backup", "ls -t /backups/db-*.dump | head -1")
    archive = inside("db-backup", "tar -xzOf $(ls -t /backups/uploads-*.tar.gz | head -1)")
    check("pièce présente dans la sauvegarde", archive == "preuve", archive)
    inside("db-backup", f"createdb ais_restore && pg_restore --exit-on-error -d ais_restore {dump}")
    counts = ("SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM vessel_type), "
              "(SELECT count(*) FROM country), (SELECT max(installed_rank) FROM flyway_schema_history), "
              "(SELECT count(*) FROM pg_class WHERE relkind IN ('r', 'p', 'm', 'i'))")
    before, after = sql(counts), sql(counts, "ais_restore")
    check(f"base restaurée à l'identique ({after})", before == after, (before, after))
    print("Tout est vérifié.")


if __name__ == "__main__":
    main()
