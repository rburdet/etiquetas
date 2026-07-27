// store.js — persistencia simple en disco (userData) sin dependencias.
const fs = require('fs');
const path = require('path');

let baseDir = '.';
function init(dir) { baseDir = dir; }

function file(name) { return path.join(baseDir, name); }

function readJSON(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch (_) {
    return fallback;
  }
}
function writeJSON(name, data) {
  fs.writeFileSync(file(name), JSON.stringify(data), 'utf8');
}

const DEFAULT_SETTINGS = {
  storeBase: 'https://www.aikonxmayor.com',
  sitemapUrl: 'https://www.aikonxmayor.com/sitemap.xml',
  // API oficial de Tiendanube (Aplicaciones a medida): si hay credenciales,
  // "Actualizar catálogo" usa la API (rápida y completa) en vez del scraping.
  apiStoreId: '',
  apiToken: '',
  anchoMm: 62,
  altoMm: 70,
  qrMm: 38,
  mostrarArt: true,
  mostrarPrecio: false,
  mostrarMarca: false,
  marca: 'AIKON SPORT',
  // impresión
  tipoImpresora: 'bpac', // 'bpac' = Brother QL-800 | 'tspl' = térmica genérica (XPrinter, TSC…)
  tsplAnchoMm: 100, // tamaño de la etiqueta troquelada en la térmica genérica
  tsplAltoMm: 150,
  tsplGapMm: 3,
  tsplHost: '', // impresora de red (IP[:puerto], TCP 9100); si está, pisa printerName
  printerName: '', // vacío = predeterminada
  usarBpac: true, // si hay b-PAC, usarlo; si no, fallback
  templatePath: '', // ruta al .lbx
  corteAuto: true, // b-PAC: cortar cada etiqueta (false = tira continua/chain print)
  // diseño de etiqueta: 'auto' = layout generado por la app (default, sin P-touch);
  // 'imagen' = imagen completa elegida por el usuario (p.ej. PNG de Canva)
  disenoEtiqueta: 'auto', // 'auto' | 'imagen' | 'polotno'
  imagenEtiqueta: '', // ruta de la imagen cuando disenoEtiqueta = 'imagen'
  polotnoScenePath: '', // ruta del .json de Polotno Studio cuando = 'polotno'
  mostrarLogo: true, // logo de la marca arriba de la etiqueta (layout automático)
  fields: { qr: 'qr', modelo: 'modelo', art: 'art', talle: 'talle', color: 'color' },
  // telemetría (Sentry)
  telemetria: true, // enviar reportes de error; se puede desactivar (aplica al reiniciar)
  sentryDsn: 'https://fbe540380bcc46718c207e347c9e0f92@o4511779400384512.ingest.us.sentry.io/4511779402088448',
};

function loadCatalog() { return readJSON('catalogo.json', null); }
function clearCatalog() {
  try { fs.unlinkSync(file('catalogo.json')); } catch (_) {}
}
function saveCatalog(productos, extra) {
  const payload = { fecha: new Date().toISOString(), total: productos.length, productos, ...(extra || {}) };
  writeJSON('catalogo.json', payload);
  return payload;
}
function loadSettings() { return { ...DEFAULT_SETTINGS, ...readJSON('settings.json', {}) }; }
function saveSettings(s) { writeJSON('settings.json', s); return s; }

// --- historial de impresiones ---
function loadHistory() { return readJSON('historial.json', []); }
function addHistory(entrada) {
  const hist = loadHistory();
  hist.unshift(entrada); // más reciente primero
  const recortado = hist.slice(0, 200);
  writeJSON('historial.json', recortado);
  return recortado;
}

module.exports = {
  init, loadCatalog, saveCatalog, clearCatalog, loadSettings, saveSettings,
  loadHistory, addHistory, DEFAULT_SETTINGS,
};
