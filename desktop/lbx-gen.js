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

// --- encoder BMP 32bpp desde BGRA (formato de nativeImage.toBitmap()) ------
// BMP guarda las filas de abajo hacia arriba; el BGRA de Electron viene de
// arriba hacia abajo, así que se invierten.
function bgraToBmp(bgra, width, height) {
  const rowSize = width * 4;
  const dataSize = rowSize * height;
  const header = Buffer.alloc(54);
  header.write('BM', 0, 'ascii');
  header.writeUInt32LE(54 + dataSize, 2);
  header.writeUInt32LE(54, 10);          // offset de datos
  header.writeUInt32LE(40, 14);          // BITMAPINFOHEADER
  header.writeInt32LE(width, 18);
  header.writeInt32LE(height, 22);
  header.writeUInt16LE(1, 26);           // planes
  header.writeUInt16LE(32, 28);          // bpp
  header.writeUInt32LE(0, 30);           // sin compresión
  header.writeUInt32LE(dataSize, 34);
  header.writeInt32LE(2835, 38);         // ~72dpi ppm (no crítico)
  header.writeInt32LE(2835, 42);

  const pixels = Buffer.alloc(dataSize);
  for (let y = 0; y < height; y++) {
    const src = y * rowSize;
    const dst = (height - 1 - y) * rowSize;
    bgra.copy(pixels, dst, src, src + rowSize);
  }
  return Buffer.concat([header, pixels]);
}

// --- bloque de papel --------------------------------------------------------
// Valores por defecto para QL-800 + DK-22205 (62mm continuo). Los campos
// exactos (media/format/printerID) se calibran con el .lbx real del usuario;
// hasta entonces, estos son los valores documentados para rollo continuo 62mm.
const PAPER_QL800_62 = {
  media: '0',
  format: '259',        // se ajusta con el esqueleto real
  printerID: '14086',
  printerName: 'Brother QL-800',
  marginLeftPt: 4.3,
  marginTopPt: 8.4,
  marginRightPt: 4.3,
  marginBottomPt: 8.4,
};

