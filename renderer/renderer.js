const $ = (id) => document.getElementById(id);
const XLSX = require('xlsx');

let selectedCompanyNum = null;

function logLine(msg) {
  const el = $("log");
  el.textContent += `${msg}\n`;
  el.scrollTop = el.scrollHeight;
}

function dbCfg() {
  return {
    host: $("host").value.trim(),
    port: Number($("port").value),
    database: $("dbPath").value,
    user: $("user").value.trim(),
    password: $("password").value
  };
}

function setStatus(msg) {
  $("status").textContent = msg;
}

async function detectCompanies() {
  const res = await window.api.detectCompaniesByPath();
  if (!res.ok) {
    logLine("No se pudo detectar empresas.");
    return;
  }

  $("basePaths").textContent = res.basePaths?.length
    ? `Base detectada: ${res.basePaths.join(" | ")}`
    : "No se detectó carpeta base. Usa 'Elegir FDB…'.";

  const sel = $("companyList");
  sel.innerHTML = "";

  if (!res.companies?.length) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "No se detectaron empresas automáticamente";
    sel.appendChild(opt);
    selectedCompanyNum = null;
    $("dbPath").value = "";
    return;
  }

  for (const c of res.companies) {
    const opt = document.createElement("option");
    opt.value = String(c.num_emp);
    opt.textContent = c.label;
    sel.appendChild(opt);
  }

  // Selecciona la primera
  selectedCompanyNum = res.companies[0].num_emp;
  $("dbPath").value = res.companies[0].database;
}

$("btnDetect").addEventListener("click", async () => {
  logLine("Detectando empresas por ruta local…");
  await detectCompanies();
  logLine("OK.");
});

$("companyList").addEventListener("change", (e) => {
  const opt = e.target.selectedOptions[0];
  if (!opt?.value) return;

  selectedCompanyNum = Number(opt.value);

  // El texto incluye la ruta, pero nosotros guardamos la ruta en dbPath desde dataset
  // Para hacerlo robusto, re-detectamos y buscamos coincidencia:
  // (más simple: volvemos a detectar y mapear)
  window.api.detectCompaniesByPath().then((res) => {
    const match = res.companies?.find((x) => Number(x.num_emp) === selectedCompanyNum);
    if (match) $("dbPath").value = match.database;
  });
});

$("btnPickFdb").addEventListener("click", async () => {
  const p = await window.api.pickCompanyFdb();
  if (!p) return;
  $("dbPath").value = p;
  selectedCompanyNum = null; // si eliges manual, debes definir el sufijo por UI si lo deseas
  logLine(`FDB seleccionada manualmente: ${p}`);
  setStatus("Nota: al elegir FDB manualmente, define la empresa por sufijo (no implementado en UI). Recomendado usar detección por ruta.");
});

$("btnTest").addEventListener("click", async () => {
  if (!$("dbPath").value) return logLine("Selecciona empresa o FDB primero.");
  logLine("Probando conexión…");
  const res = await window.api.testConnection(dbCfg());
  if (res.ok) {
    setStatus("Conexión OK.");
    logLine("Conexión OK.");
  } else {
    setStatus(`Error: ${res.error}`);
    logLine(`Error: ${res.error}`);
  }
});

$("btnPickExcel").addEventListener("click", async () => {
  const p = await window.api.pickExcel();
  if (!p) return;
  $("excelPath").value = p;
  logLine(`Excel seleccionado: ${p}`);
});

$("btnRun").addEventListener("click", async () => {
  const dbPath = $("dbPath").value;
  if (!dbPath) return logLine("Selecciona empresa o FDB.");
  if (!$("excelPath").value) return logLine("Selecciona Excel.");
  if (!$("sheetName").value.trim()) return logLine("Indica hoja.");
  if (!selectedCompanyNum) return logLine("Selecciona una empresa detectada (EmpresaNN).");

  const payload = {
    dbCfg: dbCfg(),
    companyNum: selectedCompanyNum,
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

  logLine("Ejecutando importación…");
  const res = await window.api.runImport(payload);

  if (!res.ok) {
    logLine(`Fallo: ${res.error}`);
    if (res.report) logLine(JSON.stringify(res.report, null, 2));
    return;
  }

  logLine("OK. Reporte:");
  logLine(JSON.stringify(res.report, null, 2));
});

window.api.onUpdateStatus((s) => {
  const badge = $("updBadge");
  const btn = $("btnInstallUpdate");

  if (s.status === "available") {
    badge.className = "badge text-bg-warning";
    badge.textContent = "Update: disponible";
  } else if (s.status === "downloading") {
    badge.className = "badge text-bg-info";
    badge.textContent = `Update: descargando ${Math.round(s.percent)}%`;
  } else if (s.status === "downloaded") {
    badge.className = "badge text-bg-success";
    badge.textContent = "Update: lista para instalar";
    btn.classList.remove("d-none");
  } else {
    badge.className = "badge text-bg-secondary";
    badge.textContent = "Update: sin novedades";
  }
});

$("btnInstallUpdate").addEventListener("click", async () => {
  await window.api.quitAndInstall();
});

$("btnDownloadTemplate").addEventListener("click", () => {
  const headers = ['CVE_ART', 'PEDIMENTO', 'CVE_ALM', 'FCHADUANA', 'CANTIDAD', 'PEDIMENTOSAT', 'REFER', 'CVE_CPTO', 'NUM_MOV'];
  const data = [headers]; // Solo headers, datos de ejemplo vacíos

  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Plantilla');

  // Generar archivo y descargar
  XLSX.writeFile(wb, 'plantilla_pedimentos.xlsx');
});

// Update status
window.api.onUpdateStatus((event, data) => {
  const badge = $("updBadge");
  const btnInstall = $("btnInstallUpdate");

  if (data.status === "available") {
    badge.textContent = "Actualización disponible";
    badge.className = "badge text-bg-warning";
  } else if (data.status === "downloading") {
    badge.textContent = `Descargando: ${Math.round(data.percent)}%`;
    badge.className = "badge text-bg-info";
  } else if (data.status === "downloaded") {
    badge.textContent = "Actualización lista";
    badge.className = "badge text-bg-success";
    btnInstall.classList.remove("d-none");
  } else if (data.status === "none") {
    badge.textContent = "Sin actualizaciones";
    badge.className = "badge text-bg-secondary";
  }
});

(async () => {
  await detectCompanies();
})();
