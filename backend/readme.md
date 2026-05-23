# Smart-Docente — Backend Python

## Stack
- **FastAPI** — API REST
- **pyodbc** — Conexión a SQL Server
- **pandas** — ETL y KPIs
- **scikit-learn** — ML (RandomForest, GradientBoosting, KMeans)
- **uvicorn** — Servidor ASGI

---

## 1. Requisitos previos

| Herramienta | Versión mínima |
|---|---|
| Python | 3.11+ |
| SQL Server | 2017+ (o Express) |
| ODBC Driver for SQL Server | 17 o 18 |

**Instalar ODBC Driver (Windows):**
Descargar de https://learn.microsoft.com/es-es/sql/connect/odbc/download-odbc-driver-for-sql-server

---

## 2. Instalación

```bash
# 1. Clonar / copiar la carpeta
cd smart_docente_backend

# 2. Crear entorno virtual
python -m venv venv
venv\Scripts\activate        # Windows
# source venv/bin/activate   # Linux/Mac

# 3. Instalar dependencias
pip install -r requirements.txt
```

---

## 3. Configurar la base de datos

### 3.1 Crear la base de datos en SQL Server
```sql
CREATE DATABASE smart_docente_dw;
```

### 3.2 Configurar el archivo .env
Edita `.env` con tus credenciales:
```
DB_SERVER=localhost\SQLEXPRESS   # o el nombre de tu instancia
DB_NAME=smart_docente_dw
DB_USER=sa
DB_PASSWORD=TuPassword
DB_DRIVER=ODBC Driver 17 for SQL Server
ALLOWED_ORIGIN=http://localhost:5500
```

Las tablas se crean automáticamente al iniciar la API (no necesitas correr SQL manualmente).

---

## 4. Iniciar la API

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

La API queda en: **http://localhost:8000**
Documentación interactiva: **http://localhost:8000/docs**

---

## 5. Conectar con el frontend

En `index.html`, agrega **antes** de `script.js`:
```html
<script src="api_client.js"></script>
```

Copia `api_client.js` a la carpeta del frontend.

### Modificar `runETLAndNext()` en script.js
Al final de la función, antes de `goToStep(4)`, agrega:
```javascript
// Enviar datos al backend para persistir en SQL Server
const apiResult = await apiRunETL(staging);
if (apiResult?.success) {
    addLog(`✔ ETL persistido en SQL Server — ${apiResult.total_rows} filas`, 'ok');
    addLog(`  ${apiResult.nulls_fixed} nulos corregidos, ${apiResult.duplicates} duplicados`, 'warn');
    await apiSyncDW();  // sincronizar dw[] con datos del servidor
    // Entrenar modelos ML con los datos nuevos
    apiTrainML().then(r => console.log('ML entrenado:', r));
} else {
    addLog('⚠ Backend no disponible — usando datos locales', 'warn');
}
```

### Modificar `renderIALayer()` en script.js
Al inicio de la función, agrega:
```javascript
const mlData = await apiPredictGlobal();
if (mlData) {
    document.getElementById('ia-isd-pred').textContent   = mlData.promedio_isd;
    document.getElementById('ia-risk-count').textContent = mlData.riesgo_count;
    document.getElementById('ia-risk-pct').textContent   = `${mlData.riesgo_pct}% del total`;
    document.getElementById('ia-aprob-pred').textContent = `${Math.round(mlData.promedio_aprob)}%`;
    document.getElementById('ia-lms-pred').textContent   = `${Math.round(mlData.promedio_lms)}%`;
    document.getElementById('ia-isd-trend').textContent  = `Proyección: ${mlData.proyeccion_isd} próximo ciclo`;
    return;  // usar datos del backend en vez del cálculo local
}
// fallback: lógica local existente...
```

---

## 6. Endpoints disponibles

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/health` | Estado de API y DB |
| POST | `/etl/run` | Ejecutar ETL completo |
| GET | `/dw/{tabla}` | Ver datos de una tabla |
| GET | `/dw/{tabla}/count` | Contar filas |
| GET | `/kpis` | KPIs globales (con filtros) |
| GET | `/kpis/tendencia` | Tendencia mensual ISD |
| GET | `/kpis/escuelas` | Top escuelas por ISD |
| GET | `/kpis/docentes` | Detalle de docentes |
| POST | `/ml/train` | Entrenar modelos ML |
| GET | `/ml/predict` | Predicciones globales |
| POST | `/ml/predict/one` | Predecir un docente |

Documentación interactiva completa en `/docs` (Swagger UI).

---

## 7. Flujo completo

```
Frontend (CSV Upload)
        ↓  POST /etl/run  (JSON con las 9 tablas)
    FastAPI
        ↓  ETL: limpieza + dedup
    SQL Server (MERGE / upsert)
        ↓  GET /kpis, /ml/predict
    Frontend (Pasos 5 y 6)
```

---

## 8. Para producción

- Cambiar `reload=True` por `workers=4` en uvicorn
- Agregar autenticación JWT (fastapi-users o python-jose)
- Usar `pyodbc` con pool de conexiones (o SQLAlchemy)
- Desplegar detrás de nginx con SSL