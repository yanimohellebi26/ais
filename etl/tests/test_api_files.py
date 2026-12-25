"""Upload route: a file never leaves data/downloads, and the super key has no public default."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

KEY = "test-super-key"


@pytest.fixture(autouse=True)
def super_key(monkeypatch):
    monkeypatch.setenv("SUPER_API_KEY", KEY)
    from api import security_api

    monkeypatch.setattr(security_api, "SUPER_API_KEY", KEY)


@pytest.fixture
def client(tmp_path, monkeypatch):
    from api.router import files

    work = tmp_path / "a" / "b"
    work.mkdir(parents=True)
    monkeypatch.chdir(work)
    app = FastAPI()
    app.include_router(files.router, prefix="/files")
    return TestClient(app, headers={"X-API-Key": KEY})


def upload(client, name, **kwargs):
    return client.post("/files/upload", files={"file": (name, b"mmsi\n1\n")}, **kwargs)


@pytest.mark.parametrize("name", ["AIS.csv", "../../AIS.csv", "/tmp/AIS.csv", "..\\..\\AIS.csv"])
def test_upload_stays_in_downloads(client, tmp_path, name):
    response = upload(client, name)
    assert response.status_code == 200
    assert response.json()["filename"] == "AIS.csv"
    assert [p.relative_to(tmp_path).as_posix() for p in tmp_path.rglob("*.csv")] == ["a/b/data/downloads/AIS.csv"]


def test_upload_does_not_follow_a_link_outside(client, tmp_path):
    target = tmp_path / "outside.csv"
    target.write_text("untouched")
    downloads = tmp_path / "a/b/data/downloads"
    downloads.mkdir(parents=True)
    (downloads / "link.csv").symlink_to(target)
    assert upload(client, "link.csv").status_code == 400
    assert target.read_text() == "untouched"


@pytest.mark.parametrize("name", ["../../evade.py", "api_keys.json"])
def test_upload_refuses_other_types(client, name):
    assert upload(client, name).status_code == 400


def test_upload_needs_a_valid_key(client, tmp_path):
    assert upload(client, "AIS.csv", headers={"X-API-Key": "wrong"}).status_code == 401
    assert list(tmp_path.rglob("*.csv")) == []


@pytest.mark.parametrize("env", [{}, {"SUPER_API_KEY": " "}, {"SUPER_API_KEY": "superapikey"}])
def test_super_key_has_no_public_default(env):
    from api.security_api import read_super_api_key

    with pytest.raises(RuntimeError, match="SUPER_API_KEY"):
        read_super_api_key(env)


def test_sample_super_key_is_accepted_in_dev():
    from api.security_api import read_super_api_key

    assert read_super_api_key({"SUPER_API_KEY": "superapikey", "APP_ENV": "dev"}) == "superapikey"
