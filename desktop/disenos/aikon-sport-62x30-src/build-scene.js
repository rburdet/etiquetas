// build-scene.js — genera desktop/disenos/aikon-sport-62x30.json: la escena Polotno del
// diseño "Etiquetas prendas aikon sport" (Canva, 62x30 mm, sin QR) reconstruida a partir
// de las medidas exactas del PDF original (en pt). Uso: node build-scene.js [salida.json]
const fs = require('fs');
const path = require('path');
const S = __dirname;
const K = 4; // px por pt (página 702x339 px = 175.5x84.75 pt = 62x30 mm)
const TOP_K = 0.245; // (capTop - boxTop)/fontSize medido en el render de Konva
const CAP_HELV = 0.718, CAP_ARIMO = 0.688; // altura de mayúsculas
const svgUri = (f) => 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(S, f)).toString('base64');
const fontUri = 'data:font/ttf;base64,' + fs.readFileSync(path.join(S, 'arimo-regular.ttf')).toString('base64');
const px = (v) => Math.round(v * K * 100) / 100;
let n = 0;
const id = (p) => p + '-' + (++n);
// texto: capTop = borde superior de las mayúsculas medido en el PDF; fontPt = tamaño Helvetica LT Pro original
function texto(name, t, { x, capTop, width, fontPt, align }) {
  const F = fontPt * CAP_HELV / CAP_ARIMO; // mismo alto de mayúsculas con Arimo
  return {
    id: id('txt'), type: 'text', name, x: px(x), y: px(capTop - TOP_K * F), width: px(width), height: px(F * 1.2),
    text: t, fontSize: px(F), fontFamily: 'Arimo', fontWeight: 'normal', fontStyle: 'normal',
    align, fill: 'black', lineHeight: 1.2, letterSpacing: 0, verticalAlign: 'top',
  };
}
function imagen(name, f, x, y, w, h) {
  return { id: id('img'), type: 'image', name, x: px(x), y: px(y), width: px(w), height: px(h), src: svgUri(f), keepRatio: true };
}
const W = px(175.5), H = px(84.75);
const scene = {
  width: W, height: H, fonts: [{ fontFamily: 'Arimo', url: fontUri }], unit: 'mm', dpi: 72 * K,
  pages: [{
    id: 'aikon-62x30', width: W, height: H, background: 'white', bleed: 0,
    children: [
      imagen('logo', 'logo.svg', 8.16, 15.0, 167.04 - 8.16, 24.48 - 15.0),
      imagen('asterisco', 'asterisco.svg', 6.96, 50.88, 16.68 - 6.96, 57.84 - 50.88),
      texto('modelo', '{{modelo}}', { x: 6, capTop: 36.36, width: 175.5 - 12, fontPt: 11.36, align: 'center' }),
      texto('talle', 'TALLE {{talle}}', { x: 6.9, capTop: 57.96, width: 110, fontPt: 10.93, align: 'left' }),
      texto('color', '{{color}}', { x: 6.9, capTop: 69.0, width: 110, fontPt: 10.93, align: 'left' }),
      texto('web', 'WWW.AIKONXMAYOR.COM', { x: 95, capTop: 79.08, width: 173.5 - 95, fontPt: 3.72, align: 'right' }),
    ],
  }],
};
const salida = process.argv[2] || path.join(S, '..', 'aikon-sport-62x30.json');
fs.writeFileSync(salida, JSON.stringify(scene));
console.log('escena', salida, (fs.statSync(salida).size / 1024).toFixed(0) + ' KB', 'TOP_K', TOP_K);
