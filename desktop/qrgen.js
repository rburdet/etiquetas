// qrgen.js — genera el HTML de una etiqueta (usado por el fallback de
// impresión y por el render a imagen del pipeline b-PAC).
const fs = require('fs');
const path = require('path');
const qrcode = require('./qrcode.js');

// logo de la marca embebido como data URI (una sola copia en renderer/)
let LOGO_URI = '';
try {
  const b = fs.readFileSync(path.join(__dirname, 'renderer', 'logo.png'));
  LOGO_URI = 'data:image/png;base64,' + b.toString('base64');
} catch (_) { LOGO_URI = ''; }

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
// Orden: logo, nombre, talle, color, Nº artículo, y el QR abajo (más chico).
function buildLabelHTML(unit, s) {
  const lines = [];
  lines.push(`<div class="modelo">${esc(unit.modelo)}</div>`);
  if (unit.talle) lines.push(`<div class="talle">TALLE "${esc(unit.talle)}"</div>`);
  lines.push(`<div class="color">${esc(unit.color)}</div>`);
  if (unit.sku) lines.push(`<div class="art">ART ${esc(unit.sku)}</div>`);

  const logo = (s.mostrarLogo !== false && LOGO_URI)
    ? `<img class="logo" src="${LOGO_URI}" alt="" />` : '';

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${s.anchoMm}mm ${s.altoMm}mm; margin: 0; }
    html, body { margin: 0; padding: 0; }
    .label { width: ${s.anchoMm}mm; height: ${s.altoMm}mm; box-sizing: border-box;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 1.5mm; padding: 2mm; color: #000; font-family: Arial, sans-serif; overflow: hidden; }
    .logo { width: 80%; max-height: 9mm; object-fit: contain; margin-bottom: 1mm; }
    .info { width: 100%; text-align: center; line-height: 1.15; }
    .modelo { font-weight: 800; font-size: 5mm; text-transform: uppercase; }
    .talle { font-weight: 700; font-size: 4.5mm; }
    .color { font-weight: 800; font-size: 4.5mm; text-transform: uppercase; }
    .art { font-weight: 700; font-size: 4mm; }
    .qr { width: ${s.qrMm}mm; height: ${s.qrMm}mm; }
    .qr svg { display: block; width: 100%; height: 100%; }
  </style></head><body>
    <div class="label">${logo}<div class="info">${lines.join('')}</div><div class="qr">${qrSvg(unit.url)}</div></div>
  </body></html>`;
}

module.exports = { buildLabelHTML, qrSvg };
