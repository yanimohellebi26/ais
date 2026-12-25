import os
import json
import secrets
from datetime import datetime

from fastapi import HTTPException, Header

API_KEYS_FILE = "data/api_keys.json"
SAMPLE_SUPER_API_KEY = "superapikey"  # value of .env.example, public


def read_super_api_key(env=os.environ):
    """No default: without a private key, the API does not start. The sample is accepted in dev only."""
    key = env.get("SUPER_API_KEY", "").strip()
    if not key:
        raise RuntimeError("SUPER_API_KEY is missing. Generate one with: openssl rand -hex 32")
    if key == SAMPLE_SUPER_API_KEY and env.get("APP_ENV") != "dev":
        raise RuntimeError("SUPER_API_KEY still has its sample value. Generate one with: openssl rand -hex 32")
    return key


SUPER_API_KEY = read_super_api_key()

def load_keys():
    if not os.path.exists(API_KEYS_FILE):
        return {}

    try:
        with open(API_KEYS_FILE, "r", encoding="utf-8") as f:
            content = f.read().strip()
            if not content:
                return {}
            return json.loads(content)
    except json.JSONDecodeError:
        return {}

def save_keys(data):
    with open(API_KEYS_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)

def verify_api_key(x_api_key: str = Header(...)):
    if secrets.compare_digest(x_api_key.encode(), SUPER_API_KEY.encode()):
        return {"user": "superuser", "superuser": True}
    keys = load_keys()
    if x_api_key not in keys:
        raise HTTPException(status_code=401, detail="Invalid API key")
    return {"user": keys[x_api_key]["name"], "superuser": False}

def verify_api_key_token(token: str = None):
    if token and secrets.compare_digest(token.encode(), SUPER_API_KEY.encode()):
        return {"user": "superuser", "superuser": True}
    keys = load_keys()
    if token not in keys:
        raise HTTPException(status_code=401, detail="Invalid API key")
    return {"user": keys[token]["name"], "superuser": False}

def create_api_key(name: str):
    keys = load_keys()
    key = secrets.token_urlsafe(16)
    keys[key] = {
        "name": name,
        "created_at": datetime.utcnow().isoformat()  # ISO 8601 UTC timestamp
    }
    save_keys(keys)
    return key

def delete_api_key(key: str):
    keys = load_keys()
    if key in keys:
        del keys[key]
        save_keys(keys)
        return True
    return False

def get_api_keys():
    keys = load_keys()
    return keys
