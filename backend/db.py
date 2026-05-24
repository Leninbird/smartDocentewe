"""
db.py  —  Conexión a SQLite
Actualizado para coincidir con el modelo real de Power BI.
"""
import sqlite3
from contextlib import contextmanager
from pathlib import Path

DB_PATH = Path(__file__).parent / "smart_docente.db"


@contextmanager
def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


_CREATE_TABLES = [
    """CREATE TABLE IF NOT EXISTS dim_facultad (
        ID           INTEGER PRIMARY KEY,
        Nom_Facultad TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS dim_sede (
        ID       INTEGER PRIMARY KEY,
        Nom_Sede TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS dim_grado (
        ID        INTEGER PRIMARY KEY,
        Nom_Grado TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS dim_tiempo (
        ID       INTEGER PRIMARY KEY,
        Fecha    TEXT NOT NULL,
        Semestre TEXT NOT NULL,
        Mes_Num  INTEGER NOT NULL,
        Anio     INTEGER NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS dim_curso (
        ID          INTEGER PRIMARY KEY,
        Nombre      TEXT NOT NULL,
        Creditos    INTEGER NOT NULL,
        id_facultad INTEGER REFERENCES dim_facultad(ID)
    )""",
    """CREATE TABLE IF NOT EXISTS dim_escuela (
        ID          INTEGER PRIMARY KEY,
        Nom_Escuela TEXT NOT NULL,
        id_facultad INTEGER REFERENCES dim_facultad(ID)
    )""",
    """CREATE TABLE IF NOT EXISTS dim_carrera (
        ID         INTEGER PRIMARY KEY,
        id_escuela INTEGER REFERENCES dim_escuela(ID),
        id_sede    INTEGER REFERENCES dim_sede(ID)
    )""",
    """CREATE TABLE IF NOT EXISTS dim_docente (
        ID       INTEGER PRIMARY KEY,
        Nombre   TEXT NOT NULL,
        Apellido TEXT NOT NULL,
        Genero   TEXT NOT NULL,
        id_grado INTEGER REFERENCES dim_grado(ID)
    )""",
    """CREATE TABLE IF NOT EXISTS fact_desempeno (
        id_docente          INTEGER NOT NULL REFERENCES dim_docente(ID),
        id_curso            INTEGER NOT NULL REFERENCES dim_curso(ID),
        id_tiempo           INTEGER NOT NULL REFERENCES dim_tiempo(ID),
        id_carrera          INTEGER NOT NULL REFERENCES dim_carrera(ID),
        puntaje_isd         REAL,
        tasa_aprobacion     REAL,
        cumplimiento_silabo REAL,
        uso_lms             REAL,
        riesgo_docente      INTEGER,
        PRIMARY KEY (id_docente, id_curso, id_tiempo, id_carrera)
    )""",
]


def ensure_schema():
    """Crea las tablas si no existen. Si dim_curso no tiene id_facultad, la agrega."""
    with get_conn() as conn:
        for sql in _CREATE_TABLES:
            conn.execute(sql)
        # Migración: agregar id_facultad a dim_curso si no existe
        try:
            conn.execute("ALTER TABLE dim_curso ADD COLUMN id_facultad INTEGER REFERENCES dim_facultad(ID)")
        except Exception:
            pass  # ya existe, ignorar
        # Migración: agregar Semestre a dim_tiempo si no existe con nombre correcto
        try:
            conn.execute("ALTER TABLE dim_tiempo ADD COLUMN Anio INTEGER")
        except Exception:
            pass
    print(f"✔ SQLite DB lista en: {DB_PATH}")