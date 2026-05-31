// ═══════════════════════════════════════════════════════════════════
//  SMART-DOCENTE — Motor de Pipeline BI Completo
//  Pasos: Login → Carga CSV → Staging → ETL → DW → IA → KPIs → PBI
// ═══════════════════════════════════════════════════════════════════

// ── Almacenamiento Global (Staging Area - Raw Data) ──
const staging = {
    dim_facultad: null, dim_sede: null, dim_grado: null,
    dim_tiempo: null, dim_curso: null, dim_escuela: null,
    dim_carrera: null, dim_docente: null, fact_desempeno: null
};

// ── Data Warehouse (datos limpios post-ETL) ──
const dw = {
    dim_facultad: [], dim_sede: [], dim_grado: [],
    dim_tiempo: [], dim_curso: [], dim_escuela: [],
    dim_carrera: [], dim_docente: [], fact_desempeno: []
};

// ── Schema de columnas esperadas ──
const SCHEMAS = {
    dim_facultad:  ['ID', 'Nom_Facultad'],
    dim_sede:      ['ID', 'Nom_Sede'],
    dim_grado:     ['ID', 'Nom_Grado'],
    dim_tiempo:    ['ID', 'Fecha', 'Semestre', 'Mes_Num', 'Anio'],
    dim_curso:     ['ID', 'Nombre', 'Créditos', 'id_facultad'],
    dim_escuela:   ['ID', 'Nom_Escuela', 'id_facultad'],
    dim_carrera:   ['ID', 'id_escuela', 'id_sede'],
    dim_docente:   ['ID', 'Nombre', 'Apellido', 'Genero', 'id_grado'],
    fact_desempeno:['id_docente','id_curso','id_tiempo','id_carrera',
                    'puntaje_isd','tasa_aprobacion','cumplimiento_silabo',
                    'uso_lms','riesgo_docente']
};

// ── Chart instances ──
let chartBarra, chartPie, chartTrend, chartSchool, chartLms, chartIaTrend;

// ── Estado del pipeline ──
let etlExecuted = false;
let iaYaProcesada = false;  // ← AGREGAR ESTA LÍNEA
let iaGraficosHTML = '';
// ════════════════════════════════════════
//  LOGIN
// ════════════════════════════════════════
function handleLogin() {
    const u = document.getElementById('user').value.trim();
    const p = document.getElementById('pass').value.trim();
    if (u === 'admin' && p === 'ucv2026') {
        document.getElementById('login-screen').classList.add('hidden');
        document.getElementById('dashboard').classList.remove('hidden');
    } else {
        const card = document.querySelector('.login-card');
        card.style.animation = 'shake 0.4s ease';
        setTimeout(() => card.style.animation = '', 400);
        alert('Credenciales incorrectas. Use admin / ucv2026');
    }
}

// Allow Enter key on login
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('pass')?.addEventListener('keydown', e => {
        if (e.key === 'Enter') handleLogin();
    });
});

// Add shake animation
const styleEl = document.createElement('style');
styleEl.textContent = `
@keyframes shake {
    0%,100%{transform:translateX(0)}
    20%{transform:translateX(-8px)}
    40%{transform:translateX(8px)}
    60%{transform:translateX(-6px)}
    80%{transform:translateX(6px)}
}`;
document.head.appendChild(styleEl);

// ════════════════════════════════════════
//  NAVEGACIÓN DE PASOS
// ════════════════════════════════════════
// ════════════════════════════════════════
//  NAVEGACIÓN DE PASOS
// ════════════════════════════════════════
let currentStep = 1;

