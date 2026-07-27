// label-render.js — renderiza etiquetas a imagen (BGRA) en el proceso main.
//
// Fuente "auto": el HTML de etiqueta existente (qrgen.buildLabelHTML) cargado
// en una BrowserWindow oculta al tamaño del papel en píxeles de impresión
// (300 dpi de la QL-800) y capturado con capturePage().
// Fuente "imagen": un PNG/JPG elegido por el usuario (p.ej. exportado de
// Canva), escalado al tamaño del papel.

const { BrowserWindow, nativeImage } = require('electron');
const { buildLabelHTML } = require('./qrgen');

const DPI = 300; // QL-800; las térmicas TSPL suelen ser 203
const mmToPx = (mm, dpi = DPI) => Math.round((mm / 25.4) * dpi);

// Renderiza una unidad {url, modelo, sku, color, talle, precio} al layout
// automático. Devuelve { bgra, width, height }.
// Reusa una única ventana oculta para todo el lote (la crea el caller).
async function renderUnitToBitmap(win, unit, settings, dpi = DPI) {
  const wPx = mmToPx(settings.anchoMm, dpi);
  const hPx = mmToPx(settings.altoMm, dpi);
  // el HTML está en mm; el zoom lo lleva al dpi de impresión (CSS asume 96dpi)
  const zoom = dpi / 96;

  const html = buildLabelHTML(unit, settings);
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  win.webContents.setZoomFactor(zoom);
  // respiro para fuentes/zoom antes de capturar
  await new Promise((r) => setTimeout(r, 60));

  const img = await win.webContents.capturePage({ x: 0, y: 0, width: wPx, height: hPx });
  const size = img.getSize();
  return { bgra: img.toBitmap(), width: size.width, height: size.height };
}

function createRenderWindow(settings, dpi = DPI) {
  return new BrowserWindow({
    show: false,
    width: mmToPx(settings.anchoMm, dpi),
    height: mmToPx(settings.altoMm, dpi),
    useContentSize: true,
    frame: false,
    webPreferences: { offscreen: true },
  });
}

// --- render de diseños de Polotno (cliente MIT vendorizado) -----------------
const path = require('path');

// ventana oculta con el cliente de render de polotno-node 2.15.19 (MIT, local)
async function createPolotnoWindow() {
  const win = new BrowserWindow({
    show: false,
    width: 800,
    height: 800,
    frame: false,
    webPreferences: { offscreen: true },
  });
  await win.loadFile(path.join(__dirname, 'polotno-client', 'index.html'), {
    query: { key: 'etiquetas-aikon-local' },
  });
  return win;
}

// Renderiza una escena (JSON ya con los casilleros sustituidos) al tamaño
// de la etiqueta en px de impresión. Devuelve { bgra, width, height }.
async function renderSceneToBitmap(win, scene, targetWidthPx) {
  const page = (scene.pages || [])[0] || {};
  const sceneW = Number(page.width) || Number(scene.width) || 1;
  const pixelRatio = targetWidthPx / sceneW;
  const dataUrl = await win.webContents.executeJavaScript(`
    (async () => {
      store.loadJSON(${JSON.stringify(scene)});
      if (store.setElementsPixelRatio) store.setElementsPixelRatio(${pixelRatio});
      await store.waitLoading();
      return await store.toDataURL({ pageId: ${JSON.stringify(page.id || '')} || undefined, pixelRatio: ${pixelRatio}, mimeType: 'image/png' });
    })()
  `, true);
  const img = nativeImage.createFromDataURL(dataUrl);
  const size = img.getSize();
  return { bgra: img.toBitmap(), width: size.width, height: size.height };
}

// Imagen estática del usuario (etiqueta completa, p.ej. PNG de Canva),
// escalada al tamaño del papel a 300 dpi.
function loadStaticImage(ruta, settings) {
  const img = nativeImage.createFromPath(ruta);
  if (!img || img.isEmpty()) throw new Error('no se pudo leer la imagen de etiqueta: ' + ruta);
  const wPx = mmToPx(settings.anchoMm);
  const hPx = mmToPx(settings.altoMm);
  const escalada = img.resize({ width: wPx, height: hPx, quality: 'best' });
  const size = escalada.getSize();
  return { bgra: escalada.toBitmap(), width: size.width, height: size.height };
}

module.exports = {
  renderUnitToBitmap, createRenderWindow, loadStaticImage,
  createPolotnoWindow, renderSceneToBitmap, mmToPx, DPI,
};
