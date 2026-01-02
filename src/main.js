const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");
const log = require("electron-log");
const { autoUpdater } = require("electron-updater");

const { detectSae9CompaniesFromLocalPath } = require("../db/saeDetect");
const { testConnection } = require("../db/firebird");
const { importFromExcel } = require("../db/importer");

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 820,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
}

app.whenReady().then(() => {
  createWindow();

  autoUpdater.logger = log;
  autoUpdater.checkForUpdatesAndNotify();

  autoUpdater.on("update-available", () => mainWindow?.webContents.send("update-status", { status: "available" }));
  autoUpdater.on("update-not-available", () => mainWindow?.webContents.send("update-status", { status: "none" }));
  autoUpdater.on("download-progress", (p) =>
    mainWindow?.webContents.send("update-status", { status: "downloading", percent: p.percent })
  );
  autoUpdater.on("update-downloaded", () => mainWindow?.webContents.send("update-status", { status: "downloaded" }));

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

/**
 * IPC
 */
ipcMain.handle("detect-companies-by-path", async () => {
  // Detecta en ruta estándar SAE9.00 y variantes
  return detectSae9CompaniesFromLocalPath();
});

ipcMain.handle("pick-company-fdb", async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: "Selecciona un SAE90EMPRENN.FDB",
    properties: ["openFile"],
    filters: [{ name: "Firebird DB", extensions: ["fdb"] }]
  });
  if (res.canceled || !res.filePaths?.length) return null;
  return res.filePaths[0];
});

ipcMain.handle("test-connection", async (_evt, cfg) => testConnection(cfg));

ipcMain.handle("pick-excel", async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: "Selecciona Excel",
    properties: ["openFile"],
    filters: [{ name: "Excel", extensions: ["xlsx", "xls"] }]
  });
  if (res.canceled || !res.filePaths?.length) return null;
  return res.filePaths[0];
});

ipcMain.handle("run-import", async (_evt, payload) => {
  return importFromExcel(payload);
});

ipcMain.handle("quit-and-install", async () => {
  autoUpdater.quitAndInstall();
});
