// print-fallback.js — impresión silenciosa SIN b-PAC (cualquier OS).
// Carga cada etiqueta como HTML en una ventana oculta y la imprime como un
// trabajo separado a la impresora elegida. El callback de print() da el estado
// de ENVÍO por etiqueta (no detecta falta de papel como b-PAC, pero sí si la
// impresora está offline o el trabajo no se pudo encolar).
const { BrowserWindow } = require('electron');
const { buildLabelHTML } = require('./qrgen');

async function printBatch(units, settings, onProgress, shouldStop) {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: false } });
  let ok = 0, fail = 0;
  const errores = [];

  try {
    for (let i = 0; i < units.length; i++) {
      if (shouldStop && shouldStop()) break;
      const u = units[i];
      let err = null;
      try {
        const html = buildLabelHTML(u, settings);
        await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
        await new Promise((resolve, reject) => {
          win.webContents.print(
            {
              silent: true,
              printBackground: true,
              deviceName: settings.printerName || undefined,
              margins: { marginType: 'none' },
              // tamaño custom en micrones (1mm = 1000µm)
              pageSize: { width: settings.anchoMm * 1000, height: settings.altoMm * 1000 },
            },
            (success, reason) => (success ? resolve() : reject(new Error(reason || 'print falló')))
          );
        });
        ok++;
      } catch (e) {
        err = String(e && e.message ? e.message : e);
        fail++;
        errores.push({ ...u, error: err });
      }
      onProgress && onProgress({ done: i + 1, total: units.length, ok, fail, lastError: err });
    }
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }

  return { ok, fail, errores };
}

module.exports = { printBatch };
