// lbx-gen.js — genera archivos .lbx (plantilla de Brother P-touch/b-PAC) de
// forma programática, sin P-touch Editor. JS puro (solo zlib nativo).
//
// Un .lbx es un ZIP con: label.xml (layout) + Object0.bmp (imagen) + prop.xml
// (metadata). Acá generamos una etiqueta que es UNA imagen que cubre el papel:
// la app renderiza la etiqueta (textos + QR) a bitmap y este módulo la envuelve
// en un .lbx que b-PAC puede abrir e imprimir.
//
// Estructura basada en: label de ejemplo de jdlien/lbx-utils (single_image) y
// el .lbx real del usuario (esqueleto de papel QL-800 / DK-22205 62mm).

const zlib = require('zlib');

// --- unidades: P-touch usa puntos (1 mm = 72/25.4 pt) ---------------------
const mmToPt = (mm) => Math.round((mm * 72 / 25.4) * 10) / 10;

// --- CRC32 (tabla estándar, para el ZIP) -----------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// --- writer ZIP mínimo (entradas deflate, como escribe P-touch) ------------
function buildZip(entries /* [{name, data:Buffer}] */) {
  const parts = [];
  const central = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const deflated = zlib.deflateRawSync(data, { level: 9 });

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);  // firma local
    local.writeUInt16LE(20, 4);           // versión necesaria
    local.writeUInt16LE(0, 6);            // flags
    local.writeUInt16LE(8, 8);            // método: deflate
    local.writeUInt16LE(0, 10);           // hora
    local.writeUInt16LE(0x21, 12);        // fecha (dummy válida)
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);           // extra len

    parts.push(local, nameBuf, deflated);

    const cent = Buffer.alloc(46);
    cent.writeUInt32LE(0x02014b50, 0);
    cent.writeUInt16LE(20, 4);            // versión creadora
    cent.writeUInt16LE(20, 6);            // versión necesaria
    cent.writeUInt16LE(0, 8);
    cent.writeUInt16LE(8, 10);
    cent.writeUInt16LE(0, 12);
    cent.writeUInt16LE(0x21, 14);
    cent.writeUInt32LE(crc, 16);
    cent.writeUInt32LE(deflated.length, 20);
    cent.writeUInt32LE(data.length, 24);
    cent.writeUInt16LE(nameBuf.length, 28);
    // extra/comment/disk/attrs = 0
    cent.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([cent, nameBuf]));

    offset += local.length + nameBuf.length + deflated.length;
  }

  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...parts, centralBuf, eocd]);
}

// --- encoder BMP 24bpp desde BGRA (mismo formato que escribe P-touch) ------
// BMP guarda las filas de abajo hacia arriba y con padding a 4 bytes.
function bgraToBmp(bgra, width, height) {
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const dataSize = rowSize * height;
  const header = Buffer.alloc(54);
  header.write('BM', 0, 'ascii');
  header.writeUInt32LE(54 + dataSize, 2);
  header.writeUInt32LE(54, 10);          // offset de datos
  header.writeUInt32LE(40, 14);          // BITMAPINFOHEADER
  header.writeInt32LE(width, 18);
  header.writeInt32LE(height, 22);
  header.writeUInt16LE(1, 26);           // planes
  header.writeUInt16LE(24, 28);          // bpp (como los .lbx reales)
  header.writeUInt32LE(0, 30);           // sin compresión
  header.writeUInt32LE(dataSize, 34);
  header.writeInt32LE(2835, 38);         // ~72dpi ppm (no crítico)
  header.writeInt32LE(2835, 42);

  const pixels = Buffer.alloc(dataSize);
  for (let y = 0; y < height; y++) {
    const dstRow = (height - 1 - y) * rowSize;
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      const d = dstRow + x * 3;
      pixels[d] = bgra[s];         // B
      pixels[d + 1] = bgra[s + 1]; // G
      pixels[d + 2] = bgra[s + 2]; // R
    }
  }
  return Buffer.concat([header, pixels]);
}

