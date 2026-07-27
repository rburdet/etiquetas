// print-file.js — imprime un archivo (PNG o PDF) como etiqueta en una térmica
// TSPL, sin Electron. Pensado para etiquetas de envío (Mercado Libre, correo).
//
// Uso (desde desktop/):
//   node test/print-file.js etiqueta_envio.pdf XP410B      # todas las páginas
//   node test/print-file.js etiqueta.png XP410B
//   node test/print-file.js diseño.png 192.168.1.50        # térmica de red
//   ANCHO=100 ALTO=150 GAP=3 COPIAS=2 node test/print-file.js x.pdf XP410B
//
// PDF: se rasteriza con la mejor herramienta disponible:
//   pdftoppm (brew install poppler) > gs (ghostscript) > sips (macOS, solo 1ª pág.)
// PNG: 8-bit RGB/RGBA/gris/paleta sin entrelazado (Canva/Figma/Polotno).

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { buildTsplJob } = require('../tspl.js');
const { sendRaw } = require('../print-raw.js');

// ---- decoder PNG mínimo (8-bit, sin entrelazado) ----
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('no es un PNG');
  let pos = 8, w, h, colorType, palette = null, trns = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.slice(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error('solo PNG de 8 bits (re-exportalo como PNG estándar)');
      if (data[12] !== 0) throw new Error('PNG entrelazado no soportado (re-exportalo sin interlace)');
      colorType = data[9];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  const stride = w * channels;
  const out = Buffer.alloc(w * h * 4, 255);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      if (filter === 1) line[i] = (line[i] + a) & 0xff;
      else if (filter === 2) line[i] = (line[i] + b) & 0xff;
      else if (filter === 3) line[i] = (line[i] + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        line[i] = (line[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4; // BGRA
      if (colorType === 6) { out[o] = line[x * 4 + 2]; out[o + 1] = line[x * 4 + 1]; out[o + 2] = line[x * 4]; out[o + 3] = line[x * 4 + 3]; }
      else if (colorType === 2) { out[o] = line[x * 3 + 2]; out[o + 1] = line[x * 3 + 1]; out[o + 2] = line[x * 3]; }
      else if (colorType === 0) { out[o] = out[o + 1] = out[o + 2] = line[x]; }
      else if (colorType === 3) {
        const p = line[x] * 3;
        out[o] = palette[p + 2]; out[o + 1] = palette[p + 1]; out[o + 2] = palette[p];
        if (trns && line[x] < trns.length) out[o + 3] = trns[line[x]];
      } else if (colorType === 4) { out[o] = out[o + 1] = out[o + 2] = line[x * 2]; out[o + 3] = line[x * 2 + 1]; }
    }
    prev = line;
  }
  return { width: w, height: h, bgra: out };
}

// ---- escalar (vecino más cercano) y encajar centrado en la etiqueta ----
function fitInto(img, targetW, targetH) {
  const scale = Math.min(targetW / img.width, targetH / img.height);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const out = Buffer.alloc(w * h * 4, 255);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.round(y / scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.round(x / scale));
      img.bgra.copy(out, (y * w + x) * 4, (sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4);
    }
  }
  return { width: w, height: h, bgra: out };
}

// ---- PDF -> PNGs (una por página) con la mejor herramienta disponible ----
function tiene(cmd) {
  try { execFileSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { stdio: 'pipe' }); return true; }
  catch (_) { return false; }
}

function rasterizarPdf(archivo, dpi, targetWpx) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'etq-pdf-'));
  const pre = path.join(dir, 'pag');
  if (tiene('pdftoppm')) {
    execFileSync('pdftoppm', ['-png', '-r', String(dpi), archivo, pre], { stdio: 'pipe' });
  } else if (tiene('gs')) {
    execFileSync('gs', ['-dBATCH', '-dNOPAUSE', '-sDEVICE=png16m', `-r${dpi}`, '-o', pre + '-%d.png', archivo], { stdio: 'pipe' });
  } else if (process.platform === 'darwin') {
    // sips viene con macOS pero solo rasteriza la PRIMERA página
    console.warn('⚠ usando sips (solo 1ª página, calidad media). Para todas las páginas y códigos nítidos: brew install poppler');
    execFileSync('sips', ['-s', 'format', 'png', '--resampleWidth', String(targetWpx), archivo, '--out', pre + '-1.png'], { stdio: 'pipe' });
  } else {
    throw new Error('para PDF instalá poppler (pdftoppm) o ghostscript');
  }
  const paginas = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort()
    .map((f) => path.join(dir, f));
  if (!paginas.length) throw new Error('el PDF no produjo páginas');
  return { paginas, cleanup: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} } };
}

// ---- main ----
const DPI = 203;
const mmToPx = (mm) => Math.round((mm / 25.4) * DPI);
const ANCHO = Number(process.env.ANCHO || 100);
const ALTO = Number(process.env.ALTO || 150);
const GAP = Number(process.env.GAP || 3);
const COPIAS = Number(process.env.COPIAS || 1);

const archivo = process.argv[2];
const destino = process.argv[3] || '';
if (!archivo) {
  console.log('Uso: node test/print-file.js <archivo.png|pdf> [impresora | IP]');
  process.exit(1);
}

async function main() {
  const labelW = mmToPx(ANCHO), labelH = mmToPx(ALTO);
  const esPdf = /\.pdf$/i.test(archivo);
  let fuentes = [archivo];
  let cleanup = () => {};
  if (esPdf) {
    const r = rasterizarPdf(archivo, DPI, labelW);
    fuentes = r.paginas;
    cleanup = r.cleanup;
    console.log(`PDF: ${fuentes.length} página(s)`);
  }

  try {
    for (let p = 0; p < fuentes.length; p++) {
      const img = decodePng(fs.readFileSync(fuentes[p]));
      const encajada = fitInto(img, labelW, labelH);
      const xDots = Math.floor((labelW - encajada.width) / 2);
      const yDots = Math.floor((labelH - encajada.height) / 2);
      const job = buildTsplJob(encajada.bgra, encajada.width, encajada.height, {
        anchoMm: ANCHO, altoMm: ALTO, gapMm: GAP, copies: COPIAS, xDots, yDots,
      });
      await sendRaw(destino, job);
      console.log(`✓ página ${p + 1}/${fuentes.length} enviada (${encajada.width}x${encajada.height}px, ${COPIAS} copia/s)`);
    }
  } finally {
    cleanup();
  }
}

main().catch((e) => { console.error('✗ error:', e.message); process.exit(1); });
