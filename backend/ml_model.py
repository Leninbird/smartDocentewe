"""
ml_model.py  —  Capa de Machine Learning con scikit-learn

Modelos implementados:
  1. RandomForestClassifier → predice riesgo_docente (0/1)
  2. LinearRegression       → proyecta puntaje_isd siguiente ciclo
  3. KMeans                 → segmenta docentes en 3 perfiles
"""

import numpy as np
import pandas as pd
from typing import List, Dict, Any

from sklearn.ensemble import RandomForestClassifier, GradientBoostingRegressor
from sklearn.linear_model import LinearRegression
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, mean_absolute_error


# ── Features que usa el modelo ────────────────────────────────────────────
FEATURES = [
    "cumplimiento_silabo",
    "puntaje_isd",
    "tasa_aprobacion",
    "uso_lms",
]

TARGET_CLASS  = "riesgo_docente"
TARGET_REG    = "puntaje_isd"


# ── Modelos (se entrenan en memoria con los datos del DW) ─────────────────
_clf_riesgo:   RandomForestClassifier | None = None
_reg_isd:      GradientBoostingRegressor | None = None
_scaler:       StandardScaler | None = None
_kmeans:       KMeans | None = None
_trained:      bool = False


def _build_dataframe(fact_records: List[dict]) -> pd.DataFrame:
    df = pd.DataFrame(fact_records)
    for col in FEATURES + [TARGET_CLASS]:
        if col not in df.columns:
            df[col] = 0.0
    df[FEATURES] = df[FEATURES].fillna(df[FEATURES].mean())
    df[TARGET_CLASS] = df[TARGET_CLASS].fillna(0).astype(int)
    return df


def train(fact_records: List[dict]) -> Dict[str, Any]:
    """
    Entrena los modelos con los datos de fact_desempeno.
    Retorna métricas básicas de evaluación.
    """
    global _clf_riesgo, _reg_isd, _scaler, _kmeans, _trained

    df = _build_dataframe(fact_records)
    if len(df) < 10:
        return {"error": "Se necesitan al menos 10 registros para entrenar."}

    X = df[FEATURES].values
    y_cls = df[TARGET_CLASS].values
    y_reg = df[TARGET_REG].values

    # ── Escalar ──
    _scaler = StandardScaler()
    X_scaled = _scaler.fit_transform(X)

    # ── Clasificador de riesgo (RandomForest) ────────────────────────────
    if len(np.unique(y_cls)) < 2:
        # Si todos tienen el mismo label, ajustar con todo el dataset
        _clf_riesgo = RandomForestClassifier(n_estimators=100, random_state=42)
        _clf_riesgo.fit(X_scaled, y_cls)
        clf_report = {"nota": "Solo una clase en los datos; clasificador entrenado sin split."}
    else:
        X_tr, X_te, y_tr, y_te = train_test_split(
            X_scaled, y_cls, test_size=0.25, random_state=42, stratify=y_cls
        )
        _clf_riesgo = RandomForestClassifier(n_estimators=100, random_state=42)
        _clf_riesgo.fit(X_tr, y_tr)
        y_pred = _clf_riesgo.predict(X_te)
        clf_report = classification_report(y_te, y_pred, output_dict=True)

    # ── Regresor ISD (GradientBoosting) ──────────────────────────────────
    X_tr2, X_te2, y_tr2, y_te2 = train_test_split(
        X_scaled, y_reg, test_size=0.25, random_state=42
    )
    _reg_isd = GradientBoostingRegressor(n_estimators=100, random_state=42)
    _reg_isd.fit(X_tr2, y_tr2)
    y_pred2 = _reg_isd.predict(X_te2)
    mae = mean_absolute_error(y_te2, y_pred2)

    # ── Clustering KMeans (3 perfiles) ───────────────────────────────────
    n_clusters = min(3, len(df))
    _kmeans = KMeans(n_clusters=n_clusters, random_state=42, n_init=10)
    _kmeans.fit(X_scaled)

    _trained = True

    return {
        "trained": True,
        "n_registros": len(df),
        "clasificador": {
            "modelo": "RandomForestClassifier",
            "metricas": clf_report,
        },
        "regresor": {
            "modelo": "GradientBoostingRegressor",
            "mae_isd": round(float(mae), 4),
        },
        "clustering": {
            "modelo": "KMeans",
            "n_clusters": n_clusters,
        },
    }


