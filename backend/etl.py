"""
etl.py  —  Lógica Extract · Transform · Load para SQLite
Actualizado para coincidir con el modelo real de Power BI.
"""

import sqlite3
import pandas as pd
from typing import Dict, List, Any
from db import get_conn


# ── Upsert SQL por tabla ──────────────────────────────────────────────────────
_UPSERT_SQLS: Dict[str, str] = {
    "dim_facultad":  "INSERT OR REPLACE INTO dim_facultad  (ID, Nom_Facultad) VALUES (?, ?)",
    "dim_sede":      "INSERT OR REPLACE INTO dim_sede       (ID, Nom_Sede)     VALUES (?, ?)",
    "dim_grado":     "INSERT OR REPLACE INTO dim_grado      (ID, Nom_Grado)    VALUES (?, ?)",
    "dim_tiempo":    "INSERT OR REPLACE INTO dim_tiempo     (ID, Fecha, Semestre, Mes_Num, Anio) VALUES (?, ?, ?, ?, ?)",
    "dim_curso":     "INSERT OR REPLACE INTO dim_curso      (ID, Nombre, Creditos, id_facultad) VALUES (?, ?, ?, ?)",
    "dim_escuela":   "INSERT OR REPLACE INTO dim_escuela    (ID, Nom_Escuela, id_facultad)       VALUES (?, ?, ?)",
    "dim_carrera":   "INSERT OR REPLACE INTO dim_carrera    (ID, id_escuela, id_sede)             VALUES (?, ?, ?)",
    "dim_docente":   "INSERT OR REPLACE INTO dim_docente    (ID, Nombre, Apellido, Genero, id_grado) VALUES (?, ?, ?, ?, ?)",
    "fact_desempeno":"INSERT OR REPLACE INTO fact_desempeno "
                     "(id_docente, id_curso, id_tiempo, id_carrera, "
                     "puntaje_isd, tasa_aprobacion, cumplimiento_silabo, uso_lms, riesgo_docente) "
                     "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
}


# ── Extracción de valores ─────────────────────────────────────────────────────
def _row_values(table: str, row: dict) -> tuple:
    r = row
    if table == "dim_facultad":
        return (r.get("ID"), r.get("Nom_Facultad", "SIN_DATO"))
    if table == "dim_sede":
        return (r.get("ID"), r.get("Nom_Sede", "SIN_DATO"))
    if table == "dim_grado":
        return (r.get("ID"), r.get("Nom_Grado", "SIN_DATO"))
    if table == "dim_tiempo":
        return (r.get("ID"), r.get("Fecha"), r.get("Semestre", "SIN_DATO"),
                r.get("Mes_Num"), r.get("Año") or r.get("Anio"))
    if table == "dim_curso":
        return (r.get("ID"), r.get("Nombre", "SIN_DATO"),
                r.get("Créditos") or r.get("Creditos") or 0,
                r.get("id_facultad"))
    if table == "dim_escuela":
        return (r.get("ID"), r.get("Nom_Escuela", "SIN_DATO"), r.get("id_facultad"))
    if table == "dim_carrera":
        return (r.get("ID"), r.get("id_escuela"), r.get("id_sede"))
    if table == "dim_docente":
        return (r.get("ID"), r.get("Nombre", "SIN_DATO"), r.get("Apellido", "SIN_DATO"),
                r.get("Género") or r.get("Genero", "SIN_DATO"), r.get("id_grado"))
    if table == "fact_desempeno":
        return (r.get("id_docente"), r.get("id_curso"), r.get("id_tiempo"), r.get("id_carrera"),
                r.get("puntaje_isd"), r.get("tasa_aprobacion"), r.get("cumplimiento_silabo"),
                r.get("uso_lms"), r.get("riesgo_docente"))
    raise ValueError(f"Tabla desconocida: {table}")


# ── TRANSFORM ─────────────────────────────────────────────────────────────────
def transform_table(table_name: str, records: List[dict]) -> tuple:
    if not records:
        return [], 0, 0

    df = pd.DataFrame(records)
    nulls_before = int(df.isnull().sum().sum())

    for col in df.columns:
        if df[col].dtype == object:
            df[col] = df[col].fillna("SIN_DATO").str.strip()

    pk_cols = ["id_docente", "id_curso", "id_tiempo", "id_carrera"] \
        if table_name == "fact_desempeno" else ["ID"]
    existing_pk = [c for c in pk_cols if c in df.columns]

    dup_count = 0
    if existing_pk:
        before = len(df)
        df = df.drop_duplicates(subset=existing_pk, keep="last")
        dup_count = before - len(df)

    return df.to_dict("records"), nulls_before, dup_count


# ── LOAD ──────────────────────────────────────────────────────────────────────
def load_table(conn: sqlite3.Connection, table_name: str, records: List[dict]) -> int:
    if not records:
        return 0
    sql = _UPSERT_SQLS[table_name]
    for row in records:
        values = _row_values(table_name, row)
        conn.execute(sql, values)
    return len(records)


# ── PIPELINE ──────────────────────────────────────────────────────────────────
_LOAD_ORDER = [
    "dim_facultad", "dim_sede", "dim_grado", "dim_tiempo",
    "dim_curso", "dim_escuela", "dim_carrera", "dim_docente",
    "fact_desempeno",
]


def run_etl(payload: Dict[str, List[dict]]) -> dict:
    log: List[str] = []
    total_rows = 0
    total_nulls = 0
    total_dups = 0
    cleaned: Dict[str, List[dict]] = {}

    log.append("═══ EXTRACT / TRANSFORM ═══")
    for table in _LOAD_ORDER:
        records = payload.get(table, [])
        if not records:
            log.append(f"⚠  {table}: no recibido — omitido")
            cleaned[table] = []
            continue
        c, nulls, dups = transform_table(table, records)
        cleaned[table] = c
        total_rows  += len(c)
        total_nulls += nulls
        total_dups  += dups
        msg = f"✔  {table}: {len(records)} → {len(c)} registros"
        if nulls: msg += f" | {nulls} nulos corregidos"
        if dups:  msg += f" | {dups} duplicados eliminados"
        log.append(msg)

    log.append("═══ LOAD → SQLite ═══")
    with get_conn() as conn:
        for table in _LOAD_ORDER:
            records = cleaned.get(table, [])
            if not records:
                continue
            try:
                n = load_table(conn, table, records)
                log.append(f"✔  {table}: {n} registros insertados/actualizados")
            except Exception as e:
                log.append(f"✘  {table}: ERROR — {str(e)}")
                raise

    log.append(f"═══ ETL OK — {total_rows} filas, {total_nulls} nulos, {total_dups} dups ═══")
    return {
        "success":     True,
        "total_rows":  total_rows,
        "nulls_fixed": total_nulls,
        "duplicates":  total_dups,
        "log":         log,
    }