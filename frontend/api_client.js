/**
 * api_client.js  —  Conector híbrido entre el frontend Smart-Docente, API Local e IA en Google Colab
 *
 * Incluye este archivo en index.html ANTES de script.js:
 * <script src="api_client.js"></script>
 */

const API_BASE = 'http://localhost:8000';

// 🔗 URL pública de Ngrok generada en tu Google Colab
const API_COLAB = 'https://nebulizer-marxism-outing.ngrok-free.dev';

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

// ── Capa de Gráficos IA Forzada y Corregida ─────────────────────────────────
async function apiGetGraficosIA() {
    if (API_COLAB && !API_COLAB.includes('CAMBIA_ESTO')) {
        try {
            console.log(`%c[API-IA] 🚀 Intentando conectar con Google Colab: ${API_COLAB}/ml/graficos`, "color: #3498db; font-weight: bold;");
            
            const response = await fetch(`${API_COLAB}/ml/graficos`, {
                method: 'GET',
                headers: { 'Content-Type': 'application/json' }
            });
            
            if (response.ok) {
                const data = await response.json();
                console.log("%c[API-IA] ✔ ¡Éxito! Datos y gráficos obtenidos desde Colab.", "color: #2ecc71; font-weight: bold;");
                return data;
            }
            
            throw new Error(`Colab respondió con HTTP ${response.status}`);
        } catch (e) {
            console.error("%c[API-IA] ❌ Error real en la conexión con Colab:", "color: #e74c3c; font-weight: bold;", e.message);
        }
    }

    // Fallback: Si el backend local (VS Code) está encendido, lo busca ahí como segunda opción
    console.warn("[API-IA] ⚠ Usando el backend local (localhost:8000) como respaldo.");
    return await apiFetch('/ml/graficos');
}

async function apiExportarCSV() {
    return await apiFetch('/etl/exportar-csv', { method: 'POST' });
}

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