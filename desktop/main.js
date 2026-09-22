// main.js — proceso principal de Electron.
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const log = require('./logger');
const store = require('./store');
const scrape = require('./scrape');
const csvImport = require('./csv-import');
const apiTN = require('./api-tiendanube');
const bpac = require('./bpac');
const fallback = require('./print-fallback');
const labelRender = require('./label-render');
const lbxGen = require('./lbx-gen');
const tspl = require('./tspl');
const printRaw = require('./print-raw');
const polotnoScene = require('./polotno-scene');
const disenos = require('./disenos');

let Sentry = null;
try { Sentry = require('@sentry/electron/main'); } catch (_) { Sentry = null; }

let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch (_) { autoUpdater = null; }

// updates MANUALES: el usuario los busca desde Configuración. Acá solo se
// cablean los eventos (la descarga arranca sola al encontrar una versión).
function initAutoUpdate() {
  if (!autoUpdater || !app.isPackaged) return;
  try {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.logger = {
      info: (m) => log.info('[updater] ' + m),
      warn: (m) => log.warn('[updater] ' + m),
      error: (m) => log.error('[updater] ' + String(m)),
      debug: () => {},
    };
    autoUpdater.on('update-downloaded', (i) => {
      log.info('update descargada', i && i.version);
      send('update:downloaded', { version: i && i.version });
    });
    autoUpdater.on('error', (e) => log.error('updater error', e && e.stack ? e.stack : String(e)));
  } catch (e) {
    log.warn('autoUpdate init falló', String(e));
  }
}

let mainWindow = null;
let stopScrape = false;
let stopPrint = false;
let telemetriaOn = false;

// Inicializa Sentry solo si el usuario tiene telemetría activada (opt-out real:
// si está apagada, ni se inicializa y no sale nada de la máquina).
function initTelemetria(settings) {
  telemetriaOn = !!settings.telemetria;
  if (!telemetriaOn || !settings.sentryDsn || !Sentry) {
    log.info('telemetría desactivada o sin DSN', { telemetria: telemetriaOn, sdk: !!Sentry });
    return;
  }
  try {
    Sentry.init({
      dsn: settings.sentryDsn,
      release: 'etiquetas-aikon@' + app.getVersion(),
      environment: app.isPackaged ? 'production' : 'dev',
    });
    // cada log.error se envía a Sentry como evento con contexto
    log.setErrorSink((msg, extra) => {
      Sentry.captureMessage(msg, {
        level: 'error',
        extra: extra && typeof extra === 'object' ? extra : { detalle: extra },
      });
    });
    log.info('Sentry inicializado', { release: app.getVersion() });
  } catch (e) {
    log.warn('Sentry init falló', String(e));
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 820,
    title: 'Etiquetas Aikon',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // diagnóstico: reenviar la consola del renderer al log de archivo
  mainWindow.webContents.on('console-message', (_e, level, message, line, src) => {
    const lv = level >= 3 ? 'error' : level === 2 ? 'warn' : 'info';
    log[lv]('[console] ' + message, { line, src });
  });
  mainWindow.webContents.on('render-process-gone', (_e, d) => log.error('render-process-gone', d));
  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) =>
    log.error('did-fail-load', { code, desc, url }));
  mainWindow.webContents.on('preload-error', (_e, p, err) =>
    log.error('preload-error', { p, err: String(err) }));

  // modo self-test: bootea, espera a que cargue y sale (para CI/verificación)
  if (process.env.ETIQUETAS_SELFTEST === '1') {
    mainWindow.webContents.once('did-finish-load', () => {
      log.info('selftest: did-finish-load OK, cerrando en 2.5s');
      setTimeout(() => app.quit(), 2500);
    });
  }
}

// Init TEMPRANO (antes del evento 'ready'): Sentry exige inicializarse antes del
// ready, y store/log no dependen del ready. app.getPath('userData') es válido acá.
store.init(app.getPath('userData'));
log.init(app.getPath('userData'));
initTelemetria(store.loadSettings());