// --- rotación 90° horaria (portrait -> landscape del rollo) ----------------
// El .lbx de la QL-800 es landscape: x corre a lo largo del rollo, y a lo
// ancho (62mm). Nuestro render es portrait, así que se rota antes de embeber.
function rotateBgra90(bgra, width, height) {
  const out = Buffer.alloc(bgra.length);
  const W = height, H = width; // dimensiones rotadas
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      // 90° horario: (x,y) -> (W-1-y, x)
      const d = (x * W + (W - 1 - y)) * 4;
      bgra.copy(out, d, s, s + 4);
    }
  }
  return { bgra: out, width: W, height: H };
}

// --- bloque de papel --------------------------------------------------------
// Valores EXACTOS tomados del .lbx real del usuario (QL-800 + DK-22205 62mm,
// creado en P-touch Editor 5.4.017): landscape, autoLength, formato 259.
// En landscape: x corre a lo largo del rollo, y a lo ancho (62mm = 175.7pt).
const PAPER_QL800_62 = {
  media: '0',
  paperWidthPt: 175.7,   // 62mm (ancho del rollo)
  paperHeightPt: 2834.6, // largo máximo (autoLength=true)
  format: '259',
  printerID: '14388',
  printerName: 'Brother QL-800',
  marginLeftPt: 4.3,   // a lo ancho del rollo
  marginTopPt: 8.4,    // a lo largo (inicio de etiqueta)
  marginRightPt: 4.4,
  marginBottomPt: 8.4,
};

// permite reemplazar el bloque de papel si cambia el rollo/impresora
let paperOverride = null;
function setPaperConfig(cfg) { paperOverride = { ...PAPER_QL800_62, ...cfg }; }

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// --- label.xml con un único objeto imagen (esqueleto = .lbx real) -----------
// La imagen ocupa el ancho imprimible completo (167pt) y el largo se calcula
// preservando la relación de aspecto del render (anchoMm x altoMm).
function buildLabelXml({ anchoMm, altoMm }) {
  const P = paperOverride || PAPER_QL800_62;
  const imgX = P.marginTopPt;   // inicio a lo largo del rollo
  const imgY = P.marginLeftPt;  // inicio a lo ancho
  const imgH = Math.round((P.paperWidthPt - P.marginLeftPt - P.marginRightPt) * 10) / 10; // 167pt
  // largo proporcional al diseño (evita deformar el QR)
  const imgW = Math.round((imgH * (altoMm / anchoMm)) * 10) / 10;

  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<pt:document xmlns:pt="http://schemas.brother.info/ptouch/2007/lbx/main" ' +
    'xmlns:style="http://schemas.brother.info/ptouch/2007/lbx/style" ' +
    'xmlns:text="http://schemas.brother.info/ptouch/2007/lbx/text" ' +
    'xmlns:draw="http://schemas.brother.info/ptouch/2007/lbx/draw" ' +
    'xmlns:image="http://schemas.brother.info/ptouch/2007/lbx/image" ' +
    'xmlns:barcode="http://schemas.brother.info/ptouch/2007/lbx/barcode" ' +
    'xmlns:database="http://schemas.brother.info/ptouch/2007/lbx/database" ' +
    'xmlns:table="http://schemas.brother.info/ptouch/2007/lbx/table" ' +
    'xmlns:cable="http://schemas.brother.info/ptouch/2007/lbx/cable" ' +
    'version="1.7" generator="P-touch Editor 5.4.017 Windows">' +
    '<pt:body currentSheet="Sheet 1" direction="LTR">' +
    '<style:sheet name="Sheet 1">' +
    `<style:paper media="${esc(P.media)}" width="${P.paperWidthPt}pt" height="${P.paperHeightPt}pt" ` +
    `marginLeft="${P.marginLeftPt}pt" marginTop="${P.marginTopPt}pt" ` +
    `marginRight="${P.marginRightPt}pt" marginBottom="${P.marginBottomPt}pt" ` +
    `orientation="landscape" autoLength="true" monochromeDisplay="true" ` +
    `printColorDisplay="false" printColorsID="0" paperColor="#FFFFFF" paperInk="#000000" ` +
    `split="1" format="${esc(P.format)}" backgroundTheme="0" ` +
    `printerID="${esc(P.printerID)}" printerName="${esc(P.printerName)}"/>` +
    `<style:backGround x="${imgX}pt" y="${imgY}pt" width="${imgW}pt" height="${imgH}pt" ` +
    'brushStyle="NULL" brushId="0" userPattern="NONE" userPatternId="0" color="#000000" ' +
    'printColorNumber="1" backColor="#FFFFFF" backPrintColorNumber="0"/>' +
    '<pt:objects>' +
    '<image:image>' +
    `<pt:objectStyle x="${imgX}pt" y="${imgY}pt" width="${imgW}pt" height="${imgH}pt" ` +
    'backColor="#FFFFFF" backPrintColorNumber="0" ropMode="COPYPEN" angle="0" anchor="TOPLEFT" flip="NONE">' +
    '<pt:pen style="NULL" widthX="0.5pt" widthY="0.5pt" color="#000000" printColorNumber="1"/>' +
    '<pt:brush style="NULL" color="#000000" printColorNumber="1" id="0"/>' +
    '<pt:expanded objectName="Imagen1" ID="0" lock="2" templateMergeTarget="LABELLIST" ' +
    'templateMergeType="NONE" templateMergeID="0" linkStatus="NONE" linkID="0"/>' +
    '</pt:objectStyle>' +
    '<image:imageStyle originalName="etiqueta.png" alignInText="LEFT" firstMerge="true" fileName="Object0.bmp">' +
    '<image:transparent flag="false" color="#FFFFFF"/>' +
    '<image:trimming flag="false" shape="RECTANGLE" trimOrgX="0pt" trimOrgY="0pt" trimOrgWidth="0pt" trimOrgHeight="0pt"/>' +
    `<image:orgPos x="${imgX}pt" y="${imgY}pt" width="${imgW}pt" height="${imgH}pt"/>` +
    '<image:effect effect="NONE" brightness="50" contrast="50" photoIndex="4"/>' +
    '<image:mono operationKind="BINARY" reverse="0" ditherKind="MESH" threshold="128" gamma="100" ditherEdge="0" ' +
    'rgbconvProportionRed="30" rgbconvProportionGreen="59" rgbconvProportionBlue="11" rgbconvProportionReversed="0"/>' +
    '</image:imageStyle>' +
    '</image:image>' +
    '</pt:objects>' +
    '</style:sheet>' +
    '</pt:body>' +
    '</pt:document>';
}

