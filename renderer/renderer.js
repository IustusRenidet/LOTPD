const $ = (id) => document.getElementById(id);

// ─── Detección de entorno ─────────────────────────────────────────────────────
function isElectron() {
  return typeof window !== "undefined" && typeof window.api !== "undefined";
}

// ─── API unificada (Electron IPC o HTTP REST) ─────────────────────────────────
function createBrowserApi() {
  const BASE = (() => {
    if (typeof window !== "undefined") {
      const { protocol, origin } = window.location;
      if (protocol === "http:" || protocol === "https:") return origin;
    }
    return "http://127.0.0.1:3002";
  })();

  async function post(url, body) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    return r.json();
  }

  async function pick(url) {
    const result = await post(url, {});
    if (!result?.ok) throw new Error(result?.error || "No se pudo abrir el selector de archivos");
    return result.path || null;
  }

  return {
    detectCompaniesByPath: () => fetch(`${BASE}/api/detect-companies`).then(r => r.json()),
    testConnection: (cfg) => post(`${BASE}/api/test-connection`, cfg),
    runImport: (payload) => post(`${BASE}/api/run-import`, payload),
    pickCompanyFdb: () => pick(`${BASE}/api/pick-company-fdb`),
    pickExcel: () => pick(`${BASE}/api/pick-excel`),
    onUpdateStatus: () => {},
    quitAndInstall: () => {}
  };
}

const browserApi = createBrowserApi();
const api = (() => {
  if (!isElectron()) return browserApi;

  async function withFallback(primaryCall, secondaryCall) {
    try {
      return await primaryCall();
    } catch (_err) {
      return secondaryCall();
    }
  }

  return {
    ...window.api,
    // Priorizar IPC en Electron y usar HTTP como respaldo.
    detectCompaniesByPath: () =>
      withFallback(() => window.api.detectCompaniesByPath(), () => browserApi.detectCompaniesByPath()),
    testConnection: (cfg) =>
      withFallback(() => window.api.testConnection(cfg), () => browserApi.testConnection(cfg)),
    runImport: (payload) =>
      withFallback(() => window.api.runImport(payload), () => browserApi.runImport(payload))
  };
})();

let detectedCompanies = [];
let connectionOk = false;

const DB_DEFAULTS = {
  host: "127.0.0.1",
  port: 3050,
  user: "SYSDBA",
  password: "masterkey"
};

// Mantener la misma interfaz visual en Electron y navegador.
function adaptBrowserMode() {
  if (isElectron()) return;
  logLine("Modo navegador activo.");
}

// ─── Persistencia de configuración ───────────────────────────────────────────
function saveConfig() {
  const config = {
    sheetName: $("sheetName").value,
    dupPolicy: $("dupPolicy").value,
    mapping: {
      cve_art: $("mapCveArt").value,
      pedimento: $("mapPed").value,
      cve_alm: $("mapAlm").value,
      fch_aduana: $("mapFch").value,
      cantidad: $("mapCant").value,
      pedimento_sat: $("mapPedSat").value,
      num_mov: $("mapNumMov").value,
      refer: $("mapRefer").value,
      cve_cpto: $("mapCpto").value
    }
  };
  localStorage.setItem("lotpd_config", JSON.stringify(config));
}

function loadConfig() {
  const stored = localStorage.getItem("lotpd_config");
  if (!stored) return;
  try {
    const config = JSON.parse(stored);
    if (config.sheetName) $("sheetName").value = config.sheetName;
    if (config.dupPolicy) $("dupPolicy").value = config.dupPolicy;
    if (config.mapping) {
      if (config.mapping.cve_art) $("mapCveArt").value = config.mapping.cve_art;
      if (config.mapping.pedimento) $("mapPed").value = config.mapping.pedimento;
      if (config.mapping.cve_alm) $("mapAlm").value = config.mapping.cve_alm;
      if (config.mapping.fch_aduana) $("mapFch").value = config.mapping.fch_aduana;
      if (config.mapping.cantidad) $("mapCant").value = config.mapping.cantidad;
      if (config.mapping.pedimento_sat) $("mapPedSat").value = config.mapping.pedimento_sat;
      if (config.mapping.num_mov) $("mapNumMov").value = config.mapping.num_mov;
      if (config.mapping.refer) $("mapRefer").value = config.mapping.refer;
      if (config.mapping.cve_cpto) $("mapCpto").value = config.mapping.cve_cpto;
    }
  } catch (e) {
    console.error("Error cargando configuración:", e);
  }
}

