// bpac.js — puente a Brother b-PAC (SDK oficial), SOLO Windows.
//
// b-PAC es un componente COM que Brother instala aparte (b-PAC Client Component /
// SDK). Lo llamamos desde Node vía `winax` (COM automation).
//
// Flujo por etiqueta (esto es lo que da la "confirmación real"): se abre una
// plantilla .lbx (diseñada en P-touch Editor con objetos nombrados), se setea
// el valor de cada objeto por nombre, y se imprime UNA etiqueta capturando el
// resultado. Si falta papel / la impresora está offline / la tapa está abierta,
// StartPrint/PrintOut devuelven false y lo contamos como fallo real.
//
// Ver templates/README-plantilla.md para armar el .lbx.
//
// NOTA: la API exacta de b-PAC puede variar levemente entre versiones del SDK.
// Todo va con try/catch defensivo; si algún método difiere, se ajusta acá.

let winax = null;
let winaxError = null;
try {
  // require perezoso: en Linux/Mac winax no está (optionalDependency) y no rompe.
  winax = require('winax');
} catch (e) {
  winax = null;
  winaxError = String(e && e.message ? e.message : e);
}
let lastComError = null;

// Nombres de los objetos dentro del .lbx (se pueden sobrescribir desde settings).
const DEFAULT_FIELDS = {
  qr: 'qr', // objeto código de barras QR (usa .Text para el contenido)
  modelo: 'modelo',
  art: 'art',
  talle: 'talle',
  color: 'color',
};

function isAvailable() {
  if (process.platform !== 'win32' || !winax) return false;
  try {
    const doc = new winax.Object('bpac.Document');
    const ok = !!doc;
    try { doc.Close(); } catch (_) {}
    return ok;
  } catch (e) {
    lastComError = String(e && e.message ? e.message : e);
    return false;
  }
}

// diagnóstico: por qué b-PAC está o no disponible (va al log)
function status() {
  const avail = isAvailable();
  return {
    platform: process.platform,
    winaxLoaded: !!winax,
    winaxError,
    comOk: avail,
    comError: avail ? null : lastComError,
  };
}

function setText(doc, name, value) {
  if (!name) return;
  try {
    const obj = doc.GetObject(name);
    if (obj) obj.Text = value == null ? '' : String(value);
  } catch (_) {
    // objeto inexistente en la plantilla: se ignora (campo opcional)
  }
}

// Devuelve la lista de impresoras que b-PAC ve instaladas (para elegir la QL-800).
function listPrinters() {
  if (!isAvailable()) return [];
  try {
    const doc = new winax.Object('bpac.Document');
    const printer = doc.Printer;
    const arr = printer.GetInstalledPrinters();
    const out = Array.isArray(arr) ? arr : (arr && arr.toArray ? arr.toArray() : []);
    try { doc.Close(); } catch (_) {}
    return out.filter(Boolean).map(String);
  } catch (_) {
    return [];
  }
}

// Imprime un lote. units: [{ url, modelo, sku, color, talle }].
// onProgress({done,total,ok,fail,lastError}) por cada etiqueta.
// Devuelve { ok, fail, errores }.
function printBatch(templatePath, units, opts = {}, onProgress, shouldStop) {
  if (!isAvailable()) throw new Error('b-PAC no está disponible (¿Windows + b-PAC SDK instalado?)');
  const fields = { ...DEFAULT_FIELDS, ...(opts.fields || {}) };
  const printerName = opts.printerName || null;
  const copies = opts.copies || 1;
  // flags de corte de b-PAC (PrintOptionConstants):
  //   bpoAutoCut = 0x1        -> corta cada etiqueta
  //   bpoChainPrint = 0x400   -> tira continua, sin cortar entre etiquetas
  const BPO_AUTOCUT = 0x1;
  const BPO_CHAINPRINT = 0x400;
  const printOption = opts.corteAuto === false ? BPO_CHAINPRINT : BPO_AUTOCUT;

  const doc = new winax.Object('bpac.Document');
  if (!doc.Open(templatePath)) {
    try { doc.Close(); } catch (_) {}
    throw new Error('No se pudo abrir la plantilla: ' + templatePath);
  }

  // seleccionar impresora (si se indicó)
  if (printerName) {
    try { doc.SetPrinter(printerName, true); } catch (_) {}
  }

  let ok = 0, fail = 0;
  const errores = [];

  for (let i = 0; i < units.length; i++) {
    if (shouldStop && shouldStop()) break;
    const u = units[i];
    let err = null;
    try {
      setText(doc, fields.qr, u.url);
      setText(doc, fields.modelo, u.modelo);
      setText(doc, fields.art, u.sku ? 'ART ' + u.sku : '');
      setText(doc, fields.talle, u.talle ? 'TALLE "' + u.talle + '"' : '');
      setText(doc, fields.color, u.color);

      if (!doc.StartPrint('', printOption)) throw new Error('StartPrint falló (impresora offline / sin papel?)');
      if (!doc.PrintOut(copies, 0)) {
        try { doc.EndPrint(); } catch (_) {}
        throw new Error('PrintOut falló');
      }
      doc.EndPrint();
      ok++;
    } catch (e) {
      err = String(e && e.message ? e.message : e);
      fail++;
      errores.push({ ...u, error: err });
    }
    onProgress && onProgress({ done: i + 1, total: units.length, ok, fail, lastError: err });
  }

  try { doc.Close(); } catch (_) {}
  return { ok, fail, errores };
}

module.exports = { isAvailable, status, listPrinters, printBatch, DEFAULT_FIELDS };
