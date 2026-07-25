// polotno-spike.js — valida en CI que el renderer MIT de polotno-node@2.15.19
// sirve para nuestras etiquetas: arma un diseño con casilleros {{variables}},
// los sustituye con datos reales de un producto, agrega el QR como imagen y
// renderiza a PNG. Si el PNG sale bien (sin watermark, texto correcto, QR
// nítido), la integración en la app va.
//
// Uso: node polotno-spike.js <outDir>   (requiere: npm i polotno-node@2.15.19 puppeteer)

const fs = require('fs');
const path = require('path');
const qrcode = require('../qrcode.js');

const DPI = 300;
const mmToPx = (mm) => Math.round((mm / 25.4) * DPI);

// QR como data URI (GIF, soportado por polotno como imagen)
function qrDataUri(texto) {
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  return qr.createDataURL(8, 0);
}

// diseño de etiqueta 62x70mm con casilleros variables (como saldría del Studio)
// Nota: cada elemento y página llevan `id` — el store de Polotno los requiere
// para armar la escena (sin ids, loadJSON no crea las páginas).
function buildScene() {
  const W = mmToPx(62), H = mmToPx(70);
  let n = 0;
  const texto = (t, y, size, bold) => ({
    id: 'el-' + (++n),
    type: 'text', x: 0, y, width: W, height: Math.round(size * 1.4),
    text: t, fontSize: size, fontFamily: 'Roboto',
    fontWeight: bold ? 'bold' : 'normal', align: 'center', fill: 'black',
  });
  const qrSize = mmToPx(38);
  return {
    width: W, height: H, fonts: [], unit: 'px', dpi: DPI,
    pages: [{
      id: 'page1', width: W, height: H, background: 'white', bleed: 0,
      children: [
        texto('{{modelo}}', mmToPx(4), mmToPx(5), true),
        texto('TALLE "{{talle}}"', mmToPx(11), mmToPx(4.5), true),
        texto('{{color}}', mmToPx(17), mmToPx(4.5), true),
        texto('ART {{art}}', mmToPx(23), mmToPx(4), false),
        { id: 'el-qr', type: 'image', name: 'qr', x: Math.round((W - qrSize) / 2), y: mmToPx(29), width: qrSize, height: qrSize, src: 'QR_PLACEHOLDER' },
      ],
    }],
  };
}

// sustitución de casilleros: igual que hará la app por cada producto
function fillScene(scene, unit) {
  const clon = JSON.parse(JSON.stringify(scene));
  const campos = { modelo: unit.modelo, talle: unit.talle, color: unit.color, art: unit.sku };
  for (const page of clon.pages) {
    for (const el of page.children) {
      if (el.type === 'text') {
        el.text = el.text.replace(/\{\{(\w+)\}\}/g, (_, k) => campos[k] != null ? String(campos[k]) : '');
      }
      if (el.type === 'image' && (el.name === 'qr' || el.src === 'QR_PLACEHOLDER')) {
        el.src = qrDataUri(unit.url);
      }
    }
  }
  return clon;
}

async function main() {
  const outDir = process.argv[2] || '.';
  const { createInstance } = require('polotno-node');
  const instance = await createInstance({ key: 'etiquetas-aikon-spike' });

  const unit = {
    modelo: 'REMERA MARIN', talle: 'S', color: 'MARINO', sku: '104',
    url: 'https://www.aikonxmayor.com/productos/remera-marin-marino/',
  };
  const scene = fillScene(buildScene(), unit);

  const b64 = await instance.jsonToImageBase64(scene, { pageId: 'page1', mimeType: 'image/png' });
  const out = path.join(outDir, 'polotno-muestra.png');
  fs.writeFileSync(out, Buffer.from(b64, 'base64'));
  console.log('render OK ->', out, fs.statSync(out).size, 'bytes');
  await instance.close();
}

main().catch((e) => { console.error('SPIKE FALLÓ:', e); process.exit(1); });