function setupAutoSave() {
  const fields = ["sheetName", "dupPolicy",
    "mapCveArt", "mapPed", "mapAlm", "mapFch", "mapCant",
    "mapPedSat", "mapNumMov", "mapRefer", "mapCpto"];
  fields.forEach(id => {
    const el = $(id);
    if (el) {
      el.addEventListener("change", saveConfig);
      el.addEventListener("blur", saveConfig);
    }
  });
}

// ─── Utilidades de UI ─────────────────────────────────────────────────────────
function logLine(msg) {
  const el = $("log");
  el.textContent += `[${new Date().toLocaleTimeString()}] ${msg}\n`;
  el.scrollTop = el.scrollHeight;
}

function clearLog() {
  $("log").textContent = "";
}

function initTooltips() {
  if (typeof bootstrap === "undefined" || !bootstrap.Tooltip) return;
  const elements = document.querySelectorAll('[data-bs-toggle="tooltip"]');
  elements.forEach((el) => bootstrap.Tooltip.getOrCreateInstance(el));
}

function dbCfg() {
  return {
    host: DB_DEFAULTS.host,
    port: DB_DEFAULTS.port,
    database: $("dbPath").value,
    user: DB_DEFAULTS.user,
    password: DB_DEFAULTS.password
  };
}

function setStatus(msg, isError = false) {
  const el = $("status");
  el.textContent = msg;
  el.className = isError ? "mt-2 small text-danger" : "mt-2 small text-success";
}

function getCompanyNum() {
  const v = Number($("companyNum").value);
  return Number.isInteger(v) && v > 0 ? v : null;
}

function setCompanyNum(n) {
  $("companyNum").value = n != null ? n : "";
}

function updateTabBadges() {
  const hasCompany = $("dbPath").value !== "" && getCompanyNum() !== null;
  const hasStep1 = hasCompany && connectionOk;
  const hasExcel = $("excelPath").value !== "";

  const empresasBadge = $("empresas-badge");
  const importacionBadge = $("importacion-badge");

  if (empresasBadge) {
    empresasBadge.textContent = hasStep1 ? "OK" : "1";
    empresasBadge.className = hasStep1 ? "badge bg-success ms-2" : "badge bg-secondary ms-2";
  }
  if (importacionBadge) {
    importacionBadge.textContent = hasExcel ? "OK" : "2";
    importacionBadge.className = hasExcel ? "badge bg-success ms-2" : "badge bg-secondary ms-2";
  }
}

function validateBeforeImport() {
  const errors = [];
  if (!$("dbPath").value) errors.push("Selecciona una empresa o base de datos");
  if (!getCompanyNum()) errors.push("Ingresa el número de empresa en la pestaña Empresas");
  if (!connectionOk) errors.push("No hay conexión activa con la empresa seleccionada");
  if (!$("excelPath").value) errors.push("Selecciona un archivo Excel");
  if (!$("sheetName").value.trim()) errors.push("Especifica el nombre de la hoja");
  const required = [
    { id: "mapCveArt", label: "CVE_ART" },
    { id: "mapPed", label: "PEDIMENTO" },
    { id: "mapAlm", label: "CVE_ALM" },
    { id: "mapFch", label: "FCHADUANA" },
    { id: "mapCant", label: "CANTIDAD" },
    { id: "mapRefer", label: "REFER" },
    { id: "mapCpto", label: "CVE_CPTO" }
  ];
  required.forEach(m => {
    if (!$(m.id).value.trim()) errors.push(`Mapea la columna ${m.label}`);
  });
  return errors;
}

