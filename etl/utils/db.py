import os
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from dotenv import load_dotenv
from urllib.parse import quote_plus

load_dotenv()

DB_DRIVER = os.getenv("POSTGRES_DRIVER", "psycopg")  # Default psycopg
ENV = os.getenv("ENV_MODE", "local")
# En Docker, docker-compose fournit POSTGRES_HOST (nom du service) ; DB_HOST reste prioritaire
HOST = "localhost" if ENV == "local" else os.getenv("DB_HOST", os.getenv("POSTGRES_HOST", "ais-db"))

# Valeurs par défaut = celles de .env.example, pour que l'import ne plante pas sans .env
# (la connexion n'est ouverte qu'au premier usage de l'engine).
USER = os.getenv("POSTGRES_USER", "postgres")
PASSWORD = quote_plus(os.getenv("POSTGRES_PASSWORD", "postgres"))  # <== encode le mot de passe
PORT = os.getenv("POSTGRES_PORT", "5432")
DB = os.getenv("POSTGRES_DB", "ais")

DATABASE_URL = f"postgresql+{DB_DRIVER}://{USER}:{PASSWORD}@{HOST}:{PORT}/{DB}"

# Engine global SQLAlchemy
engine = create_engine(DATABASE_URL, echo=False, future=True)

def get_session() -> Session:
    """
    Context manager SQLAlchemy :
        with get_session() as session:
            session.add(obj)   # ORM
            session.query(User).all()  # ORM
            session.execute(text(...)) # SQL brut
    """
    return Session(engine)
