// tspl-test.js — prueba física del backend TSPL SIN Electron (Node puro).
// Dibuja una etiqueta de test (borde + texto + QR real) y la manda a la
// impresora térmica por CUPS (Mac/Linux) o por red (IP:9100).
//
// Uso (desde desktop/):
//   node test/tspl-test.js                     # impresora predeterminada
//   node test/tspl-test.js XP-410B             # por nombre de CUPS (lpstat -p)
//   node test/tspl-test.js 192.168.1.50        # térmica de red (TCP 9100)
//   ANCHO=100 ALTO=150 GAP=3 node test/tspl-test.js XP-410B

const qrcode = require('../qrcode.js');
const { buildTsplJob } = require('../tspl.js');
const { sendRaw } = require('../print-raw.js');

const DPI = 203;
const mmToPx = (mm) => Math.round((mm / 25.4) * DPI);

const ANCHO = Number(process.env.ANCHO || 100);
const ALTO = Number(process.env.ALTO || 150);
const GAP = Number(process.env.GAP || 3);

// lienzo BGRA blanco con helpers
const W = mmToPx(ANCHO), H = mmToPx(ALTO);
const bgra = Buffer.alloc(W * H * 4, 255);
function rect(x0, y0, w, h) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const o = (y * W + x) * 4;
    bgra[o] = 0; bgra[o + 1] = 0; bgra[o + 2] = 0;
  }
}

// borde grueso (para ver alineación con el troquel) + esquina marcada (orientación)
const b = mmToPx(1.5);
rect(0, 0, W, b); rect(0, H - b, W, b); rect(0, 0, b, H); rect(W - b, 0, b, H);
rect(0, 0, mmToPx(12), mmToPx(12)); // cuadrado sólido arriba-izquierda

// QR real centrado (si escanea, la densidad y el bitmap están bien)
const qr = qrcode(0, 'M');
qr.addData('https://www.aikonxmayor.com/productos/remera-marin-marino/');
qr.make();
const n = qr.getModuleCount();
const qrMm = Math.min(50, ANCHO - 20);
const cell = Math.max(2, Math.floor(mmToPx(qrMm) / n));
const qx = Math.floor((W - n * cell) / 2), qy = Math.floor((H - n * cell) / 2);
for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
  if (qr.isDark(r, c)) rect(qx + c * cell, qy + r * cell, cell, cell);
}

// franjas de densidad abajo (para calibrar DENSITY si sale tenue)
for (let i = 0; i < 5; i++) rect(mmToPx(10 + i * 16), H - mmToPx(10), mmToPx(8), mmToPx(6));

const job = buildTsplJob(bgra, W, H, { anchoMm: ANCHO, altoMm: ALTO, gapMm: GAP });
const destino = process.argv[2] || '';
console.log(`Etiqueta de test ${ANCHO}x${ALTO}mm (${W}x${H}px @203dpi), trabajo TSPL: ${job.length} bytes`);
console.log('Destino:', destino || '(impresora predeterminada del sistema)');

sendRaw(destino, job)
  .then((r) => console.log('✓ enviado:', r, '\nSi salió bien: borde alineado al troquel, cuadrado arriba-izquierda, QR escaneable.'))
  .catch((e) => { console.error('✗ error:', e.message); process.exit(1); });
