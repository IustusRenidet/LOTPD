const express = require("express");
const path = require("path");
const { execFile } = require("child_process");
const { detectSae9CompaniesFromLocalPath } = require("../db/saeDetect");
const { testConnection } = require("../db/firebird");
const { importFromExcel } = require("../db/importer");

const app = express();
app.use(express.json({ limit: "50mb" }));

// ─── Static files ─────────────────────────────────────────────────────────────
// Los scripts de node_modules se sirven bajo /node_modules/
// El renderer (HTML, JS, CSS) se sirve bajo /
app.use("/node_modules", express.static(path.join(__dirname, "../node_modules")));
app.use(express.static(path.join(__dirname, "../renderer")));

function psEscape(value) {
  return String(value ?? "").replace(/'/g, "''");
}

function runPowerShell(script) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    execFile(
      "powershell.exe",
      ["-NoProfile", "-STA", "-EncodedCommand", encoded],
      { windowsHide: true, timeout: 120000 },
      (err, stdout, stderr) => {
        if (err) {
          const details = String(stderr || err.message || err).trim();
          reject(new Error(details));
          return;
        }
        resolve(String(stdout || "").trim());
      }
    );
  });
}

async function pickFileWithDialog({ title, filter }) {
  if (process.platform !== "win32") {
    throw new Error("El selector de archivos solo esta soportado en Windows.");
  }

  const script = `
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()
$dialog = New-Object System.Windows.Forms.OpenFileDialog
$dialog.Title = '${psEscape(title)}'
$dialog.Filter = '${psEscape(filter)}'
$dialog.Multiselect = $false
$result = $dialog.ShowDialog()
if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
  Write-Output $dialog.FileName
}
`;

  const selected = await runPowerShell(script);
  return selected || null;
}

// ─── REST API ─────────────────────────────────────────────────────────────────
app.get("/api/detect-companies", (_req, res) => {
  try {
    res.json(detectSae9CompaniesFromLocalPath());
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e.message ?? e) });
  }
});

app.post("/api/pick-company-fdb", async (_req, res) => {
  try {
    const selected = await pickFileWithDialog({
      title: "Selecciona un SAE90EMPRENN.FDB",
      filter: "Firebird DB (*.fdb)|*.fdb|Todos (*.*)|*.*"
    });
    res.json({ ok: true, path: selected });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e.message ?? e) });
  }
});

app.post("/api/pick-excel", async (_req, res) => {
  try {
    const selected = await pickFileWithDialog({
      title: "Selecciona Excel",
      filter: "Excel (*.xlsx;*.xls)|*.xlsx;*.xls|Todos (*.*)|*.*"
    });
    res.json({ ok: true, path: selected });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e.message ?? e) });
  }
});

app.post("/api/test-connection", async (req, res) => {
  try {
    const result = await testConnection(req.body);
    res.json(result);
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e.message ?? e) });
  }
});

app.post("/api/run-import", async (req, res) => {
  try {
    const result = await importFromExcel(req.body);
    res.json(result);
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e.message ?? e) });
  }
});

// SPA fallback no necesario, los estáticos ya están servidos arriba
// app.get("/*", (_req, res) => {
//   res.sendFile(path.join(__dirname, "../renderer/index.html"));
// });

// ─── Arranque ─────────────────────────────────────────────────────────────────
function startServer(port = 3002) {
  return new Promise((resolve, reject) => {
    const srv = app.listen(port, "127.0.0.1", () => {
      console.log(`[LOTPD] Servidor HTTP en http://localhost:${port}`);
      resolve(srv);
    });
    srv.on("error", reject);
  });
}

module.exports = { startServer };
