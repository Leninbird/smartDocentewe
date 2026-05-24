"""
main.py  —  API REST Smart-Docente con FastAPI + SQLite

Iniciar:
  uvicorn main:app --reload --host 0.0.0.0 --port 8000

Documentación interactiva:
  http://localhost:8000/docs
"""

import os
import sqlite3
from typing import Any, Dict, List

import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from db import get_conn, ensure_schema, DB_PATH
import etl as ETL
import ml_model as ML

load_dotenv()

# ── App ────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="Smart-Docente BI API",
    description="Backend BI + ML para el sistema Smart-Docente UCV (SQLite)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],   # en producción restringir al origen del frontend
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Helper: read_sql compatible con sqlite3.Connection ────────────────────
def _query(sql: str, params=None) -> list:
    """Ejecuta una SELECT y devuelve lista de dicts."""
    with get_conn() as conn:
        cur = conn.execute(sql, params or [])
        cols = [d[0] for d in cur.description]
        return [dict(zip(cols, row)) for row in cur.fetchall()]


# ── Startup ────────────────────────────────────────────────────────────────
@app.on_event("startup")
def startup_event():
    ensure_schema()
    print(f"✔ API iniciada — DB: {DB_PATH}")


# ══════════════════════════════════════════════════════════════════════════
#  HEALTH
# ══════════════════════════════════════════════════════════════════════════
@app.get("/health", tags=["Sistema"])
def health_check():
    try:
        with get_conn() as conn:
            conn.execute("SELECT 1")
        db_ok = True
    except Exception:
        db_ok = False
    return {"api": "ok", "database": "ok" if db_ok else "error", "ml_ready": ML._trained}


# ══════════════════════════════════════════════════════════════════════════
#  ETL
# ══════════════════════════════════════════════════════════════════════════
class ETLRequest(BaseModel):
    dim_facultad:   List[Dict[str, Any]] = []
    dim_sede:       List[Dict[str, Any]] = []
    dim_grado:      List[Dict[str, Any]] = []
    dim_tiempo:     List[Dict[str, Any]] = []
    dim_curso:      List[Dict[str, Any]] = []
    dim_escuela:    List[Dict[str, Any]] = []
    dim_carrera:    List[Dict[str, Any]] = []
    dim_docente:    List[Dict[str, Any]] = []
    fact_desempeno: List[Dict[str, Any]] = []


@app.post("/etl/run", tags=["ETL"])
def run_etl(payload: ETLRequest):
    try:
        return ETL.run_etl(payload.model_dump())
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ══════════════════════════════════════════════════════════════════════════
#  DATA WAREHOUSE — consultar tablas
# ══════════════════════════════════════════════════════════════════════════
VALID_TABLES = {
    "dim_facultad","dim_sede","dim_grado","dim_tiempo","dim_curso",
    "dim_escuela","dim_carrera","dim_docente","fact_desempeno"
}


@app.get("/dw/{tabla}", tags=["Data Warehouse"])
def get_dw_table(tabla: str, limit: int = 200):
    if tabla not in VALID_TABLES:
        raise HTTPException(status_code=400, detail=f"Tabla inválida: {tabla}")
    try:
        return _query(f"SELECT * FROM {tabla} LIMIT {limit}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/dw/{tabla}/count", tags=["Data Warehouse"])
