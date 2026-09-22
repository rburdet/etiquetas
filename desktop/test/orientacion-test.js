// orientacion-test.js — la app elige sola la orientación de los diseños de Polotno:
// en rollo continuo (QL-800) gira 90° los verticales cuyo alto mide como el rollo;
// en etiqueta troquelada (TSPL) gira si así el diseño entra más grande.
// Uso: node test/orientacion-test.js   (sin Electron: sólo las funciones puras)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { sceneMm, girarParaRollo, encajeEnEtiqueta, mmToPx } = require('../label-render.js');

const esc = (w, h, unit = 'mm', dpi = 288) => ({ unit, dpi, pages: [{ width: w, height: h }] });
const V = esc(339, 702); // 30×62 mm vertical
const H = esc(702, 339); // 62×30 mm apaisado
const A = esc(567, 702); // 50×62 mm vertical
const PX = esc(339, 702, 'px', 72); // diseño del Studio sin tamaño físico

// tamaño físico
const mm = sceneMm(V);
assert.ok(Math.abs(mm.width - 29.9) < 0.1 && Math.abs(mm.height - 61.9) < 0.1, 'sceneMm 30×62');
assert.strictEqual(sceneMm(PX), null, 'sin unidad física → null');

// rollo continuo de 62 mm
assert.strictEqual(girarParaRollo(V, 62), true, '30×62 vertical en rollo de 62 → girar');
assert.strictEqual(girarParaRollo(A, 62), true, '50×62 vertical en rollo de 62 → girar');
assert.strictEqual(girarParaRollo(H, 62), false, '62×30 apaisado en rollo de 62 → no girar');
assert.strictEqual(girarParaRollo(V, 29), false, '30×62 en rollo de 29 → no girar (el ancho ya coincide)');
assert.strictEqual(girarParaRollo(PX, 62), false, 'diseño en px → nunca se gira');

// etiqueta troquelada 62×30 mm a 203 dpi (TSPL)
const W62 = mmToPx(62, 203), H30 = mmToPx(30, 203);
let e = encajeEnEtiqueta(V, W62, H30);
assert.strictEqual(e.girar, true, '30×62 en troquelada 62×30 → girar');
assert.strictEqual(e.targetWidthPx, Math.floor(339 * Math.min(W62 / 702, H30 / 339)), 'ancho de render girado');
assert.ok(Math.round(702 * e.targetWidthPx / 339) <= W62, 'girado, el alto de la escena no pasa el ancho de la etiqueta');
e = encajeEnEtiqueta(H, W62, H30);
assert.strictEqual(e.girar, false, '62×30 en troquelada 62×30 → derecho');
assert.strictEqual(e.targetWidthPx, W62, 'derecho ocupa todo el ancho');
// troquelada vertical 30×62: el apaisado se gira
e = encajeEnEtiqueta(H, H30, W62);
assert.strictEqual(e.girar, true, '62×30 en troquelada 30×62 → girar');
// escena en px también se encaja (no depende del tamaño físico)
assert.strictEqual(encajeEnEtiqueta(PX, W62, H30).girar, true, 'px vertical en troquelada apaisada → girar');

// los diseños incorporados declaran su tamaño físico
for (const [id, w, h] of [['aikon-sport-62x30', 62, 30], ['aikon-sport-62x30-b', 62, 30], ['aikon-sport-30x62-qr', 30, 62], ['aikon-sport-50x62-qr', 50, 62]]) {
  const s = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'disenos', id + '.json'), 'utf8'));
  const m = sceneMm(s);
  assert.ok(Math.abs(m.width - w) < 0.2 && Math.abs(m.height - h) < 0.2, `${id} mide ${w}×${h} mm`);
  assert.strictEqual(girarParaRollo(s, 62), h === 62 && w !== 62, `${id} en rollo de 62`);
}
console.log('orientacion-test OK');
