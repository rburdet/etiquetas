// disenos.js — diseños de etiqueta incorporados en la app: escenas de Polotno
// con casilleros ({{modelo}}, {{talle}}, {{color}}…) que viajan dentro del
// paquete, así el usuario los elige del desplegable sin buscar archivos.
// Para agregar uno: generar el .json en disenos/ y sumarlo a INCORPORADOS.
const fs = require('fs');
const path = require('path');

const PREFIJO = 'bundled:'; // valor de settings.disenoEtiqueta = PREFIJO + id

const inc = (id, nombre) => ({ id, nombre, archivo: path.join(__dirname, 'disenos', id + '.json') });
const INCORPORADOS = [
  inc('aikon-sport-62x30', 'Aikon Sport 62×30 mm (sin QR)'),
  inc('aikon-sport-62x30-b', 'Aikon Sport 62×30 mm (sin QR, sin web)'),
  inc('aikon-sport-30x62-qr', 'Aikon Sport 30×62 mm vertical (QR abajo)'),
  inc('aikon-sport-50x62-qr', 'Aikon Sport 50×62 mm vertical (QR + talle)'),
];

// Lista para el desplegable del renderer.
function listar() {
  return INCORPORADOS.map(({ id, nombre }) => ({ id, nombre, valor: PREFIJO + id }));
}

// Ruta de la escena Polotno activa según settings: un diseño incorporado o el
// .json propio del usuario ('polotno'). null si el diseño no es una escena.
function rutaEscena(settings) {
  const d = String((settings && settings.disenoEtiqueta) || '');
  if (d.startsWith(PREFIJO)) {
    const inc = INCORPORADOS.find((x) => x.id === d.slice(PREFIJO.length));
    return inc ? inc.archivo : null;
  }
  if (d === 'polotno' && settings.polotnoScenePath) return settings.polotnoScenePath;
  return null;
}

// Escena parseada (o null). El caller decide qué hacer si no hay escena.
function cargarEscena(settings) {
  const ruta = rutaEscena(settings);
  return ruta ? JSON.parse(fs.readFileSync(ruta, 'utf8')) : null;
}

module.exports = { listar, rutaEscena, cargarEscena, PREFIJO };