async function checkConnection(logDetails = true) {
  if (!$("dbPath").value) {
    connectionOk = false;
    setStatus("Sin base de datos seleccionada", true);
    updateTabBadges();
    return;
  }

  setStatus("Verificando conexion...");
  try {
    const res = await api.testConnection(dbCfg());
    if (res.ok) {
      connectionOk = true;
      setStatus("Conexion establecida correctamente");
      if (logDetails) logLine("Conexion OK para la empresa seleccionada.");
    } else {
      connectionOk = false;
      setStatus(`Error de conexión: ${res.error}`, true);
      if (logDetails) logLine(`Error de conexion: ${res.error}`);
    }
  } catch (err) {
    connectionOk = false;
    const msg = err?.message || String(err);
    setStatus(`Error de conexión: ${msg}`, true);
    if (logDetails) logLine(`Error de conexion: ${msg}`);
  }

  updateTabBadges();
}

// ─── Detección de empresas ────────────────────────────────────────────────────
async function detectCompanies() {
  $("basePaths").textContent = "Detectando empresas...";
  $("basePaths").className = "form-text text-muted";

  let res;
  try {
    res = await api.detectCompaniesByPath();
  } catch (err) {
    const msg = err?.message || String(err);
    logLine(`Error al detectar empresas: ${msg}`);
    $("basePaths").textContent = "No se pudo contactar al servidor. Verifica que LOTPD esté ejecutándose.";
    $("basePaths").className = "form-text text-warning";
    connectionOk = false;
    setStatus("No se pudo validar la conexion", true);
    updateTabBadges();
    return;
  }

  if (!res || typeof res !== "object") {
    logLine("Error: respuesta invalida al detectar empresas.");
    $("basePaths").textContent = "Respuesta invalida en deteccion de empresas.";
    $("basePaths").className = "form-text text-warning";
    connectionOk = false;
    setStatus("No se pudo validar la conexion", true);
    updateTabBadges();
    return;
  }

  if (!res.ok) {
    logLine("Error: no se pudo detectar empresas.");
    $("basePaths").textContent = "No se detectó carpeta base. Usa 'Elegir FDB…'.";
    $("basePaths").className = "form-text text-warning";
    connectionOk = false;
    setStatus("No se pudo validar la conexion", true);
    updateTabBadges();
    return;
  }

  $("basePaths").textContent = res.basePaths?.length
    ? `Base detectada: ${res.basePaths.join(" | ")}`
    : "No se detectó carpeta base. Usa 'Elegir FDB…' o escribe la ruta.";
  $("basePaths").className = res.basePaths?.length ? "form-text text-success" : "form-text text-warning";

  const sel = $("companyList");
  sel.innerHTML = "";

  if (!res.companies?.length) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "No se detectaron empresas automáticamente";
    sel.appendChild(opt);
    setCompanyNum(null);
    $("dbPath").value = "";
    connectionOk = false;
    setStatus("Sin empresas detectadas", true);
    updateTabBadges();
    return;
  }

  detectedCompanies = res.companies;
  for (const c of res.companies) {
    const opt = document.createElement("option");
    opt.value = String(c.num_emp);
    opt.textContent = c.label;
    sel.appendChild(opt);
  }

  setCompanyNum(res.companies[0].num_emp);
  $("dbPath").value = res.companies[0].database;
  logLine(`Detectadas ${res.companies.length} empresa(s)`);
  await checkConnection(false);
}

// ─── Listeners de navegación entre pestañas ──────────────────────────────────
$("btnNextToImport").addEventListener("click", () => {
  bootstrap.Tab.getOrCreateInstance($("importacion-tab")).show();
});

// ─── Pestaña Empresas ─────────────────────────────────────────────────────────
$("btnDetect").addEventListener("click", async () => {
  logLine("Detectando empresas por ruta local...");
  $("btnDetect").disabled = true;
  try {
    await detectCompanies();
  } finally {
    $("btnDetect").disabled = false;
  }
});

$("companyList").addEventListener("change", async (e) => {
  const opt = e.target.selectedOptions[0];
  if (!opt?.value) return;
  const num = Number(opt.value);
  const match = detectedCompanies.find(x => Number(x.num_emp) === num);
  if (match) {
    setCompanyNum(num);
    $("dbPath").value = match.database;
    logLine(`Empresa seleccionada: ${match.empresa_folder}`);
    await checkConnection();
  }
});

$("companyNum").addEventListener("input", updateTabBadges);

