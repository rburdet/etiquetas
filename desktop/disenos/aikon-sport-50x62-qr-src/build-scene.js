// build-scene.js — genera desktop/disenos/aikon-sport-50x62-qr.json: la escena Polotno del
// diseño "QR del ART" (Canva, 50x62 mm vertical: logo apilado, modelo y color centrados,
// QR abajo a la izquierda y TALLE en negrita a la derecha) reconstruida a partir de las
// medidas del PDF original (en pt). Uso: node build-scene.js [salida.json]
const path = require('path');
const { arimo, elementos, escena, escribir } = require('../comun-src/escena.js');
const { texto, imagen, qr } = elementos(__dirname);

const W = 141.75; // ancho de página (pt)
const scene = escena({
  pageId: 'aikon-50x62-qr', anchoPt: W, altoPt: 175.5, fonts: [arimo({ bold: true })],
  children: [
    imagen('logo', 'logo.svg', 24.72, 9.72, 92.04, 29.88),
    imagen('asterisco', 'asterisco.svg', 57.48, 49.32, 26.52, 14.16),
    texto('modelo', '{{modelo}}', { x: 4, capTop: 73.44, width: W - 8, fontPt: 12.6, align: 'center' }),
    texto('color', '{{color}}', { x: 4, capTop: 89.04, width: W - 8, fontPt: 12.63, align: 'center' }),
    qr(11.28, 110.28, 60.24),
    // columna derecha (del QR al borde): TALLE en negrita con el asterisco chico debajo
    texto('talle', 'TALLE {{talle}}', { x: 73, capTop: 141.48, width: W - 73 - 2, fontPt: 12.63, align: 'center', bold: true }),
    imagen('asterisco2', 'asterisco-chico.svg', 94.72, 157.64, 21.36, 11.4),
  ],
});
escribir(scene, process.argv[2] || path.join(__dirname, '..', 'aikon-sport-50x62-qr.json'));
