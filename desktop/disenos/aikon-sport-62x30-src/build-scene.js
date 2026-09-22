// build-scene.js — genera desktop/disenos/aikon-sport-62x30.json: la escena Polotno del
// diseño "Etiquetas prendas aikon sport" (Canva, 62x30 mm, sin QR) reconstruida a partir
// de las medidas exactas del PDF original (en pt). Uso: node build-scene.js [salida.json]
const path = require('path');
const { arimo, elementos, escena, escribir } = require('../comun-src/escena.js');
const { texto, imagen } = elementos(__dirname);

const scene = escena({
  pageId: 'aikon-62x30', anchoPt: 175.5, altoPt: 84.75, fonts: [arimo()],
  children: [
    imagen('logo', 'logo.svg', 8.16, 15.0, 167.04 - 8.16, 24.48 - 15.0),
    imagen('asterisco', 'asterisco.svg', 6.96, 50.88, 16.68 - 6.96, 57.84 - 50.88),
    texto('modelo', '{{modelo}}', { x: 6, capTop: 36.36, width: 175.5 - 12, fontPt: 11.36, align: 'center' }),
    texto('talle', 'TALLE {{talle}}', { x: 6.9, capTop: 57.96, width: 110, fontPt: 10.93, align: 'left' }),
    texto('color', '{{color}}', { x: 6.9, capTop: 69.0, width: 110, fontPt: 10.93, align: 'left' }),
    texto('web', 'WWW.AIKONXMAYOR.COM', { x: 95, capTop: 79.08, width: 173.5 - 95, fontPt: 3.72, align: 'right' }),
  ],
});
escribir(scene, process.argv[2] || path.join(__dirname, '..', 'aikon-sport-62x30.json'));
