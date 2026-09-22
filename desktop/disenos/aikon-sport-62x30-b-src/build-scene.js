// build-scene.js — genera desktop/disenos/aikon-sport-62x30-b.json: la escena Polotno del
// diseño "Etiq AS" (Canva, 62x30 mm, sin QR ni dirección web: asterisco y modelo en la
// misma línea) reconstruida a partir de las medidas del PDF original (en pt).
// Uso: node build-scene.js [salida.json]
const path = require('path');
const { arimo, elementos, escena, escribir } = require('../comun-src/escena.js');
const { texto, imagen } = elementos(__dirname);

const scene = escena({
  pageId: 'aikon-62x30-b', anchoPt: 175.5, altoPt: 84.75, fonts: [arimo()],
  children: [
    imagen('logo', 'logo.svg', 4.08, 11.16, 167.52, 10.08),
    imagen('asterisco', 'asterisco.svg', 4.44, 29.36, 25.44, 13.56),
    texto('modelo', '{{modelo}}', { x: 31.9, capTop: 29.88, width: 175.5 - 31.9 - 2, fontPt: 14.18, align: 'left' }),
    texto('talle', 'TALLE {{talle}}', { x: 4.45, capTop: 48.72, width: 120, fontPt: 14.17, align: 'left' }),
    texto('color', '{{color}}', { x: 4.45, capTop: 65.64, width: 175.5 - 4.45 - 2, fontPt: 14.17, align: 'left' }),
  ],
});
escribir(scene, process.argv[2] || path.join(__dirname, '..', 'aikon-sport-62x30-b.json'));
