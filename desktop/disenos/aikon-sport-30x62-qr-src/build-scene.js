// build-scene.js — genera desktop/disenos/aikon-sport-30x62-qr.json: la escena Polotno del
// diseño "QR ART OPCION 2" (Canva, 30x62 mm vertical: logo apilado, textos centrados y
// QR abajo) reconstruida a partir de las medidas del PDF original (en pt).
// Uso: node build-scene.js [salida.json]
const path = require('path');
const { arimo, elementos, escena, escribir } = require('../comun-src/escena.js');
const { texto, imagen, qr } = elementos(__dirname);

const W = 84.75, QR = 49.92; // ancho de página y lado del QR (pt)
const scene = escena({
  pageId: 'aikon-30x62-qr', anchoPt: W, altoPt: 175.5, fonts: [arimo()],
  children: [
    imagen('logo', 'logo.svg', 5.28, 13.08, 74.16, 24.12),
    imagen('asterisco', 'asterisco.svg', 31.68, 47.52, 21.36, 11.4),
    texto('modelo', '{{modelo}}', { x: 3, capTop: 65.76, width: W - 6, fontPt: 7.66, align: 'center' }),
    texto('color', '{{color}}', { x: 3, capTop: 75.24, width: W - 6, fontPt: 7.675, align: 'center' }),
    texto('talle', 'TALLE {{talle}}', { x: 3, capTop: 85.44, width: W - 6, fontPt: 7.675, align: 'center' }),
    imagen('asterisco2', 'asterisco.svg', 31.68, 100.32, 21.36, 11.4),
    qr((W - QR) / 2, 119.52, QR),
  ],
});
escribir(scene, process.argv[2] || path.join(__dirname, '..', 'aikon-sport-30x62-qr.json'));