app.whenReady().then(() => {
  log.info('versiones', { electron: process.versions.electron, chrome: process.versions.chrome });
  createWindow();
  initAutoUpdate();
  bpac.probe().then(() => log.info('b-PAC status', bpac.status()));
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

// recursos empaquetados (extraResources): en dev viven junto a main.js;
// en la app instalada, en process.resourcesPath.
function resourceDir(sub) {
  const base = app.isPackaged ? process.resourcesPath : __dirname;
  return path.join(base, sub);
}
function primerArchivo(dir, re) {
  try {
    const n = fs.readdirSync(dir).find((f) => re.test(f));
    return n ? path.join(dir, n) : null;
  } catch (_) { return null; }
}
// instalador de b-PAC embebido (para el botón "Instalar b-PAC")
function bpacInstallerPath() { return primerArchivo(resourceDir('bpac'), /\.(exe|msi)$/i); }

// evento operativo a Sentry (no solo errores): resúmenes de scrape/impresión
function sentryEvent(msg, level, extra) {
  if (!telemetriaOn || !Sentry) return;
  try { Sentry.captureMessage(msg, { level, extra: extra || {} }); } catch (_) {}
}

// ---------- logs ----------
ipcMain.handle('log:renderer', (_e, { level, msg, extra }) => {
  const fn = log[level] || log.info;
  fn('[renderer] ' + msg, extra);
});
ipcMain.handle('logs:path', () => log.getLogPath());
ipcMain.handle('logs:open', async () => {
  const r = await shell.openPath(log.getLogDir());
  if (r) log.warn('no se pudo abrir carpeta de logs', r);
  return log.getLogDir();
});

// ---------- settings / catálogo / historial ----------
ipcMain.handle('settings:load', () => store.loadSettings());
ipcMain.handle('settings:save', (_e, s) => store.saveSettings(s));
ipcMain.handle('catalog:load', () => store.loadCatalog());
ipcMain.handle('history:get', () => store.loadHistory());

// borrar el catálogo por completo (empezar de cero)
ipcMain.handle('catalog:clear', () => {
  store.clearCatalog();
  log.info('catálogo borrado por el usuario');
  return true;
});

// sincronizar catálogo vía API oficial (si hay credenciales configuradas)
const FULL_SYNC_CADA_MS = 7 * 24 * 3600 * 1000; // full semanal para purgar eliminados

ipcMain.handle('api:sync', async () => {
  const settings = store.loadSettings();
  const storeId = String(settings.apiStoreId || '').trim();
  const token = String(settings.apiToken || '').trim();
  if (!storeId || !token) return { error: 'faltan las credenciales de Tiendanube' };

  const previo = store.loadCatalog();
  const sync = (previo && previo.sync) || {};
  const ahora = new Date().toISOString();
  // incremental solo si el catálogo actual vino de la API y el último full es reciente
  const incremental = !!(previo && previo.productos && previo.productos.length &&
    sync.fuente === 'api' && sync.ultimaSync && sync.ultimaFull &&
    (Date.now() - Date.parse(sync.ultimaFull)) < FULL_SYNC_CADA_MS);

  log.info('api:sync inicio', { storeId, incremental });
  try {
    const onProgress = ({ done, total }) => send('scrape:progress', { done, total, ok: done, fail: 0 });

    if (incremental) {
      // margen de 10 min para cubrir desfasajes de reloj entre syncs
      const desde = new Date(Date.parse(sync.ultimaSync) - 10 * 60 * 1000).toISOString();
      const cambiados = await apiTN.fetchAllProducts(
        { storeId, token, storeBase: settings.storeBase, updatedAtMin: desde },
        onProgress
      );
      // merge por slug: se reemplazan todas las filas del producto cambiado;
      // los despublicados (publicado=false) salen del catálogo
      const slugsCambiados = new Set(cambiados.map((r) => r.slug));
      const productos = previo.productos.filter((p) => !slugsCambiados.has(p.slug));
      productos.push(...cambiados.filter((r) => r.publicado !== false));
      const payload = store.saveCatalog(productos, {
        sync: { fuente: 'api', ultimaSync: ahora, ultimaFull: sync.ultimaFull },
        cambios: slugsCambiados.size,
      });
      log.info('api:sync incremental OK', { cambiados: slugsCambiados.size, total: productos.length });
      sentryEvent(`Sync API incremental: ${slugsCambiados.size} cambios (total ${productos.length})`, 'info',
        { cambios: slugsCambiados.size, total: productos.length });
      return payload;
    }

    const productos = await apiTN.fetchAllProducts(
      { storeId, token, storeBase: settings.storeBase },
      onProgress
    );
    if (!productos.length) throw new Error('la API no devolvió productos');
    const payload = store.saveCatalog(productos, {
      sync: { fuente: 'api', ultimaSync: ahora, ultimaFull: ahora },
    });
    log.info('api:sync full OK', { productos: productos.length });
    sentryEvent(`Sync API OK: ${productos.length} productos`, 'info', { productos: productos.length });
    return payload;
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    log.error('api:sync falló', msg);
    sentryEvent('Sync API falló: ' + msg, 'error', { storeId });
    return { error: msg };
  }
});

// importar catálogo desde el CSV oficial de Tiendanube (Productos → Exportar)
ipcMain.handle('catalog:import-csv', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    title: 'Elegir el CSV exportado de Tiendanube',
    filters: [{ name: 'CSV', extensions: ['csv'] }, { name: 'Todos', extensions: ['*'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths.length) return null;
  const ruta = r.filePaths[0];
  try {
    const settings = store.loadSettings();
    const buf = fs.readFileSync(ruta);
    const text = csvImport.decodeCsvBuffer(buf);
    const productos = csvImport.importProducts(text, { storeBase: settings.storeBase });
    if (!productos.length) throw new Error('el CSV no tiene productos');

    // conservar imágenes del catálogo anterior (el CSV no las trae)
    const previo = store.loadCatalog();
    const imgPorUrl = new Map(((previo && previo.productos) || [])
      .filter((p) => p && p.imagen).map((p) => [p.url, p.imagen]));
    let conImagen = 0;
    for (const p of productos) {
      const img = imgPorUrl.get(p.url);
      if (img) { p.imagen = img; conImagen++; }
    }

    const payload = store.saveCatalog(productos);
    log.info('catalog:import-csv OK', { archivo: ruta, productos: productos.length, conImagen });
    sentryEvent(`Importación CSV OK: ${productos.length} productos`, 'info', { productos: productos.length, conImagen });
    return payload;
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    log.error('catalog:import-csv falló', { archivo: ruta, error: msg });
    return { error: msg };
  }
});

// diálogo para elegir la plantilla .lbx
ipcMain.handle('dialog:pick-template', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    title: 'Elegir plantilla de etiqueta (.lbx)',
    filters: [{ name: 'Plantilla b-PAC', extensions: ['lbx'] }, { name: 'Todos', extensions: ['*'] }],
    properties: ['openFile'],
  });
  return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
});

