// escena.js — helper común de los build-scene.js de disenos/*-src: arma escenas
// Polotno a partir de medidas en pt del PDF original (Canva) y embebe la fuente
// Arimo (OFL, métricamente compatible con Helvetica) como data URI para que el
// render sea igual en Windows y Mac sin internet. Las fuentes viven acá al lado.
const fs = require('fs');
const path = require('path');
const qrcode = require('../../qrcode.js');

const K = 4; // px por pt (dpi 288): 62 mm = 175.5 pt = 702 px
const TOP_K = 0.245; // (capTop - boxTop)/fontSize medido en el render de Konva
const CAP_HELV = 0.718, CAP_ARIMO = 0.688; // altura de mayúsculas (regular y bold miden igual)
const px = (v) => Math.round(v * K * 100) / 100;
const dataUri = (mime, archivo) => `data:${mime};base64,` + fs.readFileSync(archivo).toString('base64');
const fuente = (archivo) => dataUri('font/ttf', path.join(__dirname, archivo));

// Declaración de Arimo para scene.fonts: sólo regular (url) o regular + bold (styles).
function arimo({ bold = false } = {}) {
  if (!bold) return { fontFamily: 'Arimo', url: fuente('arimo-regular.ttf') };
  return {
    fontFamily: 'Arimo',
    styles: [
      { src: `url("${fuente('arimo-regular.ttf')}")`, fontStyle: 'normal', fontWeight: 'normal' },
      { src: `url("${fuente('arimo-bold.ttf')}")`, fontStyle: 'normal', fontWeight: 'bold' },
    ],
  };
}

// QR de muestra para que el .json se vea bien en studio.polotno.com; al imprimir,
// fillScene lo reemplaza por el QR de cada producto (elemento llamado "qr").
const QR_MUESTRA = 'https://www.aikonxmayor.com/';

// Fábrica de elementos de una escena (ids secuenciales: img-1, txt-2…).
// dir: carpeta con los .svg del diseño.
function elementos(dir) {
  let n = 0;
  const id = (p) => p + '-' + (++n);
  const svgUri = (f) => dataUri('image/svg+xml', path.join(dir, f));
  return {
    // texto: capTop = borde superior de las mayúsculas medido en el PDF; fontPt = tamaño Helvetica LT Pro original
    texto(name, t, { x, capTop, width, fontPt, align, bold = false }) {
      const F = fontPt * CAP_HELV / CAP_ARIMO; // mismo alto de mayúsculas con Arimo
      return {
        id: id('txt'), type: 'text', name, x: px(x), y: px(capTop - TOP_K * F), width: px(width), height: px(F * 1.2),
        text: t, fontSize: px(F), fontFamily: 'Arimo', fontWeight: bold ? 'bold' : 'normal', fontStyle: 'normal',
        align, fill: 'black', lineHeight: 1.2, letterSpacing: 0, verticalAlign: 'top',
      };
    },
    // imagen vectorial (svg de la carpeta del diseño) en x, y con w × h pt
    imagen(name, f, x, y, w, h) {
      return { id: id('img'), type: 'image', name, x: px(x), y: px(y), width: px(w), height: px(h), src: svgUri(f), keepRatio: true };
    },
    // casillero del QR: cuadrado de `lado` pt con la esquina superior izquierda en x, y
    qr(x, y, lado) {
      const q = qrcode(0, 'M');
      q.addData(QR_MUESTRA);
      q.make();
      return { id: id('img'), type: 'image', name: 'qr', x: px(x), y: px(y), width: px(lado), height: px(lado), src: q.createDataURL(8, 0), keepRatio: true };
    },
  };
}

// Escena de una página de anchoPt × altoPt (pt del PDF) con esos elementos.
function escena({ pageId, anchoPt, altoPt, fonts, children }) {
  const W = px(anchoPt), H = px(altoPt);
  return {
    width: W, height: H, fonts, unit: 'mm', dpi: 72 * K,
    pages: [{ id: pageId, width: W, height: H, background: 'white', bleed: 0, children }],
  };
}

function escribir(scene, salida) {
  fs.writeFileSync(salida, JSON.stringify(scene));
  console.log('escena', salida, (fs.statSync(salida).size / 1024).toFixed(0) + ' KB');
}

module.exports = { K, TOP_K, px, arimo, elementos, escena, escribir };
