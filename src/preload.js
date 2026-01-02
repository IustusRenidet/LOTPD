const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  detectCompaniesByPath: () => ipcRenderer.invoke("detect-companies-by-path"),
  pickCompanyFdb: () => ipcRenderer.invoke("pick-company-fdb"),
  testConnection: (cfg) => ipcRenderer.invoke("test-connection", cfg),

  pickExcel: () => ipcRenderer.invoke("pick-excel"),
  runImport: (payload) => ipcRenderer.invoke("run-import", payload),

  onUpdateStatus: (cb) => ipcRenderer.on("update-status", (_e, data) => cb(data)),
  quitAndInstall: () => ipcRenderer.invoke("quit-and-install")
});