function buildPropXml() {
  const t = '2026-01-01T00:00:00Z'; // metadata; el valor no afecta la impresión
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<meta:properties xmlns:meta="http://schemas.brother.info/ptouch/2007/lbx/meta" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/">' +
    '<meta:appName>P-touch Editor</meta:appName>' +
    '<dc:title></dc:title><dc:subject></dc:subject><dc:creator></dc:creator>' +
    '<meta:keyword></meta:keyword><dc:description></dc:description><meta:template></meta:template>' +
    `<dcterms:created>${t}</dcterms:created><dcterms:modified>${t}</dcterms:modified>` +
    '<meta:lastPrinted></meta:lastPrinted><meta:modifiedBy></meta:modifiedBy>' +
    '<meta:revision>1</meta:revision><meta:editTime>0</meta:editTime><meta:numPages>1</meta:numPages>' +
    '<meta:numWords>0</meta:numWords><meta:numChars>0</meta:numChars><meta:security>0</meta:security>' +
    '<meta:transferScript></meta:transferScript></meta:properties>';
}

// --- API principal ----------------------------------------------------------
// bgra: Buffer BGRA portrait (nativeImage.toBitmap()), widthPx/heightPx: sus
// dimensiones. settings: { anchoMm, altoMm } del diseño. La rotación al
// landscape del rollo se hace acá.
function buildImageLbx(bgra, widthPx, heightPx, settings) {
  const rot = rotateBgra90(bgra, widthPx, heightPx);
  const bmp = bgraToBmp(rot.bgra, rot.width, rot.height);
  const labelXml = Buffer.from(buildLabelXml(settings), 'utf8');
  const propXml = Buffer.from(buildPropXml(), 'utf8');
  return buildZip([
    { name: 'label.xml', data: labelXml },
    { name: 'Object0.bmp', data: bmp },
    { name: 'prop.xml', data: propXml },
  ]);
}

module.exports = { buildImageLbx, setPaperConfig, bgraToBmp, rotateBgra90, buildZip, mmToPt, crc32 };
