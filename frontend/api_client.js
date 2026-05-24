/**
 * api_client.js  —  Conector entre el frontend Smart-Docente y la API Python
 *
 * Incluye este archivo en index.html ANTES de script.js:
 *   <script src="api_client.js"></script>
 *
 * Todas las funciones son async y retornan el JSON de la API.
 * Si la API no está disponible, el frontend sigue funcionando en modo local.
 */

const API_BASE = 'http://localhost:8000';

// ── Utilidad ────────────────────────────────────────────────────────────────
async function apiFetch(path, options = {}) {
    try {
        const res = await fetch(`${API_BASE}${path}`, {
            headers: { 'Content-Type': 'application/json' },
            ...options,
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ detail: res.statusText }));
            throw new Error(err.detail || `HTTP ${res.status}`);
        }
        return await res.json();
    } catch (e) {
        console.warn(`[API] Error en ${path}:`, e.message);
        return null;  // modo local como fallback
    }
}

// ── Health ──────────────────────────────────────────────────────────────────
async function apiHealth() {
    return await apiFetch('/health');
}

// ── ETL ─────────────────────────────────────────────────────────────────────
/**
 * Envía todas las tablas al backend para el ETL real.
 * @param {Object} stagingData - el objeto `staging` del script.js
 * @returns {Object|null} resultado ETL o null si falla
 */
async function apiRunETL(stagingData) {
    const payload = {};
    for (const [tabla, data] of Object.entries(stagingData)) {
        payload[tabla] = data || [];
    }
    return await apiFetch('/etl/run', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

// ── Data Warehouse ──────────────────────────────────────────────────────────
async function apiGetTable(tabla, limit = 200) {
    return await apiFetch(`/dw/${tabla}?limit=${limit}`);
}

async function apiGetTableCount(tabla) {
    return await apiFetch(`/dw/${tabla}/count`);
}

/** Carga todas las tablas del DW desde la API y las guarda en el objeto dw */
async function apiSyncDW() {
    const tablas = [
        'dim_facultad','dim_sede','dim_grado','dim_tiempo','dim_curso',
        'dim_escuela','dim_carrera','dim_docente','fact_desempeno'
    ];
    const resultados = await Promise.all(tablas.map(t => apiGetTable(t)));
    tablas.forEach((t, i) => {
        if (resultados[i]) dw[t] = resultados[i];
    });
}

// ── KPIs ─────────────────────────────────────────────────────────────────────
async function apiGetKPIs({ facultad_id, escuela_id, sede_id } = {}) {
    const params = new URLSearchParams();
    if (facultad_id && facultad_id !== 'all') params.set('facultad_id', facultad_id);
    if (escuela_id  && escuela_id  !== 'all') params.set('escuela_id',  escuela_id);
    if (sede_id     && sede_id     !== 'all') params.set('sede_id',     sede_id);
    const qs = params.toString();
    return await apiFetch(`/kpis${qs ? '?' + qs : ''}`);
}

async function apiGetTendencia() {
    return await apiFetch('/kpis/tendencia');
}

async function apiGetTopEscuelas(top = 5) {
    return await apiFetch(`/kpis/escuelas?top=${top}`);
}

async function apiGetDocentes(limit = 50) {
    return await apiFetch(`/kpis/docentes?limit=${limit}`);
}

// ── Machine Learning ─────────────────────────────────────────────────────────
async function apiTrainML() {
    return await apiFetch('/ml/train', { method: 'POST' });
}

async function apiPredictGlobal() {
    return await apiFetch('/ml/predict');
}

async function apiPredictOne(docente) {
    return await apiFetch('/ml/predict/one', {
        method: 'POST',
        body: JSON.stringify(docente),
    });
}

// ── Integración con el pipeline del frontend ─────────────────────────────────

/**
 * Llama a la API tras el ETL local y muestra el resultado en el log.
 * Reemplaza la lógica de `runETLAndNext` para usar el backend real.
 *
 * Uso en script.js — reemplaza la llamada a goToStep(4) al final de runETLAndNext:
 *
 *   const apiResult = await apiRunETL(staging);
 *   if (apiResult?.success) {
 *       await apiSyncDW();     // sobreescribe dw[] con datos del servidor
 *       addLog('✔ ETL persistido en SQL Server', 'ok');
 *   }
 *   goToStep(4);
 */

/**
 * Integra ML en el Paso 5.
 * Llama a esta función dentro de renderIALayer() para obtener predicciones reales.
 *
 *   const pred = await apiPredictGlobal();
 *   if (pred) {
 *       document.getElementById('ia-isd-pred').textContent = pred.promedio_isd;
 *       document.getElementById('ia-risk-count').textContent = pred.riesgo_count;
 *       // etc.
 *   }
 */

// ── Verificación al cargar ───────────────────────────────────────────────────
(async () => {
    const health = await apiHealth();
    if (health) {
        console.log(`%c[Smart-Docente API] ✔ Conectado — DB: ${health.database} | ML: ${health.ml_ready}`,
            'color: #27ae60; font-weight: bold');
    } else {
        console.warn('[Smart-Docente API] ⚠ Backend no disponible — modo local activado');
    }
})();
async function apiGetGraficosIA() {
    return await apiFetch('/ml/graficos');
}
async function apiExportarCSV() {
    return await apiFetch('/etl/exportar-csv', { method: 'POST' });
}