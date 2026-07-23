// gen-sample-lbx.js — genera .lbx de muestra para la verificación en CI.
// Dibuja la etiqueta con un render sintético (sin Electron: no hay capturePage
// en CI headless de este script), usando la matriz del QR real y texto como
// bloques — suficiente para validar que b-PAC abre y renderiza el .lbx.
// El render real de la app (HTML) se valida después en la máquina del usuario.

const fs = require('fs');
const path = require('path');
const qrcode = require('../qrcode.js');
const { buildImageLbx } = require('../lbx-gen.js');

const DPI = 300;
const mmToPx = (mm) => Math.round((mm / 25.4) * DPI);

// lienzo BGRA blanco
function canvas(w, h) {
  const buf = Buffer.alloc(w * h * 4, 255);
  return {
    buf, w, h,
    set(x, y) {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const o = (y * w + x) * 4;
      buf[o] = 0; buf[o + 1] = 0; buf[o + 2] = 0; buf[o + 3] = 255;
    },
    rect(x0, y0, ww, hh) {
      for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + ww; x++) this.set(x, y);
    },
  };
}

// fuente de bloques 5x7 mínima para el texto de prueba
const GLYPHS = {
  A: ['01110','10001','10001','11111','10001','10001','10001'],
  E: ['11111','10000','10000','11110','10000','10000','11111'],
  I: ['11111','00100','00100','00100','00100','00100','11111'],
  K: ['10001','10010','10100','11000','10100','10010','10001'],
  N: ['10001','11001','10101','10011','10001','10001','10001'],
  O: ['01110','10001','10001','10001','10001','10001','01110'],
  P: ['11110','10001','10001','11110','10000','10000','10000'],
  R: ['11110','10001','10001','11110','10100','10010','10001'],
  S: ['01111','10000','10000','01110','00001','00001','11110'],
  T: ['11111','00100','00100','00100','00100','00100','00100'],
  U: ['10001','10001','10001','10001','10001','10001','01110'],
  ' ': ['00000','00000','00000','00000','00000','00000','00000'],
};

function drawText(cv, texto, x0, y0, escala) {
  let x = x0;
  for (const ch of texto.toUpperCase()) {
    const g = GLYPHS[ch] || GLYPHS[' '];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) {
      if (g[r][c] === '1') cv.rect(x + c * escala, y0 + r * escala, escala, escala);
    }
    x += 6 * escala;
  }
}

function main() {
  const outDir = process.argv[2] || '.';
  const settings = { anchoMm: 62, altoMm: 70 };
  const W = mmToPx(settings.anchoMm), H = mmToPx(settings.altoMm);

  const muestras = [
    { nombre: 'muestra-1', texto: 'PRUEBA UNO', url: 'https://www.aikonxmayor.com/productos/remera-marin-marino/' },
    { nombre: 'muestra-2', texto: 'PRUEBA KIT', url: 'https://www.aikonxmayor.com/productos/remera-amak-lila/' },
  ];

  for (const m of muestras) {
    const cv = canvas(W, H);
    // borde para ver los límites del área imprimible
    cv.rect(0, 0, W, 4); cv.rect(0, H - 4, W, 4); cv.rect(0, 0, 4, H); cv.rect(W - 4, 0, 4, H);
    // texto arriba
    drawText(cv, m.texto, 40, 60, 10);
    // QR real abajo (escaneable si el render de b-PAC es fiel)
    const qr = qrcode(0, 'M'); qr.addData(m.url); qr.make();
    const n = qr.getModuleCount();
    const qrPx = mmToPx(38); const cell = Math.floor(qrPx / n);
    const qx = Math.floor((W - n * cell) / 2), qy = 200;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) cv.rect(qx + c * cell, qy + r * cell, cell, cell);
    }
    const lbx = buildImageLbx(cv.buf, W, H, settings);
    const out = path.join(outDir, m.nombre + '.lbx');
    fs.writeFileSync(out, lbx);
    console.log('generado:', out, lbx.length, 'bytes');
  }
}

main();
