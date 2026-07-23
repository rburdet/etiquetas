// label-render.js — renderiza etiquetas a imagen (BGRA) en el proceso main.
//
// Fuente "auto": el HTML de etiqueta existente (qrgen.buildLabelHTML) cargado
// en una BrowserWindow oculta al tamaño del papel en píxeles de impresión
// (300 dpi de la QL-800) y capturado con capturePage().
// Fuente "imagen": un PNG/JPG elegido por el usuario (p.ej. exportado de
// Canva), escalado al tamaño del papel.

const { BrowserWindow, nativeImage } = require('electron');
const { buildLabelHTML } = require('./qrgen');

const DPI = 300;
const mmToPx = (mm) => Math.round((mm / 25.4) * DPI);

// Renderiza una unidad {url, modelo, sku, color, talle, precio} al layout
// automático. Devuelve { bgra, width, height }.
// Reusa una única ventana oculta para todo el lote (la crea el caller).
async function renderUnitToBitmap(win, unit, settings) {
  const wPx = mmToPx(settings.anchoMm);
  const hPx = mmToPx(settings.altoMm);
  // el HTML está en mm; el zoom lo lleva a 300dpi (CSS asume 96dpi)
  const zoom = DPI / 96;

  const html = buildLabelHTML(unit, settings);
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  win.webContents.setZoomFactor(zoom);
  // respiro para fuentes/zoom antes de capturar
  await new Promise((r) => setTimeout(r, 60));

  const img = await win.webContents.capturePage({ x: 0, y: 0, width: wPx, height: hPx });
  const size = img.getSize();
  return { bgra: img.toBitmap(), width: size.width, height: size.height };
}

function createRenderWindow(settings) {
  return new BrowserWindow({
    show: false,
    width: mmToPx(settings.anchoMm),
    height: mmToPx(settings.altoMm),
    useContentSize: true,
    frame: false,
    webPreferences: { offscreen: true },
  });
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

module.exports = { renderUnitToBitmap, createRenderWindow, loadStaticImage, mmToPx, DPI };
