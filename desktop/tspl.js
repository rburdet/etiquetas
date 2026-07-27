// tspl.js — genera trabajos de impresión en lenguaje TSPL (XPrinter, TSC y
// térmicas genéricas). El render de etiqueta existente (BGRA) se convierte a
// bitmap 1-bit y se envuelve en comandos TSPL. Un trabajo por etiqueta.
//
// Referencia TSPL: SIZE/GAP definen el papel; BITMAP manda la imagen
// (bit 0 = punto impreso/negro, bit 1 = blanco); PRINT imprime y avanza.

// BGRA -> bits 1-bit por umbral (negro si luminancia < 128 y alpha > 128)
function bgraTo1Bit(bgra, width, height) {
  const bytesPorFila = Math.ceil(width / 8);
  const out = Buffer.alloc(bytesPorFila * height, 0xff); // todo blanco (bits en 1)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const lum = 0.299 * bgra[o + 2] + 0.587 * bgra[o + 1] + 0.114 * bgra[o];
      const negro = bgra[o + 3] > 128 && lum < 128;
      if (negro) {
        const idx = y * bytesPorFila + (x >> 3);
        out[idx] &= ~(0x80 >> (x & 7)); // bit a 0 = imprime
      }
    }
  }
  return { data: out, bytesPorFila };
}

// Arma el trabajo TSPL completo para UNA etiqueta.
// opts: { anchoMm, altoMm, gapMm, copies }
function buildTsplJob(bgra, width, height, opts) {
  const { data, bytesPorFila } = bgraTo1Bit(bgra, width, height);
  const gap = opts.gapMm != null ? opts.gapMm : 3;
  const copies = opts.copies || 1;
  const header =
    `SIZE ${opts.anchoMm} mm,${opts.altoMm} mm\r\n` +
    `GAP ${gap} mm,0 mm\r\n` +
    'DIRECTION 1\r\n' +
    'DENSITY 8\r\n' +
    'CLS\r\n' +
    // BITMAP x,y,anchoEnBytes,alto,modo(0=overwrite),datos
    `BITMAP ${opts.xDots || 0},${opts.yDots || 0},${bytesPorFila},${height},0,`;
  const footer = `\r\nPRINT ${copies},1\r\n`;
  return Buffer.concat([Buffer.from(header, 'ascii'), data, Buffer.from(footer, 'ascii')]);
}

module.exports = { buildTsplJob, bgraTo1Bit };