// diálogo para elegir la imagen de etiqueta (PNG/JPG, p.ej. exportada de Canva)
ipcMain.handle('dialog:pick-image', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    title: 'Elegir imagen de etiqueta',
    filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg'] }, { name: 'Todos', extensions: ['*'] }],
    properties: ['openFile'],
  });
  return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
});

// diálogo para elegir el diseño de Polotno (.json exportado del Studio)
ipcMain.handle('dialog:pick-scene', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    title: 'Elegir diseño de etiqueta (.json de Polotno Studio)',
    filters: [{ name: 'Diseño Polotno', extensions: ['json'] }, { name: 'Todos', extensions: ['*'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths.length) return null;
  const ruta = r.filePaths[0];
  try {
    const escena = JSON.parse(fs.readFileSync(ruta, 'utf8'));
    const info = polotnoScene.sceneInfo(escena);
    if (!info.width || !info.height) throw new Error('el archivo no parece un diseño de Polotno');
    return { ruta, ancho: info.width, alto: info.height };
  } catch (e) {
    return { error: String(e && e.message ? e.message : e) };
  }
});

// diseños incorporados en la app (para el desplegable)
ipcMain.handle('designs:list', () => disenos.listar());

// vista previa de una etiqueta con una escena de Polotno (para el modal)
ipcMain.handle('design:preview', async (_e, unit) => {
  const settings = store.loadSettings();
  let win = null;
  try {
    const escena = disenos.cargarEscena(settings);
    if (!escena) return null;
    win = await labelRender.createPolotnoWindow();
    const llena = polotnoScene.fillScene(escena, unit);
    const info = polotnoScene.sceneInfo(escena);
    const dataUrl = await win.webContents.executeJavaScript(`
      (async () => {
        store.loadJSON(${JSON.stringify(llena)});
        await store.waitLoading();
        return await store.toDataURL({ pageId: ${JSON.stringify(info.pageId || '')} || undefined, pixelRatio: ${400 / (info.width || 400)}, mimeType: 'image/png' });
      })()
    `, true);
    return dataUrl;
  } catch (e) {
    log.error('design:preview falló', String(e && e.message ? e.message : e));
    return null;
  } finally {
    if (win && !win.isDestroyed()) win.destroy();
  }
});

// versión + updates manuales
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('update:check', async () => {
  if (!autoUpdater || !app.isPackaged) return { estado: 'dev' };
  try {
    const r = await autoUpdater.checkForUpdates();
    const nueva = r && r.updateInfo && r.updateInfo.version;
    const hay = !!nueva && nueva !== app.getVersion();
    log.info('update:check', { instalada: app.getVersion(), ultima: nueva, hay });
    return { estado: hay ? 'disponible' : 'al-dia', version: nueva };
  } catch (e) {
    log.error('update:check falló', String(e && e.message ? e.message : e));
    return { estado: 'error', error: String(e && e.message ? e.message : e) };
  }
});
ipcMain.handle('update:install', () => {
  if (autoUpdater) { log.info('quitAndInstall'); autoUpdater.quitAndInstall(); }
});

// b-PAC: ¿hay instalador embebido? / correr el instalador
ipcMain.handle('bpac:installer-available', () => !!bpacInstallerPath());
ipcMain.handle('bpac:install', async () => {
  const p = bpacInstallerPath();
  if (!p) return { ok: false, error: 'El instalador de b-PAC no está incluido en este build.' };
  log.info('lanzando instalador de b-PAC', { p });
  const err = await shell.openPath(p); // dispara UAC
  return { ok: !err, error: err || null };
});

// ---------- scraping ----------
ipcMain.handle('scrape:cancel', () => { stopScrape = true; log.info('scrape cancelado por el usuario'); });

ipcMain.handle('scrape:start', async () => {
  stopScrape = false;
  const settings = store.loadSettings();
  const config = {
    storeBase: settings.storeBase,
    sitemapUrl: settings.sitemapUrl,
    concurrency: scrape.DEFAULT_CONFIG.concurrency,
  };
  log.info('scrape:start', { sitemap: config.sitemapUrl });

  try {
    // incremental: reusar productos ya cargados cuyo lastmod no cambió
    // (evita re-pedir 2000+ páginas y el límite de requests de la tienda)
    const previo = store.loadCatalog();
    const cacheados = new Map(
      ((previo && previo.productos) || [])
        .filter((p) => p && p.enriquecido && !p._error)
        .map((p) => [p.url, p])
    );

    let productos = await scrape.fetchSitemapProducts(config);
    let reusados = 0;
    productos = productos.map((p) => {
      const viejo = cacheados.get(p.url);
      // reusar solo si no cambió Y fue scrapeado con el parser actual
      // (al cambiar PARSER_V se re-scrapea todo con la lógica nueva)
      if (viejo && viejo.lastmod && viejo.lastmod === p.lastmod && viejo.parserV === scrape.PARSER_V) {
        reusados++;
        return { ...viejo, imagen: p.imagen || viejo.imagen };
      }
      return p;
    });
    log.info('sitemap parseado', { productos: productos.length, reusados, aActualizar: productos.length - reusados });
    send('scrape:list', productos);
    store.saveCatalog(productos);

    await scrape.runPool(
      productos,
      async (p, idx) => {
        if (p.enriquecido) return p; // reusado del caché, no re-pedir
        const e = await scrape.enrichProduct(p);
        productos[idx] = e;
        send('scrape:item', { index: idx, producto: e });
        return e;
      },
      config.concurrency,
      (prog) => send('scrape:progress', prog),
      () => stopScrape
    );

    const fallos = productos.filter((p) => p && p._error).length;
    if (fallos) {
      log.warn('actualización con fallos', { fallos });
      productos.filter((p) => p && p._error).slice(0, 20)
        .forEach((p) => log.warn('  fallo producto', { url: p.url, error: p._error }));
    }
    const payload = store.saveCatalog(productos);
    log.info('scrape:done', { total: payload.total, reusados, fallos });
    sentryEvent(
      `Scrape OK: ${payload.total} productos (${reusados} sin cambios, ${fallos} fallos)`,
      fallos ? 'warning' : 'info',
      { total: payload.total, reusados, fallos }
    );
    return payload;
  } catch (e) {
    log.error('scrape:start falló', e && e.stack ? e.stack : String(e));
    throw e;
  }
});

// ---------- impresoras ----------
ipcMain.handle('printers:list', async () => {
  await bpac.probe();
  const out = { bpac: bpac.isAvailable(), bpacPrinters: [], sistema: [] };
  try { out.bpacPrinters = bpac.listPrinters(); } catch (e) { log.warn('bpac.listPrinters falló', String(e)); }
  try {
    const list = await mainWindow.webContents.getPrintersAsync();
    out.sistema = list.map((p) => p.name);
  } catch (e) { log.warn('getPrintersAsync falló', String(e)); }
  log.info('printers:list', out);
  return out;
});

// ---------- impresión ----------
ipcMain.handle('print:cancel', () => { stopPrint = true; log.info('impresión cancelada por el usuario'); });

// Genera los .lbx (etiqueta-imagen) para el lote: uno por etiqueta única
// (clave url|talle), o uno solo si el diseño es una imagen estática.
// Devuelve { tempDir, unitsConArchivo }.
async function generarLbxDelLote(units, settings) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'etq-lbx-'));
  const unitsConArchivo = units.map((u) => ({ ...u }));

  if (settings.disenoEtiqueta === 'imagen' && settings.imagenEtiqueta) {
    // imagen estática: un único .lbx para todas las unidades
    const { bgra, width, height } = labelRender.loadStaticImage(settings.imagenEtiqueta, settings);
    const archivo = path.join(tempDir, 'etiqueta.lbx');
    fs.writeFileSync(archivo, lbxGen.buildImageLbx(bgra, width, height, settings));
    for (const u of unitsConArchivo) u.templateFile = archivo;
    return { tempDir, unitsConArchivo };
  }

  const escena = disenos.cargarEscena(settings); // diseño incorporado o .json propio
  const esPolotno = !!escena;

  // render por etiqueta única (layout automático o diseño de Polotno)
  const win = esPolotno
    ? await labelRender.createPolotnoWindow()
    : labelRender.createRenderWindow(settings);
  try {
    const archivos = new Map(); // url|talle -> ruta
    let i = 0;
    for (const u of unitsConArchivo) {
      const key = u.url + '|' + (u.talle || '');
      if (!archivos.has(key)) {
        let bmp, dims = settings;
        if (esPolotno) {
          const llena = polotnoScene.fillScene(escena, u);
          bmp = await labelRender.renderSceneToBitmap(win, llena, labelRender.mmToPx(settings.anchoMm));
          // el largo lo define la proporción del diseño, no el alto configurado
          dims = { ...settings, altoMm: settings.anchoMm * (bmp.height / bmp.width) };
        } else {
          bmp = await labelRender.renderUnitToBitmap(win, u, settings);
        }
        const archivo = path.join(tempDir, 'etq-' + i++ + '.lbx');
        fs.writeFileSync(archivo, lbxGen.buildImageLbx(bmp.bgra, bmp.width, bmp.height, dims));
        archivos.set(key, archivo);
      }
      u.templateFile = archivos.get(key);
    }
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
  return { tempDir, unitsConArchivo };
}

