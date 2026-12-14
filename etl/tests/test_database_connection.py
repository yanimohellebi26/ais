# Test d'intégration : nécessite une base PostgreSQL joignable (docker compose up db).
# Ignoré par défaut ; lancer avec ETL_DB_TESTS=1 pytest
import os

import pytest
from sqlalchemy import text

from utils.db import get_session

pytestmark = pytest.mark.skipif(
    os.getenv("ETL_DB_TESTS") != "1",
    reason="test d'intégration PostgreSQL : définir ETL_DB_TESTS=1 avec une base joignable",
)


def test_database_connection():
    with get_session() as session:
        result = session.execute(text("SELECT 1 as test")).mappings().first()
        assert result["test"] == 1
