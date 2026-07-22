// main.js — proceso principal de Electron.
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

const store = require('./store');
const scrape = require('./scrape');
const bpac = require('./bpac');
const fallback = require('./print-fallback');

let mainWindow = null;
let stopScrape = false;
let stopPrint = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 820,
    title: 'Etiquetas Aikon',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  store.init(app.getPath('userData'));
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

const send = (channel, payload) => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
};

// ---------- settings / catálogo ----------
ipcMain.handle('settings:load', () => store.loadSettings());
ipcMain.handle('settings:save', (_e, s) => store.saveSettings(s));
ipcMain.handle('catalog:load', () => store.loadCatalog());

// ---------- scraping ----------
ipcMain.handle('scrape:cancel', () => { stopScrape = true; });

ipcMain.handle('scrape:start', async () => {
  stopScrape = false;
  const settings = store.loadSettings();
  const config = {
    storeBase: settings.storeBase,
    sitemapUrl: settings.sitemapUrl,
    concurrency: scrape.DEFAULT_CONFIG.concurrency,
  };

  const productos = await scrape.fetchSitemapProducts(config);
  send('scrape:list', productos);
  store.saveCatalog(productos);

  await scrape.runPool(
    productos,
    async (p, idx) => {
      const e = await scrape.enrichProduct(p);
      productos[idx] = e;
      send('scrape:item', { index: idx, producto: e });
      return e;
    },
    config.concurrency,
    (prog) => send('scrape:progress', prog),
    () => stopScrape
  );

  const payload = store.saveCatalog(productos);
  return payload;
});

// ---------- impresoras ----------
ipcMain.handle('printers:list', async () => {
  const out = { bpac: bpac.isAvailable(), bpacPrinters: [], sistema: [] };
  try { out.bpacPrinters = bpac.listPrinters(); } catch (_) {}
  try {
    const list = await mainWindow.webContents.getPrintersAsync();
    out.sistema = list.map((p) => p.name);
  } catch (_) {}
  return out;
});

// ---------- impresión ----------
ipcMain.handle('print:cancel', () => { stopPrint = true; });

ipcMain.handle('print:start', async (_e, { units, settings }) => {
  stopPrint = false;
  const usarBpac = settings.usarBpac && bpac.isAvailable() && settings.templatePath;
  const onProgress = (prog) => send('print:progress', prog);
  const shouldStop = () => stopPrint;

  let resumen;
  if (usarBpac) {
    resumen = bpac.printBatch(
      settings.templatePath,
      units,
      { printerName: settings.printerName, fields: settings.fields },
      onProgress,
      shouldStop
    );
    resumen.modo = 'bpac';
  } else {
    resumen = await fallback.printBatch(units, settings, onProgress, shouldStop);
    resumen.modo = 'fallback';
  }
  return resumen;
});