// permite reemplazar el bloque de papel con los valores del .lbx del usuario
let paperOverride = null;
function setPaperConfig(cfg) { paperOverride = { ...PAPER_QL800_62, ...cfg }; }

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// --- label.xml con un único objeto imagen que cubre la etiqueta -------------
function buildLabelXml({ anchoMm, altoMm }) {
  const P = paperOverride || PAPER_QL800_62;
  // ancho del papel = ancho del rollo; largo = alto de la etiqueta
  const paperW = mmToPt(anchoMm);
  const paperH = mmToPt(altoMm);
  // la imagen cubre el área imprimible (papel menos márgenes)
  const imgX = P.marginLeftPt;
  const imgY = P.marginTopPt;
  const imgW = Math.round((paperW - P.marginLeftPt - P.marginRightPt) * 10) / 10;
  const imgH = Math.round((paperH - P.marginTopPt - P.marginBottomPt) * 10) / 10;

  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<pt:document xmlns:pt="http://schemas.brother.info/ptouch/2007/lbx/main" ' +
    'xmlns:style="http://schemas.brother.info/ptouch/2007/lbx/style" ' +
    'xmlns:text="http://schemas.brother.info/ptouch/2007/lbx/text" ' +
    'xmlns:draw="http://schemas.brother.info/ptouch/2007/lbx/draw" ' +
    'xmlns:image="http://schemas.brother.info/ptouch/2007/lbx/image" ' +
    'xmlns:barcode="http://schemas.brother.info/ptouch/2007/lbx/barcode" ' +
    'xmlns:database="http://schemas.brother.info/ptouch/2007/lbx/database" ' +
    'xmlns:table="http://schemas.brother.info/ptouch/2007/lbx/table" ' +
    'xmlns:cable="http://schemas.brother.info/ptouch/2007/lbx/cable" ' +
    'version="1.9" generator="com.brother.PtouchEditor">' +
    '<pt:body currentSheet="Sheet 1" direction="LTR">' +
    `<style:sheet name="Sheet 1">` +
    `<style:paper media="${esc(P.media)}" width="${paperW}pt" height="${paperH}pt" ` +
    `marginLeft="${P.marginLeftPt}pt" marginTop="${P.marginTopPt}pt" ` +
    `marginRight="${P.marginRightPt}pt" marginBottom="${P.marginBottomPt}pt" ` +
    `orientation="portrait" autoLength="false" monochromeDisplay="true" ` +
    `printColorDisplay="false" printColorsID="0" paperColor="#FFFFFF" paperInk="#000000" ` +
    `split="1" format="${esc(P.format)}" backgroundTheme="0" ` +
    `printerID="${esc(P.printerID)}" printerName="${esc(P.printerName)}"></style:paper>` +
    '<style:cutLine regularCut="0pt" freeCut=""></style:cutLine>' +
    `<style:backGround x="${imgX}pt" y="${imgY}pt" width="${imgW}pt" height="${imgH}pt" ` +
    'brushStyle="NULL" brushId="0" userPattern="NONE" userPatternId="0" color="#000000" ' +
    'printColorNumber="1" backColor="#FFFFFF" backPrintColorNumber="0"></style:backGround>' +
    '<pt:objects>' +
    '<image:image>' +
    `<pt:objectStyle x="${imgX}pt" y="${imgY}pt" width="${imgW}pt" height="${imgH}pt" ` +
    'backColor="#FFFFFF" backPrintColorNumber="0" ropMode="COPYPEN" angle="0" anchor="TOPLEFT" flip="NONE">' +
    '<pt:pen style="NULL" widthX="0.5pt" widthY="0.5pt" color="#000000" printColorNumber="1"></pt:pen>' +
    '<pt:brush style="NULL" color="#000000" printColorNumber="1" id="0"></pt:brush>' +
    '<pt:expanded objectName="Bitmap1" ID="0" lock="2" templateMergeTarget="LABELLIST" ' +
    'templateMergeType="NONE" templateMergeID="0" linkStatus="NONE" linkID="0"></pt:expanded>' +
    '</pt:objectStyle>' +
    '<image:imageStyle originalName="etiqueta.bmp" alignInText="NONE" firstMerge="true" IpName="" fileName="Object0.bmp">' +
    '<image:transparent flag="false" color="#FFFFFF"></image:transparent>' +
    '<image:trimming flag="false" shape="RECTANGLE" trimOrgX="0pt" trimOrgY="0pt" trimOrgWidth="0pt" trimOrgHeight="0pt"></image:trimming>' +
    `<image:orgPos x="${imgX}pt" y="${imgY}pt" width="${imgW}pt" height="${imgH}pt"></image:orgPos>` +
    '<image:effect effect="MONO" brightness="50" contrast="50" photoIndex="4"></image:effect>' +
    '<image:mono operationKind="ERRORDIFFUSION" reverse="0" ditherKind="MESH" threshold="128" gamma="100" ditherEdge="0" ' +
    'rgbconvProportionRed="30" rgbconvProportionGreen="59" rgbconvProportionBlue="11" rgbconvProportionReversed="0"></image:mono>' +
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
    '<meta:appName>com.brother.PtouchEditor</meta:appName>' +
    '<dc:title></dc:title><dc:subject></dc:subject><dc:creator></dc:creator>' +
    '<meta:keyword></meta:keyword><dc:description></dc:description><meta:template></meta:template>' +
    `<dcterms:created>${t}</dcterms:created><dcterms:modified>${t}</dcterms:modified>` +
    '<meta:lastPrinted></meta:lastPrinted><meta:modifiedBy></meta:modifiedBy>' +
    '<meta:revision>1</meta:revision><meta:editTime>0</meta:editTime><meta:numPages>1</meta:numPages>' +
    '<meta:numWords>0</meta:numWords><meta:numChars>0</meta:numChars><meta:security>0</meta:security>' +
    '<meta:transferScript></meta:transferScript></meta:properties>';
}

// --- API principal ----------------------------------------------------------
// bgra: Buffer BGRA (nativeImage.toBitmap()), widthPx/heightPx: dimensiones.
// settings: { anchoMm, altoMm } del papel.
function buildImageLbx(bgra, widthPx, heightPx, settings) {
  const bmp = bgraToBmp(bgra, widthPx, heightPx);
  const labelXml = Buffer.from(buildLabelXml(settings), 'utf8');
  const propXml = Buffer.from(buildPropXml(), 'utf8');
  return buildZip([
    { name: 'label.xml', data: labelXml },
    { name: 'Object0.bmp', data: bmp },
    { name: 'prop.xml', data: propXml },
  ]);
}

module.exports = { buildImageLbx, setPaperConfig, bgraToBmp, buildZip, mmToPt, crc32 };
