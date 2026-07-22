// labels.js — generación de etiquetas + QR + armado del documento de impresión.
// Usa la librería global `qrcode` (qrcode-generator, cargada en panel.html).
//
// Layout (portrait, como sale en el rollo de 62mm rotando la tarjeta):
//   ┌─────────────┐
//   │    [ QR ]    │   QR arriba, centrado
//   │  BUZO LULU   │   modelo (bold)
//   │   ART 105    │   nº de artículo (opcional, si hay SKU)
//   │  TALLE "S"   │   talle
//   │    BORDO     │   color
//   └─────────────┘
//
// El contador de "generadas / fallaron" se lleva acá: cada etiqueta se arma
// dentro de un try/catch, así una falla puntual no rompe el lote.

// Genera el SVG del QR para una URL. Devuelve un nodo <svg> escalable.
function buildQrSvg(texto) {
  if (typeof qrcode !== 'function') throw new Error('librería QR no cargada');
  const qr = qrcode(0, 'M'); // 0 = auto, corrección media (buena para impresión)
  qr.addData(texto);
  qr.make();
  const svgString = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  const tmp = document.createElement('div');
  tmp.innerHTML = svgString.trim();
  const svg = tmp.firstElementChild;
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  svg.style.width = '100%';
  svg.style.height = '100%';
  return svg;
}

function lineaTexto(clase, texto) {
  const d = document.createElement('div');
  d.className = clase;
  d.textContent = texto;
  return d;
}

// Arma el nodo de una etiqueta individual para un producto + talle.
function buildLabelEl(producto, talle, settings) {
  const label = document.createElement('div');
  label.className = 'label';
  label.style.width = settings.anchoMm + 'mm';
  label.style.height = settings.altoMm + 'mm';

  const qrBox = document.createElement('div');
  qrBox.className = 'label-qr';
  qrBox.style.width = settings.qrMm + 'mm';
  qrBox.style.height = settings.qrMm + 'mm';
  qrBox.appendChild(buildQrSvg(producto.url)); // acá puede tirar error -> lo cuenta el caller

  const info = document.createElement('div');
  info.className = 'label-info';

  info.appendChild(lineaTexto('label-modelo', producto.modelo || producto.slug || ''));

  if (settings.mostrarArt && producto.sku) {
    info.appendChild(lineaTexto('label-art', 'ART ' + producto.sku));
  }
  if (talle) {
    info.appendChild(lineaTexto('label-talle', 'TALLE "' + talle + '"'));
  }
  info.appendChild(lineaTexto('label-color', producto.color || ''));

  if (settings.mostrarPrecio && producto.precio != null) {
    info.appendChild(lineaTexto('label-precio', '$' + producto.precio.toLocaleString('es-AR')));
  }
  if (settings.mostrarMarca && settings.marca) {
    info.appendChild(lineaTexto('label-marca', settings.marca));
  }

  label.appendChild(qrBox);
  label.appendChild(info);
  return label;
}

// Expande la selección en una lista plana de unidades a imprimir.
// seleccion: [{ producto, talle, cantidad }]
export function expandUnits(seleccion) {
  const units = [];
  for (const { producto, talle, cantidad } of seleccion) {
    for (let i = 0; i < cantidad; i++) units.push({ producto, talle });
  }
  return units;
}

// Renderiza todas las unidades dentro de `root`, contando ok/fail en vivo.
// onProgress({done,total,ok,fail}) se llama tras cada etiqueta.
export function renderBatch(root, units, settings, onProgress) {
  root.innerHTML = '';
  let ok = 0, fail = 0;
  const errores = [];
  units.forEach(({ producto, talle }, i) => {
    try {
      root.appendChild(buildLabelEl(producto, talle, settings));
      ok++;
    } catch (e) {
      fail++;
      errores.push({
        url: producto.url,
        modelo: producto.modelo,
        talle,
        error: String(e && e.message ? e.message : e),
      });
    }
    onProgress && onProgress({ done: i + 1, total: units.length, ok, fail });
  });
  return { ok, fail, errores };
}

// Dispara el diálogo de impresión del navegador (el usuario elige la QL-800).
export function printBatch() {
  window.print();
}