// Impresión en térmicas genéricas (TSPL): render por etiqueta única al tamaño
// del rollo troquelado, un trabajo raw por unidad -> ok/fail por etiqueta.
async function printBatchTspl(units, settings, onProgress, shouldStop) {
  const dpi = 203;
  const dims = { ...settings, anchoMm: settings.tsplAnchoMm, altoMm: settings.tsplAltoMm };
  const escena = disenos.cargarEscena(settings); // diseño incorporado o .json propio
  const esPolotno = !!escena;
  const win = esPolotno ? await labelRender.createPolotnoWindow() : labelRender.createRenderWindow(dims, dpi);
  const labelWpx = labelRender.mmToPx(settings.tsplAnchoMm, dpi);
  const labelHpx = labelRender.mmToPx(settings.tsplAltoMm, dpi);
  let ok = 0, fail = 0;
  const errores = [];
  try {
    const cache = new Map(); // url|talle -> job buffer
    for (let i = 0; i < units.length; i++) {
      if (shouldStop && shouldStop()) break;
      const u = units[i];
      let err = null;
      try {
        const key = u.url + '|' + (u.talle || '');
        if (!cache.has(key)) {
          let bmp, xDots = 0, yDots = 0;
          if (esPolotno) {
            // encajar el diseño dentro de la etiqueta troquelada, centrado
            const info = polotnoScene.sceneInfo(escena);
            const targetW = Math.min(labelWpx, Math.round(labelHpx * (info.width / info.height)) || labelWpx);
            bmp = await labelRender.renderSceneToBitmap(win, polotnoScene.fillScene(escena, u), targetW);
            xDots = Math.max(0, Math.floor((labelWpx - bmp.width) / 2));
            yDots = Math.max(0, Math.floor((labelHpx - bmp.height) / 2));
          } else if (settings.disenoEtiqueta === 'imagen' && settings.imagenEtiqueta) {
            bmp = labelRender.loadStaticImage(settings.imagenEtiqueta, dims);
          } else {
            bmp = await labelRender.renderUnitToBitmap(win, u, dims, dpi);
          }
          cache.set(key, tspl.buildTsplJob(bmp.bgra, bmp.width, bmp.height, {
            anchoMm: settings.tsplAnchoMm, altoMm: settings.tsplAltoMm, gapMm: settings.tsplGapMm,
            xDots, yDots,
          }));
        }
        // impresora de red (IP:9100) si está configurada; si no, la del sistema
        await printRaw.sendRaw(settings.tsplHost || settings.printerName, cache.get(key));
        ok++;
      } catch (e) {
        err = String(e && e.message ? e.message : e);
        fail++;
        errores.push({ modelo: u.modelo, talle: u.talle, error: err });
      }
      onProgress && onProgress({ done: i + 1, total: units.length, ok, fail, lastError: err });
    }
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
  return { ok, fail, errores };
}

ipcMain.handle('print:start', async (_e, { units, settings }) => {
  stopPrint = false;
  await bpac.probe();
  const template = settings.templatePath; // escape: plantilla propia de P-touch
  const esTspl = settings.tipoImpresora === 'tspl';
  const usarBpac = !esTspl && settings.usarBpac && bpac.isAvailable();
  const modo = esTspl ? 'tspl' : usarBpac ? 'bpac' : 'fallback';
  const fuente = template ? 'plantilla-propia'
    : settings.disenoEtiqueta === 'imagen' ? 'imagen'
    : disenos.rutaEscena(settings) ? settings.disenoEtiqueta // 'polotno' o 'bundled:<id>'
    : 'generada';
  log.info('print:start', {
    modo, fuente, etiquetas: units.length, impresora: settings.printerName || '(predeterminada)',
    template: template || '(' + fuente + ')',
  });

  const onProgress = (prog) => send('print:progress', prog);
  const shouldStop = () => stopPrint;

  let tempDir = null;
  try {
    let resumen;
    if (esTspl) {
      // térmica genérica (XPrinter/TSC…): trabajos raw TSPL, uno por etiqueta
      resumen = await printBatchTspl(units, settings, onProgress, shouldStop);
    } else if (usarBpac && template) {
      // flujo clásico: plantilla propia con campos nombrados
      resumen = await bpac.printBatch(
        template, units,
        { printerName: settings.printerName, fields: settings.fields, corteAuto: settings.corteAuto },
        onProgress, shouldStop
      );
    } else if (usarBpac) {
      // nuevo default: etiquetas-imagen generadas por la app (sin P-touch)
      const gen = await generarLbxDelLote(units, settings);
      tempDir = gen.tempDir;
      resumen = await bpac.printBatch(
        null, gen.unitsConArchivo,
        { mode: 'files', printerName: settings.printerName, corteAuto: settings.corteAuto },
        onProgress, shouldStop
      );
    } else {
      resumen = await fallback.printBatch(units, settings, onProgress, shouldStop);
    }
    resumen.modo = modo;
    log.info('print:done', { modo, ok: resumen.ok, fail: resumen.fail });
    // detalle por ítem: agrupa las unidades en {modelo, color, talle, cantidad}
    const porItem = new Map();
    for (const u of units) {
      const k = `${u.url}|${u.talle || ''}`;
      if (!porItem.has(k)) porItem.set(k, { modelo: u.modelo, color: u.color, talle: u.talle, sku: u.sku, cantidad: 0 });
      porItem.get(k).cantidad++;
    }
    store.addHistory({
      fecha: new Date().toISOString(),
      modo, total: units.length, ok: resumen.ok, fail: resumen.fail,
      impresora: settings.printerName || '(predeterminada)',
      items: [...porItem.values()],
    });
    (resumen.errores || []).slice(0, 30).forEach((er) =>
      log.warn('  etiqueta fallida', { modelo: er.modelo, talle: er.talle, error: er.error }));
    // resumen operativo a Sentry (siempre, no solo si hay error)
    const nota = modo === 'fallback' ? ' [fallback: no confirma impresión física]' : '';
    sentryEvent(
      `Impresión ${modo}: ${resumen.ok} ok / ${resumen.fail} fallidas${nota}`,
      resumen.fail > 0 ? 'error' : 'info',
      {
        modo, etiquetas: units.length,
        impresora: settings.printerName || '(predeterminada)',
        template: template || null,
        errores: (resumen.errores || []).slice(0, 10),
      }
    );
    return resumen;
  } catch (e) {
    log.error('print:start falló', e && e.stack ? e.stack : String(e));
    throw e;
  } finally {
    if (tempDir) { try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {} }
  }
});
