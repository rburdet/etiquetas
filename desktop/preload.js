// preload.js — expone una API segura al renderer (contextIsolation on).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // settings / catálogo
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  loadCatalog: () => ipcRenderer.invoke('catalog:load'),
  importCsv: () => ipcRenderer.invoke('catalog:import-csv'),
  clearCatalog: () => ipcRenderer.invoke('catalog:clear'),
  syncApi: () => ipcRenderer.invoke('api:sync'),
  getHistory: () => ipcRenderer.invoke('history:get'),
  pickTemplate: () => ipcRenderer.invoke('dialog:pick-template'),
  pickImage: () => ipcRenderer.invoke('dialog:pick-image'),
  pickScene: () => ipcRenderer.invoke('dialog:pick-scene'),
  previewDesign: (unit) => ipcRenderer.invoke('design:preview', unit),
  listDesigns: () => ipcRenderer.invoke('designs:list'),
  bpacInstallerAvailable: () => ipcRenderer.invoke('bpac:installer-available'),
  installBpac: () => ipcRenderer.invoke('bpac:install'),

  // scraping
  startScrape: () => ipcRenderer.invoke('scrape:start'),
  cancelScrape: () => ipcRenderer.invoke('scrape:cancel'),
  onScrapeList: (cb) => ipcRenderer.on('scrape:list', (_e, d) => cb(d)),
  onScrapeItem: (cb) => ipcRenderer.on('scrape:item', (_e, d) => cb(d)),
  onScrapeProgress: (cb) => ipcRenderer.on('scrape:progress', (_e, d) => cb(d)),

  // impresoras / impresión
  listPrinters: () => ipcRenderer.invoke('printers:list'),
  startPrint: (units, settings) => ipcRenderer.invoke('print:start', { units, settings }),
  cancelPrint: () => ipcRenderer.invoke('print:cancel'),
  onPrintProgress: (cb) => ipcRenderer.on('print:progress', (_e, d) => cb(d)),

  // versión / updates manuales
  getVersion: () => ipcRenderer.invoke('app:version'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateDownloaded: (cb) => ipcRenderer.on('update:downloaded', (_e, d) => cb(d)),

  // logs
  log: (level, msg, extra) => ipcRenderer.invoke('log:renderer', { level, msg, extra }),
  getLogPath: () => ipcRenderer.invoke('logs:path'),
  openLogs: () => ipcRenderer.invoke('logs:open'),
});