def count_table(tabla: str):
    if tabla not in VALID_TABLES:
        raise HTTPException(status_code=400, detail=f"Tabla inválida: {tabla}")
    try:
        rows = _query(f"SELECT COUNT(*) AS n FROM {tabla}")
        return {"tabla": tabla, "count": rows[0]["n"]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ══════════════════════════════════════════════════════════════════════════
#  KPIs
# ══════════════════════════════════════════════════════════════════════════
@app.get("/kpis", tags=["KPIs"])
def get_kpis(facultad_id: int = None, escuela_id: int = None, sede_id: int = None):
    where = []
    params = []
    if facultad_id:
        where.append("c.id_escuela IN (SELECT ID FROM dim_escuela WHERE id_facultad = ?)")
        params.append(facultad_id)
    if escuela_id:
        where.append("c.id_escuela = ?")
        params.append(escuela_id)
    if sede_id:
        where.append("c.id_sede = ?")
        params.append(sede_id)

    where_sql = ("WHERE " + " AND ".join(where)) if where else ""
    sql = f"""
        SELECT
            COUNT(*)                    AS total_registros,
            AVG(f.puntaje_isd)          AS promedio_isd,
            AVG(f.tasa_aprobacion)      AS promedio_aprob,
            AVG(f.uso_lms)              AS promedio_lms,
            SUM(f.riesgo_docente)       AS riesgo_count,
            AVG(f.cumplimiento_silabo)  AS promedio_silabo
        FROM fact_desempeno f
        JOIN dim_carrera c ON f.id_carrera = c.ID
        {where_sql}
    """
    try:
        row = _query(sql, params)[0]
        total   = int(row["total_registros"] or 0)
        riesgo  = int(row["riesgo_count"] or 0)
        return {
            "total_registros": total,
            "promedio_isd":    round(float(row["promedio_isd"]   or 0), 2),
            "promedio_aprob":  round(float(row["promedio_aprob"] or 0), 2),
            "promedio_lms":    round(float(row["promedio_lms"]   or 0), 2),
            "promedio_silabo": round(float(row["promedio_silabo"] or 0), 2),
            "riesgo_count":    riesgo,
            "riesgo_pct":      round(riesgo / total * 100, 1) if total else 0,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/kpis/tendencia", tags=["KPIs"])
def get_tendencia():
    sql = """
        SELECT t.Mes_Num, AVG(f.puntaje_isd) AS avg_isd, COUNT(*) AS n
        FROM fact_desempeno f
        JOIN dim_tiempo t ON f.id_tiempo = t.ID
        GROUP BY t.Mes_Num
        ORDER BY t.Mes_Num
    """
    try:
        return _query(sql)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/kpis/escuelas", tags=["KPIs"])
def get_top_escuelas(top: int = 5):
    sql = f"""
        SELECT e.Nom_Escuela, AVG(f.puntaje_isd) AS avg_isd, COUNT(*) AS n_registros
        FROM fact_desempeno f
        JOIN dim_carrera c ON f.id_carrera = c.ID
        JOIN dim_escuela e ON c.id_escuela = e.ID
        GROUP BY e.ID, e.Nom_Escuela
        HAVING COUNT(*) > 0
        ORDER BY avg_isd DESC
        LIMIT {top}
    """
    try:
        return _query(sql)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/kpis/docentes", tags=["KPIs"])
def get_docentes_detalle(limit: int = 50):
    sql = f"""
        SELECT
            d.ID,
            d.Nombre || ' ' || d.Apellido AS nombre_completo,
            d.Genero,
            g.Nom_Grado,
            AVG(f.puntaje_isd)      AS avg_isd,
            AVG(f.tasa_aprobacion)  AS avg_aprob,
            AVG(f.uso_lms)          AS avg_lms,
            MAX(f.riesgo_docente)   AS tiene_riesgo
        FROM fact_desempeno f
        JOIN dim_docente d ON f.id_docente = d.ID
        JOIN dim_grado   g ON d.id_grado   = g.ID
        GROUP BY d.ID, d.Nombre, d.Apellido, d.Genero, g.Nom_Grado
        ORDER BY avg_isd DESC
        LIMIT {limit}
    """
    try:
        return _query(sql)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ══════════════════════════════════════════════════════════════════════════
#  MACHINE LEARNING
# ══════════════════════════════════════════════════════════════════════════
@app.post("/ml/train", tags=["Machine Learning"])
def train_models():
    try:
        records = _query("SELECT * FROM fact_desempeno")
        return ML.train(records)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/ml/predict", tags=["Machine Learning"])
def predict_global():
    try:
        records = _query("SELECT * FROM fact_desempeno")
        return ML.predict_bulk(records)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class SingleDocente(BaseModel):
    cumplimiento_silabo: float = 80.0
    puntaje_isd:         float = 3.5
    tasa_aprobacion:     float = 70.0
    uso_lms:             float = 65.0


@app.post("/ml/predict/one", tags=["Machine Learning"])
def predict_one(doc: SingleDocente):
    return ML.predict_single(doc.model_dump())


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)


# ══════════════════════════════════════════════════════════════════════════
#  GRÁFICOS IA — matplotlib generado en Python
# ══════════════════════════════════════════════════════════════════════════
import graficos_ia as GIA

@app.get("/ml/graficos", tags=["Machine Learning"])
def get_graficos_ia():
    """
    Genera los 4 gráficos predictivos con matplotlib y los devuelve
    como imágenes base64 listas para mostrar en el frontend.
    """
    try:
        facts   = _query("SELECT * FROM fact_desempeno")
        docentes = _query("SELECT * FROM dim_docente")
        tiempos  = _query("SELECT * FROM dim_tiempo")
        graficos = GIA.generar_todos(facts, docentes, tiempos)
        return {"graficos": graficos}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ══════════════════════════════════════════════════════════════════════════
#  EXPORTAR CSVs LIMPIOS A CARPETA data/
# ══════════════════════════════════════════════════════════════════════════
import csv
from pathlib import Path

@app.post("/etl/exportar-csv", tags=["ETL"])
def exportar_csv_limpios():
    """
    Exporta todas las tablas del DW como CSVs limpios
    a la carpeta ../data/ (relativa al backend).
    Se llama automáticamente al final del ETL.
    """
    data_dir = Path(__file__).parent.parent / "data"
    data_dir.mkdir(exist_ok=True)

    exportados = []
    errores = []

    for tabla in [
        "dim_facultad", "dim_sede", "dim_grado", "dim_tiempo",
        "dim_curso", "dim_escuela", "dim_carrera", "dim_docente",
        "fact_desempeno"
    ]:
        try:
            rows = _query(f"SELECT * FROM {tabla}")
            if not rows:
                continue

            csv_path = data_dir / f"{tabla}.csv"
            cols = list(rows[0].keys())

            with open(csv_path, "w", newline="", encoding="utf-8") as f:
                writer = csv.DictWriter(f, fieldnames=cols)
                writer.writeheader()
                writer.writerows(rows)

            exportados.append({"tabla": tabla, "filas": len(rows), "archivo": str(csv_path)})
        except Exception as e:
            errores.append({"tabla": tabla, "error": str(e)})

    return {
        "success": len(errores) == 0,
        "exportados": exportados,
        "errores": errores,
        "directorio": str(data_dir)
    }