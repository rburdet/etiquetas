// qrgen.js — genera el HTML de una etiqueta (para el fallback de impresión
// silenciosa sin b-PAC). El QR se arma con qrcode-generator (corre en Node).
const qrcode = require('./qrcode.js');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(String(text || ''));
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

// unit: { url, modelo, sku, color, talle, precio }
function buildLabelHTML(unit, s) {
  const lines = [];
  lines.push(`<div class="modelo">${esc(unit.modelo)}</div>`);
  if (s.mostrarArt && unit.sku) lines.push(`<div class="art">ART ${esc(unit.sku)}</div>`);
  if (unit.talle) lines.push(`<div class="talle">TALLE "${esc(unit.talle)}"</div>`);
  lines.push(`<div class="color">${esc(unit.color)}</div>`);
  if (s.mostrarPrecio && unit.precio != null) {
    lines.push(`<div class="precio">$${Number(unit.precio).toLocaleString('es-AR')}</div>`);
  }
  if (s.mostrarMarca && s.marca) lines.push(`<div class="marca">${esc(s.marca)}</div>`);

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${s.anchoMm}mm ${s.altoMm}mm; margin: 0; }
    html, body { margin: 0; padding: 0; }
    .label { width: ${s.anchoMm}mm; height: ${s.altoMm}mm; box-sizing: border-box;
      display: flex; flex-direction: column; align-items: center; justify-content: flex-start;
      gap: 2mm; padding: 3mm 2mm; color: #000; font-family: Arial, sans-serif; overflow: hidden; }
    .qr { width: ${s.qrMm}mm; height: ${s.qrMm}mm; }
    .qr svg { display: block; width: 100%; height: 100%; }
    .info { width: 100%; text-align: center; line-height: 1.15; }
    .modelo { font-weight: 800; font-size: 5mm; text-transform: uppercase; }
    .art { font-weight: 700; font-size: 4mm; }
    .talle { font-weight: 700; font-size: 4.5mm; }
    .color { font-weight: 800; font-size: 4.5mm; text-transform: uppercase; }
    .precio { font-weight: 700; font-size: 4mm; }
    .marca { font-size: 3mm; color: #444; margin-top: 1mm; letter-spacing: .5px; }
  </style></head><body>
    <div class="label"><div class="qr">${qrSvg(unit.url)}</div><div class="info">${lines.join('')}</div></div>
  </body></html>`;
}

module.exports = { buildLabelHTML, qrSvg };
