// catalog.js — persistencia del catálogo en chrome.storage.local.
// Guardamos la lista completa de productos + fecha, así no hay que
// re-scrapear cada vez que se abre el panel.

const KEY = 'catalogo_v1';

export async function saveCatalog(productos) {
  const payload = {
    fecha: new Date().toISOString(),
    total: productos.length,
    productos,
  };
  await chrome.storage.local.set({ [KEY]: payload });
  return payload;
}

export async function loadCatalog() {
  const out = await chrome.storage.local.get(KEY);
  return out[KEY] || null;
}

export async function clearCatalog() {
  await chrome.storage.local.remove(KEY);
}

// Settings de etiqueta (tamaño, qué mostrar). También persistidas.
const SKEY = 'settings_v1';

export const DEFAULT_SETTINGS = {
  // Etiqueta vertical (portrait): QR arriba, texto abajo. En el rollo DK-22205
  // el ancho útil es ~62mm; el alto (largo del rollo) es configurable.
  anchoMm: 62,
  altoMm: 80,
  qrMm: 50, // lado del QR
  mostrarArt: true, // línea "ART <sku>" (solo si el producto tiene SKU)
  mostrarPrecio: false,
  mostrarMarca: false,
  marca: 'AIKON SPORT',
};

export async function loadSettings() {
  const out = await chrome.storage.local.get(SKEY);
  return { ...DEFAULT_SETTINGS, ...(out[SKEY] || {}) };
}

export async function saveSettings(s) {
  await chrome.storage.local.set({ [SKEY]: s });
}