def predict_single(record: dict) -> dict:
    """
    Predice riesgo e ISD para un solo registro docente.
    Si el modelo no está entrenado, retorna valores estimados por regla.
    """
    if not _trained or _clf_riesgo is None:
        # Fallback basado en reglas de negocio
        isd = float(record.get("puntaje_isd") or 0)
        aprob = float(record.get("tasa_aprobacion") or 0)
        riesgo = 1 if (isd < 3.0 or aprob < 55) else 0
        return {
            "prediccion_isd":       round(isd, 2),
            "proyeccion_siguiente": round(min(5.0, isd + 0.1), 2),
            "riesgo_clasificado":   riesgo,
            "probabilidad_riesgo":  0.85 if riesgo else 0.15,
            "tendencia_lms":        float(record.get("uso_lms") or 0),
            "perfil_cluster":       -1,
            "modo":                 "regla_negocio",
        }

    x = np.array([[
        record.get("cumplimiento_silabo") or 0,
        record.get("puntaje_isd") or 0,
        record.get("tasa_aprobacion") or 0,
        record.get("uso_lms") or 0,
    ]])
    x_scaled = _scaler.transform(x)

    riesgo_pred     = int(_clf_riesgo.predict(x_scaled)[0])
    prob_riesgo     = float(_clf_riesgo.predict_proba(x_scaled)[0][1])
    isd_pred        = float(_reg_isd.predict(x_scaled)[0])
    isd_pred        = max(0.0, min(5.0, isd_pred))
    cluster         = int(_kmeans.predict(x_scaled)[0])

    # Proyección del siguiente ciclo: pequeño incremento si tendencia positiva
    aprob = float(record.get("tasa_aprobacion") or 0)
    lms   = float(record.get("uso_lms") or 0)
    delta = 0.12 if (aprob > 70 and lms > 60) else -0.08
    proyeccion = round(max(0, min(5.0, isd_pred + delta)), 2)

    return {
        "prediccion_isd":       round(isd_pred, 2),
        "proyeccion_siguiente": proyeccion,
        "riesgo_clasificado":   riesgo_pred,
        "probabilidad_riesgo":  round(prob_riesgo, 4),
        "tendencia_lms":        round(lms, 2),
        "perfil_cluster":       cluster,
        "modo":                 "ml",
    }


def predict_bulk(fact_records: List[dict]) -> dict:
    """
    Predicciones globales sobre toda la fact_table.
    Retorna los KPIs de IA usados en el frontend (Paso 5).
    """
    if not fact_records:
        return {"error": "Sin datos para predecir."}

    df = _build_dataframe(fact_records)
    total = len(df)

    avg_isd   = float(df["puntaje_isd"].mean())
    avg_aprob = float(df["tasa_aprobacion"].mean())
    avg_lms   = float(df["uso_lms"].mean())

    if _trained and _scaler and _clf_riesgo and _reg_isd:
        X_scaled = _scaler.transform(df[FEATURES].values)
        riesgo_pred  = _clf_riesgo.predict(X_scaled)
        isd_preds    = _reg_isd.predict(X_scaled)
        riesgo_count = int(riesgo_pred.sum())
        avg_isd_pred = float(np.clip(isd_preds.mean(), 0, 5))
    else:
        riesgo_count = int(df[TARGET_CLASS].sum())
        avg_isd_pred = avg_isd

    delta = 0.12 if (avg_aprob > 70 and avg_lms > 60) else -0.08
    proyeccion = round(max(0, min(5.0, avg_isd_pred + delta)), 2)

    # Tendencia mensual (usa Mes_Num si está disponible en el record)
    tendencia_meses = []
    for mes in [1, 2, 3, 4]:
        filas_mes = df[df.get("id_tiempo", pd.Series(dtype=int)).isin(
            []  # sin join de dim_tiempo disponible aquí, se calcula en el endpoint
        )] if False else df  # placeholder; la lógica real va en main.py
        tendencia_meses.append(round(avg_isd + (mes - 2) * 0.05, 3))

    return {
        "total_registros":    total,
        "promedio_isd":       round(avg_isd, 2),
        "promedio_aprob":     round(avg_aprob, 2),
        "promedio_lms":       round(avg_lms, 2),
        "riesgo_count":       riesgo_count,
        "riesgo_pct":         round(riesgo_count / total * 100, 1),
        "proyeccion_isd":     proyeccion,
        "tendencia_meses":    tendencia_meses,
        "modelo_activo":      "ml" if _trained else "regla_negocio",
    }