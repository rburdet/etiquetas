// label-render.js — renderiza etiquetas a imagen (BGRA) en el proceso main.
//
// Fuente "auto": el HTML de etiqueta existente (qrgen.buildLabelHTML) cargado
// en una BrowserWindow oculta al tamaño del papel en píxeles de impresión
// (300 dpi de la QL-800) y capturado con capturePage().
// Fuente "imagen": un PNG/JPG elegido por el usuario (p.ej. exportado de
// Canva), escalado al tamaño del papel.

const { BrowserWindow, nativeImage } = require('electron');
const { buildLabelHTML } = require('./qrgen');
const { rotateBgra90 } = require('./lbx-gen');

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

// Script para la ventana de Polotno: carga la escena y devuelve el PNG (data URL)
// de la página a ese pixelRatio. Los textos que no entran en su caja (p.ej. un
// modelo largo) los achica Polotno solo hasta que entren, en uno o dos renglones.
function scriptRender(scene, pixelRatio) {
  const page = (scene.pages || [])[0] || {};
  return `(async () => {
    store.loadJSON(${JSON.stringify(scene)});
    if (store.setElementsPixelRatio) store.setElementsPixelRatio(${pixelRatio});
    await store.waitLoading();
    return await store.toDataURL({ pageId: ${JSON.stringify(page.id || '')} || undefined, pixelRatio: ${pixelRatio}, mimeType: 'image/png' });
  })()`;
}

// PNG (data URL) de una escena (JSON ya con los casilleros sustituidos) con
// ancho = targetWidthPx. Sirve para la vista previa.
function renderSceneToPng(win, scene, targetWidthPx) {
  return win.webContents.executeJavaScript(scriptRender(scene, targetWidthPx / pageSize(scene).width), true);
}

// Renderiza una escena al tamaño de la etiqueta en px de impresión.
// Devuelve { bgra, width, height }.
async function renderSceneToBitmap(win, scene, targetWidthPx) {
  const img = nativeImage.createFromDataURL(await renderSceneToPng(win, scene, targetWidthPx));
  const size = img.getSize();
  return { bgra: img.toBitmap(), width: size.width, height: size.height };
}

// --- orientación de escenas -------------------------------------------------
// Los diseños verticales (p.ej. Aikon Sport 30×62 mm) se giran 90° para que su
// lado de 62 mm quede a lo ancho del rollo; en etiqueta troquelada se giran si
// así entran más grandes. El bitmap final siempre va con el ancho = ancho del papel.

// Tamaño de la página de la escena en px.
function pageSize(scene) {
  const page = (scene.pages || [])[0] || {};
  return {
    width: Number(page.width) || Number(scene.width) || 1,
    height: Number(page.height) || Number(scene.height) || 1,
  };
}

// Tamaño físico de la escena en mm si el diseño lo declara (unit distinto de px); null si no.
function sceneMm(scene) {
  const unit = String(scene.unit || 'px').toLowerCase();
  if (unit === 'px') return null;
  const dpi = Number(scene.dpi) || 72;
  const { width, height } = pageSize(scene);
  return { width: (width / dpi) * 25.4, height: (height / dpi) * 25.4 };
}

// Rollo continuo de anchoMm (QL-800): ¿girar el diseño? Sí cuando su alto es el
// lado que mide como el rollo (30×62 mm vertical en un rollo de 62 → sí; 62×30 → no).
function girarParaRollo(scene, anchoMm) {
  const mm = sceneMm(scene);
  return !!mm && Math.abs(mm.height - anchoMm) < Math.abs(mm.width - anchoMm);
}

// Etiqueta troquelada de labelW×labelH px (TSPL): orientación con la que el diseño
// queda más grande, y el ancho de render de la escena para esa orientación.
function encajeEnEtiqueta(scene, labelWpx, labelHpx) {
  const { width, height } = pageSize(scene);
  const derecho = Math.min(labelWpx / width, labelHpx / height);
  const girado = Math.min(labelWpx / height, labelHpx / width);
  const girar = girado > derecho;
  // floor: que el redondeo del otro lado nunca pase el borde de la etiqueta
  return { girar, targetWidthPx: Math.max(1, Math.floor(width * (girar ? girado : derecho))) };
}

const girar90 = (bmp) => rotateBgra90(bmp.bgra, bmp.width, bmp.height);

// Render para rollo continuo: bitmap con ancho = anchoMm en px (girado si hace falta).
async function renderSceneForRoll(win, scene, anchoMm, dpi = DPI) {
  const rolloPx = mmToPx(anchoMm, dpi);
  if (!girarParaRollo(scene, anchoMm)) return renderSceneToBitmap(win, scene, rolloPx);
  const { width, height } = pageSize(scene);
  const bmp = await renderSceneToBitmap(win, scene, Math.round(rolloPx * (width / height))); // alto = ancho del rollo
  return girar90(bmp);
}

// Render para etiqueta troquelada: el diseño encajado en labelW×labelH px (girado si así entra más grande).
async function renderSceneToFit(win, scene, labelWpx, labelHpx) {
  const { girar, targetWidthPx } = encajeEnEtiqueta(scene, labelWpx, labelHpx);
  const bmp = await renderSceneToBitmap(win, scene, targetWidthPx);
  return girar ? girar90(bmp) : bmp;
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
  createPolotnoWindow, renderSceneToPng, renderSceneToBitmap, renderSceneForRoll, renderSceneToFit,
  sceneMm, girarParaRollo, encajeEnEtiqueta, mmToPx, DPI,
};
