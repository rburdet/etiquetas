// polotno-scene.js — casilleros variables sobre diseños de Polotno Studio.
// El usuario diseña la etiqueta en el Studio (web, gratis) con textos que
// contienen {{modelo}}, {{talle}}, {{color}}, {{art}} y una imagen/rectángulo
// llamado "qr" (o cuyo texto/src sea QR_PLACEHOLDER). Acá se clona el JSON y
// se sustituye todo con los datos de un producto.

const qrcode = require('./qrcode.js');

function qrDataUri(texto) {
  const qr = qrcode(0, 'M');
  qr.addData(String(texto || ''));
  qr.make();
  return qr.createDataURL(8, 0);
}

// ¿este elemento es el placeholder del QR?
function esQr(el) {
  const nombre = String(el.name || '').toLowerCase().trim();
  return nombre === 'qr' || nombre === '{{qr}}' || el.src === 'QR_PLACEHOLDER' ||
    (el.type === 'text' && String(el.text || '').trim() === '{{qr}}');
}

// Sustituye los casilleros de una escena por los datos de una unidad
// { url, modelo, sku, color, talle, precio }. Devuelve un clon.
function fillScene(scene, unit) {
  const clon = JSON.parse(JSON.stringify(scene));
  const campos = {
    modelo: unit.modelo || '',
    talle: unit.talle || '',
    color: unit.color || '',
    art: unit.sku || '',
    sku: unit.sku || '',
    precio: unit.precio != null ? '$' + Number(unit.precio).toLocaleString('es-AR') : '',
    url: unit.url || '',
  };
  const walk = (els) => {
    for (const el of els || []) {
      if (esQr(el)) {
        // el QR puede haberse diseñado como imagen o como caja de texto:
        // se convierte a imagen con el QR del producto
        el.type = 'image';
        el.src = qrDataUri(unit.url);
        delete el.text;
      } else if (el.type === 'text' && typeof el.text === 'string') {
        el.text = el.text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) =>
          campos[k.toLowerCase()] != null ? String(campos[k.toLowerCase()]) : m);
      }
      if (el.children) walk(el.children); // grupos
    }
  };
  for (const page of clon.pages || []) walk(page.children);
  return clon;
}

// Datos básicos de la escena para escalar el render al tamaño de la etiqueta.
function sceneInfo(scene) {
  const page = (scene.pages || [])[0] || {};
  const width = Number(page.width) || Number(scene.width) || 0;
  const height = Number(page.height) || Number(scene.height) || 0;
  return { pageId: page.id, width, height };
}

module.exports = { fillScene, sceneInfo, qrDataUri };
