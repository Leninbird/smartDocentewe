"""
schemas.py  —  Modelos Pydantic para validación de payloads.
"""
from pydantic import BaseModel, Field
from typing import Optional, List


# ── Dimensiones ────────────────────────────────────────────────────────────

class DimFacultad(BaseModel):
    ID: int
    Nom_Facultad: str

class DimSede(BaseModel):
    ID: int
    Nom_Sede: str

class DimGrado(BaseModel):
    ID: int
    Nom_Grado: str

class DimTiempo(BaseModel):
    ID: int
    Fecha: str          # "YYYY-MM-DD"
    Año: int
    Mes_Num: int
    Semestre: str

class DimCurso(BaseModel):
    ID: int
    Nombre: str
    Créditos: int

class DimEscuela(BaseModel):
    ID: int
    Nom_Escuela: str
    id_facultad: int

class DimCarrera(BaseModel):
    ID: int
    id_escuela: int
    id_sede: int

class DimDocente(BaseModel):
    ID: int
    Nombre: str
    Apellido: str
    Género: str
    id_grado: int


# ── Tabla de Hechos ────────────────────────────────────────────────────────

class FactDesempeno(BaseModel):
    id_carrera:          int
    id_curso:            int
    id_docente:          int
    id_tiempo:           int
    cumplimiento_silabo: Optional[float] = None
    puntaje_isd:         Optional[float] = None
    riesgo_docente:      Optional[int]   = None
    tasa_aprobacion:     Optional[float] = None
    uso_lms:             Optional[float] = None


# ── Payloads del pipeline ─────────────────────────────────────────────────

class ETLPayload(BaseModel):
    """Cuerpo recibido en POST /etl/run — contiene todas las tablas."""
    dim_facultad:   List[DimFacultad]   = []
    dim_sede:       List[DimSede]       = []
    dim_grado:      List[DimGrado]      = []
    dim_tiempo:     List[DimTiempo]     = []
    dim_curso:      List[DimCurso]      = []
    dim_escuela:    List[DimEscuela]    = []
    dim_carrera:    List[DimCarrera]    = []
    dim_docente:    List[DimDocente]    = []
    fact_desempeno: List[FactDesempeno] = []


# ── Respuestas ─────────────────────────────────────────────────────────────

class ETLResult(BaseModel):
    success:     bool
    total_rows:  int
    nulls_fixed: int
    duplicates:  int
    log:         List[str]

class KPIResult(BaseModel):
    promedio_isd:    float
    promedio_aprob:  float
    riesgo_count:    int
    riesgo_pct:      float
    total_registros: int

class MLPrediction(BaseModel):
    prediccion_isd:       float
    proyeccion_siguiente: float
    riesgo_clasificado:   int      # 0 = estable, 1 = crítico
    probabilidad_riesgo:  float
    tendencia_lms:        float