$("btnPickFdb").addEventListener("click", async () => {
  let p;
  try {
    p = await api.pickCompanyFdb();
  } catch (err) {
    return logLine(`Error al seleccionar FDB: ${err?.message || String(err)}`);
  }
  if (!p) return;

  let numEmp = null;
  const fileMatch = p.match(/SAE90EMPRE(\d{1,2})\.FDB$/i);
  if (fileMatch) numEmp = Number(fileMatch[1]);
  if (!numEmp) {
    const pathMatch = p.match(/[\\\/]Empresa(\d{1,2})[\\\/]/i);
    if (pathMatch) numEmp = Number(pathMatch[1]);
  }

  $("dbPath").value = p;
  if (numEmp) {
    setCompanyNum(numEmp);
    logLine(`FDB seleccionada: Empresa ${String(numEmp).padStart(2, "0")}`);
  } else {
    setCompanyNum(null);
    logLine("Advertencia: FDB seleccionada. Escribe el numero de empresa manualmente.");
  }
  await checkConnection();
});

// Actualizar badge por cambios programaticos/manuales en la ruta.
$("dbPath").addEventListener("input", updateTabBadges);

// ─── Pestaña Importación ──────────────────────────────────────────────────────
$("btnPickExcel").addEventListener("click", async () => {
  let p;
  try {
    p = await api.pickExcel();
  } catch (err) {
    return logLine(`Error al seleccionar Excel: ${err?.message || String(err)}`);
  }
  if (!p) return;
  $("excelPath").value = p;
  logLine(`Excel seleccionado: ${p}`);
  updateTabBadges();
});

$("excelPath").addEventListener("input", updateTabBadges);