function goToStep(n) {
    // Validación: no saltar si no hay datos
    if (n > 2 && !hayDatosCargados()) {
        alert('⚠ Carga al menos un archivo CSV antes de continuar.');
        return;
    }

    // Ocultar todas las secciones y desactivar nav
    document.querySelectorAll('.pipeline-section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.pipeline-step').forEach(s => { s.classList.remove('active'); });

    currentStep = n;
    document.getElementById(`section-step-${n}`)?.classList.add('active');
    document.getElementById(`step-nav-${n}`)?.classList.add('active');

    // Marcar pasos completados
    for (let i = 1; i < n; i++) {
        document.getElementById(`step-nav-${i}`)?.classList.add('done');
    }

    // ── Acciones al entrar en cada paso ──────────────────────────────────
    if (n === 2) renderStagingTable();
    if (n === 3) prepararETL();
    if (n === 4) renderDWView();
    
    // PASO 5: Prepara únicamente la vista vacía (Espera la acción del botón)
    if (n === 5) {
    const btn = document.getElementById('btn-ejecutar-ia');
    const container = document.getElementById('ia-graficos-container');
    
    if (iaGraficosHTML) {
        // Ya se procesó antes — restaurar gráficos y mantener botón verde
        container.innerHTML = iaGraficosHTML;
        btn.disabled = true;
        btn.style.backgroundColor = '#27ae60';
        btn.style.cursor = 'default';
        btn.innerHTML = `<i class="fas fa-check-circle"></i> IA PROCESADA EXITOSAMENTE`;
    } else {
        // Primera vez — estado inicial
        container.innerHTML = '';
        btn.disabled = false;
        btn.style.backgroundColor = '#ED1C24';
        btn.style.cursor = 'pointer';
        btn.innerHTML = `<i class="fas fa-brain"></i> PROCESAR INTELIGENCIA ARTIFICIAL EN LA NUBE`;
    }
}
    
    if (n === 6) inicializarCapaSemantica();

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── FUNCIÓN INDEPENDIENTE (AFUERA DE GOTOMETHOD) ───────────────────────────
// 🔥 ESTA FUNCIÓN SE ENCARGA DE PINTAR LAS IMÁGENES AL DETONAR EL BOTÓN
// ✅ ASÍ DEBE QUEDAR
function renderizarGraficosEnPantalla(graficos) {
    const container = document.getElementById('ia-graficos-container');
    if (!container) return;

    const nuevoHTML = graficos.map((g, i) => `
        <div style="background:white; border-radius:10px; padding:24px; box-shadow:0 4px 20px rgba(0,0,0,0.08); margin-bottom: 20px;">
            <div style="margin-bottom:14px;">
                <span style="background:#003366; color:white; font-size:0.7rem; padding:3px 10px; border-radius:4px; letter-spacing:2px;">PREGUNTA ${i+1} — PREDICTIVA</span>
            </div>
            <table style="width:100%; border-collapse:collapse; margin-bottom:20px; font-size:0.82rem;">
                <thead>
                    <tr style="background:#ED1C24; color:white;">
                        <th style="padding:8px 12px;">Caso de uso IA</th>
                        <th style="padding:8px 12px;">Pregunta predictiva</th>
                        <th style="padding:8px 12px;">Aprendizaje</th>
                        <th style="padding:8px 12px;">Algoritmo</th>
                        <th style="padding:8px 12px;">Exactitud / precisión real</th>
                    </tr>
                </thead>
                <tbody>
                    <tr style="background:#f9f9f9; text-align:center;">
                        <td style="padding:8px 12px;">Predicción de desempeño docente</td>
                        <td style="padding:8px 12px;">${g.pregunta}</td>
                        <td style="padding:8px 12px;">${g.aprendizaje}</td>
                        <td style="padding:8px 12px;">${g.algoritmo}</td>
                        <td style="padding:8px 12px; font-weight:700; color:#003366;">${g.exactitud}%</td>
                    </tr>
                </tbody>
            </table>
            <div style="text-align:center;">
                <img src="data:image/png;base64,${g.imagen}" style="max-width:100%; border-radius:8px; box-shadow:0 2px 8px rgba(0,0,0,0.1);">
            </div>
        </div>
    `).join('');

    container.innerHTML = nuevoHTML;   // ✅ ahora sí existe
    iaGraficosHTML = nuevoHTML;        // ✅ se guarda correctamente
}

function hayDatosCargados() {
    return Object.values(staging).some(v => v !== null);
}

// ════════════════════════════════════════
//  PASO 1: CARGA DE ARCHIVOS CSV
// ════════════════════════════════════════
function handleFileUpload(event, tableName) {
    const file = event.target.files[0];
    if (!file) return;

    const card = document.getElementById(`card-${tableName}`);
    const statusEl = document.getElementById(`status-${tableName}`);

    Papa.parse(file, {
        header: true,
        dynamicTyping: true,
        skipEmptyLines: true,
        complete: (result) => {
            const data = result.data;
            const schema = SCHEMAS[tableName];
            const headers = result.meta.fields || [];

            // Validar columnas mínimas
            const missingCols = schema.filter(col => !headers.some(h => h.trim() === col));

            if (missingCols.length > 0) {
                statusEl.innerHTML = `<i class="fas fa-times-circle"></i> Columnas faltantes: ${missingCols.join(', ')}`;
                statusEl.className = 'uc-status err';
                card.classList.add('error');
                card.classList.remove('loaded');
                return;
            }

            staging[tableName] = data;
            statusEl.innerHTML = `<i class="fas fa-check-circle"></i> ${data.length} filas OK`;
            statusEl.className = 'uc-status ok';
            card.classList.add('loaded');
            card.classList.remove('error');

            actualizarResumenCarga();
        },
        error: () => {
            statusEl.innerHTML = `<i class="fas fa-exclamation-circle"></i> Error al leer`;
            statusEl.className = 'uc-status err';
        }
    });
}

function actualizarResumenCarga() {
    const loaded = Object.values(staging).filter(v => v !== null).length;
    const total = 9;
    const pct = Math.round((loaded / total) * 100);

    document.getElementById('sb-count').textContent = `${loaded} / ${total}`;
    document.getElementById('sb-progress').style.width = `${pct}%`;

    const btn = document.getElementById('btn-step1-next');
    if (btn) btn.disabled = loaded === 0;
}

// ════════════════════════════════════════
//  PASO 2: STAGING AREA — Vista de tabla
// ════════════════════════════════════════
function renderStagingTable() {
    const sel = document.getElementById('staging-table-sel');
    if (!sel) return;
    const tableName = sel.value;
    const data = staging[tableName];
    const wrap = document.getElementById('staging-table-wrap');

    if (!data || data.length === 0) {
        wrap.innerHTML = `<div class="empty-state"><i class="fas fa-inbox"></i><br>No hay datos para <strong>${tableName}</strong>. Carga el archivo en el Paso 1.</div>`;
        return;
    }

    wrap.innerHTML = renderTable(data, tableName === 'fact_desempeno');
}

function renderTable(data, isFactTable = false) {
    if (!data || data.length === 0) return '<div class="empty-state">Sin datos</div>';
    const cols = Object.keys(data[0]);
    const maxRows = 200;
    const rows = data.slice(0, maxRows);

    let html = `<table class="data-table"><thead><tr>`;
    cols.forEach(c => { html += `<th>${c}</th>`; });
    html += `</tr></thead><tbody>`;

    rows.forEach(row => {
        html += '<tr>';
        cols.forEach(c => {
            const val = row[c];
            let cls = '';
            if (val === null || val === undefined || val === '') {
                html += `<td class="td-null">NULL</td>`;
                return;
            }
            if (typeof val === 'number') cls = 'td-num';
            if (c === 'riesgo_docente' && val == 1) cls = 'td-risk';
            html += `<td class="${cls}">${val}</td>`;
        });
        html += '</tr>';
    });

    html += `</tbody></table>`;
    if (data.length > maxRows) {
        html += `<div style="padding:8px 14px;font-size:0.75rem;color:#aaa;">Mostrando ${maxRows} de ${data.length} filas</div>`;
    }
    return html;
}

// ════════════════════════════════════════
//  PASO 3: ETL — Extracción, Transformación, Carga
// ════════════════════════════════════════
function prepararETL() {
    // EXTRACT stats
    const totalRows = Object.values(staging).reduce((sum, v) => sum + (v ? v.length : 0), 0);
    const tablasCargadas = Object.values(staging).filter(v => v !== null).length;

    document.getElementById('etl-total-rows').innerHTML = `Total registros leídos: <strong>${totalRows.toLocaleString()}</strong>`;
    document.getElementById('etl-total-tables').innerHTML = `Tablas cargadas: <strong>${tablasCargadas} / 9</strong>`;

    // Reset log
    const log = document.getElementById('validation-log');
    log.innerHTML = '<div class="log-line info">[SISTEMA] Listo para ejecutar análisis ETL. Presiona "Ejecutar ETL y Continuar".</div>';

    document.getElementById('etl-transform-body').innerHTML = '<div class="etl-stat">Presiona "Ejecutar ETL" para analizar...</div>';
    document.getElementById('etl-load-body').innerHTML = '<div class="etl-stat">Esperando transformación...</div>';
}

async function runETLAndNext() {
    const log = document.getElementById('validation-log');
    const transformBody = document.getElementById('etl-transform-body');
    const loadBody = document.getElementById('etl-load-body');
    const errBadge = document.getElementById('vl-errors');
    const okBadge = document.getElementById('vl-ok');

    log.innerHTML = '';
    let errCount = 0, okCount = 0;
    const logLines = [];

    function addLog(msg, type = 'info') {
        logLines.push({ msg, type });
        const ts = new Date().toLocaleTimeString('es-PE');
        const line = document.createElement('div');
        line.className = `log-line ${type}`;
        line.textContent = `[${ts}] ${msg}`;
        log.appendChild(line);
        log.scrollTop = log.scrollHeight;
    }

    addLog('════ INICIO ETL — PROCESO EXTRACT ════', 'header');
    await sleep(200);

    // ── EXTRACT ──
    for (const [tabla, data] of Object.entries(staging)) {
        if (data) {
            addLog(`✔ ${tabla}: ${data.length} registros extraídos`, 'ok');
            okCount++;
        } else {
            addLog(`⚠ ${tabla}: no cargado — se omitirá`, 'warn');
        }
        await sleep(60);
    }

    addLog('════ TRANSFORM — Limpieza y Validación ════', 'header');
    await sleep(200);

    let totalNulls = 0, totalDuplicates = 0, totalFixed = 0;

    // ── TRANSFORM ──
    for (const [tabla, data] of Object.entries(staging)) {
        if (!data) continue;
        const schema = SCHEMAS[tabla];

        let nullRows = 0, dupKeys = new Set(), dupCount = 0;
        const cleaned = [];
        const seenKeys = new Set();

        for (let i = 0; i < data.length; i++) {
            const row = { ...data[i] };
            let hasNull = false;

            // Limpiar strings y detectar nulos
            for (const col of schema) {
                if (row[col] === null || row[col] === undefined || row[col] === '') {
                    hasNull = true;
                    nullRows++;
                    totalNulls++;
                    // Aplicar valor por defecto para strings
                    if (col.startsWith('Nom_') || col === 'Nombre' || col === 'Apellido' || col === 'Semestre') {
                        row[col] = 'SIN_DATO';
                        totalFixed++;
                    }
                } else if (typeof row[col] === 'string') {
                    row[col] = row[col].trim();
                }
            }

            // Detectar duplicados por ID o PK compuesta
            let pk;
            if (tabla === 'fact_desempeno') {
                pk = `${row.id_carrera}_${row.id_curso}_${row.id_docente}_${row.id_tiempo}`;
            } else {
                pk = String(row['ID'] ?? i);
            }

            if (seenKeys.has(pk)) {
                dupCount++;
                totalDuplicates++;
                // UPDATE: reemplazar con el más reciente
                const idx = cleaned.findIndex(r => {
                    const k = tabla === 'fact_desempeno'
                        ? `${r.id_carrera}_${r.id_curso}_${r.id_docente}_${r.id_tiempo}`
                        : String(r['ID'] ?? '');
                    return k === pk;
                });
                if (idx >= 0) cleaned[idx] = row;
            } else {
                seenKeys.add(pk);
                cleaned.push(row);
            }
        }

        if (nullRows > 0) addLog(`  ↳ ${tabla}: ${nullRows} valores nulos → corregidos con default`, 'warn');
        if (dupCount > 0) addLog(`  ↳ ${tabla}: ${dupCount} duplicados → UPDATE aplicado`, 'warn');
        if (nullRows === 0 && dupCount === 0) addLog(`  ✔ ${tabla}: sin problemas detectados`, 'ok');

        // Guardar en DW
        dw[tabla] = cleaned;
        okCount++;
        await sleep(80);
    }

    // Resumen transform
    transformBody.innerHTML = `
        <div class="etl-stat ok"><i class="fas fa-check"></i> Limpieza completada</div>
        <div class="etl-stat warn"><i class="fas fa-exclamation-triangle"></i> ${totalNulls} nulos corregidos</div>
        <div class="etl-stat warn"><i class="fas fa-clone"></i> ${totalDuplicates} duplicados → UPDATE</div>
        <div class="etl-stat ok"><i class="fas fa-magic"></i> ${totalFixed} valores normalizados</div>
    `;

    addLog('════ LOAD — Escritura en Data Warehouse ════', 'header');
    await sleep(200);

    // ── LOAD ──
    let totalInserts = 0, totalUpdates = 0;
    for (const [tabla, data] of Object.entries(dw)) {
        if (!data || data.length === 0) continue;
        // En un entorno real aquí se harían INSERTs y UPDATEs
        // Simulamos conteo de nuevos vs existentes
        const inserts = data.length;
        totalInserts += inserts;
        addLog(`  ✔ ${tabla}: ${inserts} registros → INSERT/UPDATE ON CONFLICT`, 'ok');
        okCount++;
        await sleep(70);
    }

    loadBody.innerHTML = `
        <div class="etl-stat ok"><i class="fas fa-check-circle"></i> DW Poblado</div>
        <div class="etl-stat"><i class="fas fa-plus"></i> ${totalInserts} registros cargados</div>
        <div class="etl-stat ok"><i class="fas fa-sync"></i> Conflictos resueltos con UPDATE</div>
    `;

    addLog(`════ ETL COMPLETADO — ${okCount} operaciones OK, ${errCount} errores ════`, 'ok');

    errBadge.textContent = `${errCount} errores`;
    okBadge.textContent = `${okCount} ok`;
    etlExecuted = true;

    await sleep(600);

// ── Enviar al backend ──
addLog('════ ENVIANDO AL BACKEND ════', 'header');
const apiResult = await apiRunETL(staging);
if (apiResult?.success) {
    addLog(`✔ Persistido en SQLite — ${apiResult.total_rows} filas`, 'ok');
    addLog(`  ${apiResult.nulls_fixed} nulos corregidos, ${apiResult.duplicates} duplicados`, 'warn');
    await apiSyncDW();
    // Exportar CSVs limpios a carpeta data/
const exportResult = await apiExportarCSV();
if (exportResult?.success) {
    addLog(`✔ CSVs limpios exportados a carpeta data/ — ${exportResult.exportados.length} archivos`, 'ok');
} else {
    addLog('⚠ Error al exportar CSVs', 'warn');
}
    addLog('✔ DW sincronizado desde servidor', 'ok');
    apiTrainML().then(() => console.log('ML entrenado'));
} else {
    addLog('⚠ Backend no disponible — usando datos locales', 'warn');
}

goToStep(4);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ════════════════════════════════════════
//  PASO 4: DATA WAREHOUSE
// ════════════════════════════════════════
function renderDWView() {
    // Actualizar diagrama de nodos
    const counts = {
        fact:     dw.fact_desempeno.length,
        carrera:  dw.dim_carrera.length,
        escuela:  dw.dim_escuela.length,
        facultad: dw.dim_facultad.length,
        sede:     dw.dim_sede.length,
        docente:  dw.dim_docente.length,
        grado:    dw.dim_grado.length,
        curso:    dw.dim_curso.length,
        tiempo:   dw.dim_tiempo.length,
    };

    const setRows = (id, n) => {
        const el = document.getElementById(id);
        if (el) el.textContent = n > 0 ? `${n} filas` : '— filas';
    };

    setRows('sf-fact-rows', counts.fact);
    setRows('sf-carrera-rows', counts.carrera);
    setRows('sf-escuela-rows', counts.escuela);
    setRows('sf-facultad-rows', counts.facultad);
    setRows('sf-sede-rows', counts.sede);
    setRows('sf-docente-rows', counts.docente);
    setRows('sf-grado-rows', counts.grado);
    setRows('sf-curso-rows', counts.curso);
    setRows('sf-tiempo-rows', counts.tiempo);

    // Generar SQL representativo
    generarSQL();

    // Render tabla inicial
    renderDWTable();
}

function renderDWTable() {
    const sel = document.getElementById('dw-table-sel');
    if (!sel) return;
    const tableName = sel.value;
    const data = dw[tableName];
    const wrap = document.getElementById('dw-table-wrap');

    if (!data || data.length === 0) {
        wrap.innerHTML = `<div class="empty-state"><i class="fas fa-database"></i><br>No hay datos para <strong>${tableName}</strong> en el DW.</div>`;
        return;
    }

    wrap.innerHTML = renderTable(data);
}

function generarSQL() {
    const viewer = document.getElementById('sql-viewer');
    let sql = '';

    for (const [tabla, data] of Object.entries(dw)) {
        if (!data || data.length === 0) continue;
        const cols = SCHEMAS[tabla];

        // Muestra primeros 3 registros
        const sample = data.slice(0, 3);
        sample.forEach((row, idx) => {
            const vals = cols.map(c => {
                const v = row[c];
                if (v === null || v === undefined) return 'NULL';
                if (typeof v === 'string') return `'${v.replace(/'/g, "''")}'`;
                return v;
            });

            let pk;
            if (tabla === 'fact_desempeno') {
                pk = `id_carrera = ${row.id_carrera} AND id_curso = ${row.id_curso} AND id_docente = ${row.id_docente} AND id_tiempo = ${row.id_tiempo}`;
            } else {
                pk = `ID = ${row['ID']}`;
            }

            sql += `-- ${tabla} | registro ${idx + 1}\n`;
            sql += `INSERT INTO ${tabla} (${cols.join(', ')})\n`;
            sql += `VALUES (${vals.join(', ')})\n`;

            if (tabla === 'fact_desempeno') {
                sql += `ON CONFLICT (id_carrera, id_curso, id_docente, id_tiempo) DO UPDATE SET\n`;
                const updateCols = cols.filter(c => !['id_carrera','id_curso','id_docente','id_tiempo'].includes(c));
                sql += `  ` + updateCols.map(c => {
                    const v = row[c];
                    if (v === null || v === undefined) return `${c} = NULL`;
                    if (typeof v === 'string') return `${c} = '${v}'`;
                    return `${c} = ${v}`;
                }).join(',\n  ') + `;\n\n`;
            } else {
                sql += `ON CONFLICT (ID) DO UPDATE SET\n`;
                const updateCols = cols.filter(c => c !== 'ID');
                sql += `  ` + updateCols.map(c => {
                    const v = row[c];
                    if (v === null || v === undefined) return `${c} = NULL`;
                    if (typeof v === 'string') return `${c} = '${v}'`;
                    return `${c} = ${v}`;
                }).join(',\n  ') + `;\n\n`;
            }
        });

        if (data.length > 3) {
            sql += `-- ... y ${data.length - 3} registros más en ${tabla}\n\n`;
        }
    }

    viewer.textContent = sql || '-- Sin datos cargados aún.';
}

// ════════════════════════════════════════
//  PASO 5: CAPA IA
// ════════════════════════════════════════
async function renderIALayer() {
    const container = document.getElementById('ia-graficos-container');
    if (!container) return;
    container.innerHTML = '<div style="text-align:center;padding:40px;color:#aaa"><i class="fas fa-spinner fa-spin fa-2x"></i><br><br>Generando análisis predictivo con Python...</div>';

    const res = await apiGetGraficosIA();
    if (!res?.graficos?.length) {
        container.innerHTML = '<div class="empty-state">No hay datos suficientes para generar predicciones.</div>';
        return;
    }

    container.innerHTML = res.graficos.map((g, i) => `
        <div style="background:white;border-radius:10px;padding:24px;box-shadow:0 4px 20px rgba(0,0,0,0.08);">
            <div style="margin-bottom:14px;">
                <span style="background:#003366;color:white;font-size:0.7rem;padding:3px 10px;border-radius:4px;letter-spacing:2px;">PREGUNTA ${i+1} — PREDICTIVA</span>
            </div>
            <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:0.82rem;">
                <thead>
                    <tr style="background:#ED1C24;color:white;">
                        <th style="padding:8px 12px;">Caso de uso IA</th>
                        <th style="padding:8px 12px;">Pregunta predictiva</th>
                        <th style="padding:8px 12px;">Aprendizaje</th>
                        <th style="padding:8px 12px;">Algoritmo</th>
                        <th style="padding:8px 12px;">Exactitud / precisión real</th>
                    </tr>
                </thead>
                <tbody>
                    <tr style="background:#f9f9f9;text-align:center;">
                        <td style="padding:8px 12px;">Predicción de desempeño docente</td>
                        <td style="padding:8px 12px;">${g.pregunta}</td>
                        <td style="padding:8px 12px;">${g.aprendizaje}</td>
                        <td style="padding:8px 12px;">${g.algoritmo}</td>
                        <td style="padding:8px 12px;font-weight:700;color:#003366;">${g.exactitud}%</td>
                    </tr>
                </tbody>
            </table>
            <div style="text-align:center;">
                <img src="data:image/png;base64,${g.imagen}" style="max-width:100%;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,0.1);">
            </div>
        </div>
    `).join('');
}

// ════════════════════════════════════════
//  PASO 6: CAPA SEMÁNTICA (KPIs + Charts)
// ════════════════════════════════════════
function inicializarCapaSemantica() {
    // Poblar filtros
    construirSelectoresBI();
}

function construirSelectoresBI() {
    const selF = document.getElementById('selFacultad');
    const selS = document.getElementById('selSede');
    if (!selF || !selS) return;

    selF.innerHTML = '<option value="all">Todas las Facultades</option>';
    selS.innerHTML = '<option value="all">Todas las Sedes</option>';

    dw.dim_facultad.forEach(f => {
        if (f.ID) {
            const opt = document.createElement('option');
            opt.value = f.ID; opt.text = f.Nom_Facultad;
            selF.add(opt);
        }
    });

    dw.dim_sede.forEach(s => {
        if (s.ID) {
            const opt = document.createElement('option');
            opt.value = s.ID; opt.text = s.Nom_Sede;
            selS.add(opt);
        }
    });

    actualizarFiltrosEscuela();
}

function actualizarFiltrosEscuela() {
    const facultadID = document.getElementById('selFacultad')?.value || 'all';
    const selC = document.getElementById('selCarrera');
    if (!selC) return;
    selC.innerHTML = '<option value="all">Todas las Carreras</option>';

    dw.dim_escuela.forEach(e => {
        if (e.ID && (facultadID === 'all' || e.id_facultad == facultadID)) {
            const opt = document.createElement('option');
            opt.value = e.ID; opt.text = e.Nom_Escuela;
            selC.add(opt);
        }
    });

    aplicarFiltros();
}

async function aplicarFiltros() {
    const facultadID = document.getElementById('selFacultad')?.value || 'all';
    const escuelaID  = document.getElementById('selCarrera')?.value || 'all';
    const sedeID     = document.getElementById('selSede')?.value || 'all';

    // Intentar obtener KPIs del backend
    const apiKPIs = await apiGetKPIs({ facultad_id: facultadID, escuela_id: escuelaID, sede_id: sedeID });

    if (apiKPIs) {
        document.getElementById('kpi-isd').textContent   = apiKPIs.promedio_isd.toFixed(2);
        document.getElementById('kpi-aprob').textContent = Math.round(apiKPIs.promedio_aprob) + '%';
        document.getElementById('kpi-riesgo').textContent = apiKPIs.riesgo_count;

        const pred = document.getElementById('kpi-pred');
        if (apiKPIs.promedio_isd < 3.5 || apiKPIs.promedio_aprob < 60) {
            pred.textContent = 'RIESGO CRÍTICO';
            pred.style.color = '#ED1C24';
        } else {
            pred.textContent = 'ÓPTIMO / ESTABLE';
            pred.style.color = '#003366';
        }
    }

    // Los gráficos siempre usan datos locales para las visualizaciones
    const hechosFiltrados = dw.fact_desempeno.filter(h => {
        if (!h.id_carrera) return false;
        const carrera = dw.dim_carrera.find(c => c.ID == h.id_carrera);
        if (!carrera) return false;
        const escuela = dw.dim_escuela.find(e => e.ID == carrera.id_escuela);
        const cumpleFacultad = facultadID === 'all' || (escuela && escuela.id_facultad == facultadID);
        const cumpleEscuela  = escuelaID === 'all' || carrera.id_escuela == escuelaID;
        const cumpleSede     = sedeID === 'all' || carrera.id_sede == sedeID;
        return cumpleFacultad && cumpleEscuela && cumpleSede;
    });

    renderizarMatrizVisual(hechosFiltrados);
}

function evaluarMetricasYVisualizar(datos) {
    const total = datos.length || 1;
    const promedioISD   = datos.reduce((a, b) => a + (b.puntaje_isd || 0), 0) / total;
    const promedioAprob = datos.reduce((a, b) => a + (b.tasa_aprobacion || 0), 0) / total;
    const riesgo = datos.filter(d => d.riesgo_docente == 1).length;

    document.getElementById('kpi-isd').textContent   = promedioISD.toFixed(2);
    document.getElementById('kpi-aprob').textContent  = Math.round(promedioAprob) + '%';
    document.getElementById('kpi-riesgo').textContent = riesgo;

    const pred = document.getElementById('kpi-pred');
    if (promedioISD < 3.5 || promedioAprob < 60) {
        pred.textContent = 'RIESGO CRÍTICO';
        pred.style.color = '#ED1C24';
    } else {
        pred.textContent = 'ÓPTIMO / ESTABLE';
        pred.style.color = '#003366';
    }

    renderizarMatrizVisual(datos);
}

function renderizarMatrizVisual(datos) {
    if (chartBarra)  chartBarra.destroy();
    if (chartPie)    chartPie.destroy();
    if (chartTrend)  chartTrend.destroy();
    if (chartSchool) chartSchool.destroy();
    if (chartLms)    chartLms.destroy();

    const muestra = datos.slice(0, 20);

    // G1: ISD vs Aprobación por docente
    const g1 = document.getElementById('mainChart');
    if (g1) {
        chartBarra = new Chart(g1.getContext('2d'), {
            type: 'bar',
            data: {
                labels: muestra.map(d => {
                    const doc = dw.dim_docente.find(x => x.ID == d.id_docente);
                    return doc ? `${doc.Nombre} ${doc.Apellido}` : `Docente ${d.id_docente}`;
                }),
                datasets: [
                    { label: 'Puntaje ISD', data: muestra.map(d => d.puntaje_isd), backgroundColor: '#003366', yAxisID: 'y' },
                    { label: '% Aprobación', data: muestra.map(d => d.tasa_aprobacion), backgroundColor: '#ED1C24', yAxisID: 'y1' }
                ]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                scales: {
                    y:  { type: 'linear', position: 'left',  min: 0, max: 5,   title: { display: true, text: 'ISD' } },
                    y1: { type: 'linear', position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, title: { display: true, text: 'Aprobación (%)' } }
                }
            }
        });
    }

    // G2: Pie riesgo
    const g2 = document.getElementById('pieChart');
    if (g2) {
        const enRiesgo = datos.filter(d => d.riesgo_docente == 1).length;
        chartPie = new Chart(g2.getContext('2d'), {
            type: 'doughnut',
            data: {
                labels: ['Críticos', 'Estables'],
                datasets: [{ data: [enRiesgo, datos.length - enRiesgo], backgroundColor: ['#ED1C24', '#003366'] }]
            },
            options: { responsive: true, maintainAspectRatio: false }
        });
    }

    // G3: Tendencia mensual
    const g3 = document.getElementById('trendChart');
    if (g3) {
        const meses = ['Marzo', 'Abril', 'Mayo', 'Junio (Proy)'];
        const total = datos.length || 1;
        const avgISD = datos.reduce((a, b) => a + (b.puntaje_isd || 0), 0) / total;
        const vals = [1,2,3,4].map(m => {
            const f = datos.filter(d => {
                const t = dw.dim_tiempo.find(tm => tm.ID == d.id_tiempo);
                return t && t.Mes_Num == m;
            });
            return f.length ? f.reduce((s, r) => s + r.puntaje_isd, 0) / f.length : (avgISD + (m-2)*0.05);
        });
        chartTrend = new Chart(g3.getContext('2d'), {
            type: 'line',
            data: {
                labels: meses,
                datasets: [{
                    label: 'ISD Promedio', data: vals,
                    borderColor: '#003366', backgroundColor: 'rgba(0,51,102,0.08)',
                    fill: true, tension: 0.2,
                    segment: {
                        borderDash: ctx => ctx.p1DataIndex === 3 ? [6,6] : undefined,
                        borderColor: ctx => ctx.p1DataIndex === 3 ? '#ED1C24' : undefined
                    }
                }]
            },
            options: { responsive: true, maintainAspectRatio: false, scales: { y: { min: 0, max: 5 } } }
        });
    }

    // G4: Top escuelas por ISD
    const g4 = document.getElementById('schoolChart');
    if (g4) {
        const promedios = dw.dim_escuela.map(esc => {
            const carreraIds = dw.dim_carrera.filter(c => c.id_escuela == esc.ID).map(c => c.ID);
            const hechos = datos.filter(h => carreraIds.includes(h.id_carrera));
            const prom = hechos.length ? hechos.reduce((s, h) => s + h.puntaje_isd, 0) / hechos.length : 0;
            return { nombre: esc.Nom_Escuela, valor: prom };
        }).filter(e => e.valor > 0).sort((a, b) => b.valor - a.valor).slice(0, 5);

        chartSchool = new Chart(g4.getContext('2d'), {
            type: 'bar',
            data: {
                labels: promedios.map(e => e.nombre),
                datasets: [{ label: 'ISD Promedio', data: promedios.map(e => e.valor), backgroundColor: '#003366' }]
            },
            options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, scales: { x: { min: 0, max: 5 } } }
        });
    }

    // G5: LMS vs Sílabo
    const g5 = document.getElementById('lmsChart');
    if (g5) {
        chartLms = new Chart(g5.getContext('2d'), {
            type: 'line',
            data: {
                labels: muestra.map((_, i) => `Docente ${i+1}`),
                datasets: [
                    { label: 'Uso LMS (%)', data: muestra.map(d => d.uso_lms), borderColor: '#ED1C24', fill: false, tension: 0.1 },
                    { label: 'Avance Sílabo (%)', data: muestra.map(d => d.cumplimiento_silabo), borderColor: '#003366', fill: false, tension: 0.1 }
                ]
            },
            options: { responsive: true, maintainAspectRatio: false, scales: { y: { min: 0, max: 100 } } }
        });
    }
}

// ════════════════════════════════════════
//  PASO 7: POWER BI — Exportar y Abrir
// ════════════════════════════════════════
function exportarParaPowerBI() {
    const status = document.getElementById('pbi-status');
    status.textContent = '⏳ Generando archivos CSV para Power BI...';

    setTimeout(() => {
        let exported = 0;
        for (const [tabla, data] of Object.entries(dw)) {
            if (!data || data.length === 0) continue;
            const cols = Object.keys(data[0]);
            const csvContent = [
                cols.join(','),
                ...data.map(row => cols.map(c => {
                    const v = row[c];
                    if (v === null || v === undefined) return '';
                    if (typeof v === 'string' && v.includes(',')) return `"${v}"`;
                    return v;
                }).join(','))
            ].join('\n');

            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = `${tabla}.csv`; a.click();
            URL.revokeObjectURL(url);
            exported++;
        }
        status.textContent = `✅ ${exported} archivos CSV exportados — listo para importar en Power BI Desktop.`;
    }, 300);
}

function abrirPowerBI() {
    const statusDiv = document.getElementById('pbi-status');
    if (statusDiv) {
        statusDiv.innerHTML = "<p style='color: #22c55e;'><i class='fas fa-file-download'></i> Descargando plantilla del Modelo Semántico...</p>";
    }

    // Ruta al archivo de Power BI que vas a incluir en tu proyecto
    // Puede ser 'reporte_smart_docente.pbix' o una plantilla '.pbit'
    const urlReporte = 'reporte_smart_docente.pbix'; 

    // Creamos un enlace temporal para forzar la descarga limpia
    const link = document.createElement('a');
    link.href = urlReporte;
    link.download = 'Smart_Docente_Pipeline.pbix';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}