$("btnRun").addEventListener("click", async () => {
  const errors = validateBeforeImport();
  if (errors.length > 0) {
    logLine("Errores de validacion:");
    errors.forEach(err => logLine(`  • ${err}`));
    return;
  }

  const companyNum = getCompanyNum();
  const payload = {
    dbCfg: dbCfg(),
    companyNum,
    excelPath: $("excelPath").value,
    sheetName: $("sheetName").value.trim(),
    mode: "link_existing",
    duplicatePolicy: $("dupPolicy").value,
    mapping: {
      cve_art: $("mapCveArt").value.trim(),
      pedimento: $("mapPed").value.trim(),
      cve_alm: $("mapAlm").value.trim(),
      fch_aduana: $("mapFch").value.trim(),
      cantidad: $("mapCant").value.trim(),
      pedimento_sat: $("mapPedSat").value.trim() || null,
      num_mov: $("mapNumMov").value.trim() || null,
      refer: $("mapRefer").value.trim(),
      cve_cpto: $("mapCpto").value.trim()
    }
  };

  $("btnRun").disabled = true;
  logLine("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  logLine("Iniciando importacion de pedimentos...");
  logLine(`Archivo: ${payload.excelPath}`);
  logLine(`Hoja: ${payload.sheetName}`);
  logLine(`Empresa: ${companyNum}`);
  logLine(`Politica duplicados: ${payload.duplicatePolicy}`);
  logLine("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");

  try {
    const res = await api.runImport(payload);
    if (!res.ok) {
      logLine(`\nIMPORTACION FALLIDA: ${res.error}`);
      if (res.report?.errors?.length) {
        logLine("\nReporte de errores:");
        res.report.errors.forEach(e => logLine(`  Fila ${e.row}: ${e.error}`));
      }
      return;
    }
    logLine("\nIMPORTACION COMPLETADA EXITOSAMENTE\n");
    logLine("Resumen:");
    logLine(`  • Registros insertados: ${res.report.inserted}`);
    logLine(`  • Registros actualizados: ${res.report.updated}`);
    logLine(`  • Enlaces creados: ${res.report.linked}`);
    logLine(`  • Registros omitidos: ${res.report.skipped}`);
    if (res.report.errors?.length) {
      logLine(`\nAdvertencia: errores encontrados (${res.report.errors.length}):`);
      res.report.errors.slice(0, 10).forEach(e => logLine(`  Fila ${e.row}: ${e.error}`));
      if (res.report.errors.length > 10) {
        logLine(`  ... y ${res.report.errors.length - 10} errores más`);
      }
    }
    logLine("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
  } finally {
    $("btnRun").disabled = false;
  }
});

$("btnInstallUpdate").addEventListener("click", async () => {
  if (typeof api.quitAndInstall !== "function") return;
  await api.quitAndInstall();
});

$("btnDownloadTemplate").addEventListener("click", () => {
  if (!window.XLSX) {
    alert("No se puede generar la plantilla: biblioteca XLSX no disponible.");
    return;
  }
  const headers = ["CVE_ART", "PEDIMENTO", "CVE_ALM", "FCHADUANA", "CANTIDAD", "PEDIMENTOSAT", "REFER", "CVE_CPTO", "NUM_MOV"];
  const exampleRow = ["ART001", "23  24  1234  1234567", "1", "2024-01-15", "100", "23  24  1234  1234567", "REF001", "1", ""];
  const ws = window.XLSX.utils.aoa_to_sheet([headers, exampleRow]);
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, "Hoja1");
  window.XLSX.writeFile(wb, "plantilla_pedimentos.xlsx");
  logLine("Plantilla descargada: plantilla_pedimentos.xlsx");
});

$("btnClearLog").addEventListener("click", clearLog);

// ─── Actualizaciones automáticas (solo Electron) ──────────────────────────────
if (typeof api.onUpdateStatus === "function") {
  api.onUpdateStatus((data) => {
    const badge = $("updBadge");
    const btnInstall = $("btnInstallUpdate");
    if (data.status === "available") {
      badge.textContent = "Actualización disponible";
      badge.className = "badge text-bg-warning";
      logLine("Actualizacion disponible");
    } else if (data.status === "downloading") {
      badge.textContent = `Descargando ${Math.round(data.percent)}%`;
      badge.className = "badge text-bg-info";
    } else if (data.status === "downloaded") {
      badge.textContent = "Actualización lista";
      badge.className = "badge text-bg-success";
      btnInstall.classList.remove("d-none");
      logLine("Actualizacion descargada. Haz clic en 'Instalar actualizacion' para aplicarla.");
    } else {
      badge.textContent = "Sin actualizaciones";
      badge.className = "badge text-bg-secondary";
    }
  });
}

// ─── Mapeos por defecto ───────────────────────────────────────────────────────
function setDefaultMappings() {
  if (!$("mapCveArt").value) $("mapCveArt").value = "CVE_ART";
  if (!$("mapPed").value) $("mapPed").value = "PEDIMENTO";
  if (!$("mapAlm").value) $("mapAlm").value = "CVE_ALM";
  if (!$("mapFch").value) $("mapFch").value = "FCHADUANA";
  if (!$("mapCant").value) $("mapCant").value = "CANTIDAD";
  if (!$("mapPedSat").value) $("mapPedSat").value = "PEDIMENTOSAT";
  if (!$("mapRefer").value) $("mapRefer").value = "REFER";
  if (!$("mapCpto").value) $("mapCpto").value = "CVE_CPTO";
  if (!$("mapNumMov").value) $("mapNumMov").value = "NUM_MOV";
  if (!$("sheetName").value) $("sheetName").value = "Hoja1";
}

// ─── Inicialización ───────────────────────────────────────────────────────────
(async function init() {
  initTooltips();
  loadConfig();
  setDefaultMappings();
  setupAutoSave();
  adaptBrowserMode();
  const browserModeLabel = (() => {
    if (typeof window !== "undefined") {
      const { protocol, origin } = window.location;
      if (protocol === "http:" || protocol === "https:") return `Modo: Navegador (${origin})`;
    }
    return "Modo: Navegador (127.0.0.1:3002)";
  })();

  logLine("═══════════════════════════════════════");
  logLine("  LOTPD - Importacion de Pedimentos");
  logLine(`  ${isElectron() ? "Modo: Electron" : browserModeLabel}`);
  logLine("═══════════════════════════════════════\n");
  logLine("Detectando empresas SAE...");

  await detectCompanies();
  updateTabBadges();

  logLine("Sistema inicializado\n");
  logLine("Pasos a seguir:");
  logLine("  1. Verifica empresa y estado de conexion en la pestaña 'Empresas'");
  logLine("  2. Configura y ejecuta la importación\n");
})();
