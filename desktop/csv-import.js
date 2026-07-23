// csv-import.js — importa el catálogo desde el CSV oficial de Tiendanube
// (Productos → Exportar). Estructura: separador ';', encoding Latin-1/Win-1252,
// una fila por variante; la primera fila de cada producto trae los datos
// completos y las siguientes solo la variante (talle/stock/precio).

// --- decode: Tiendanube exporta en Latin-1; si el UTF-8 muestra � se re-decodifica
function decodeCsvBuffer(buf) {
  const utf8 = buf.toString('utf8');
  if (!utf8.includes('�')) return utf8;
  return buf.toString('latin1');
}

// --- parser CSV genérico (separador ';', comillas dobles, "" escapada, \n en campos)
function parseCsv(text, sep = ';') {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === sep) {
      row.push(field); field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.length > 1 || row[0] !== '') rows.push(row);
  return rows;
}

// --- helpers
function norm(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // sin acentos
    .toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
}

function parsePrecio(s) {
  const t = String(s || '').trim();
  if (!t) return null;
  // "36,000.00" (coma miles, punto decimal) o "36.000,00": el último separador es el decimal
  const lastDot = t.lastIndexOf('.'), lastComma = t.lastIndexOf(',');
  let limpio;
  if (lastDot >= 0 && lastComma >= 0) {
    limpio = lastDot > lastComma
      ? t.replace(/,/g, '')
      : t.replace(/\./g, '').replace(',', '.');
  } else if (lastComma >= 0) {
    // solo comas: si parece decimal (2 dígitos al final) usarla como decimal
    limpio = /,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  } else limpio = t;
  const n = parseFloat(limpio);
  return Number.isFinite(n) ? Math.round(n) : null;
}

// --- importador principal: texto CSV -> lista de productos del catálogo
// Agrupa por slug + color (si el producto tiene propiedad Color, cada color es
// una fila de la grilla, como en el scraping donde cada color es una URL).
function importProducts(text, config = {}) {
  const storeBase = (config.storeBase || '').replace(/\/+$/, '');
  const rows = parseCsv(text);
  if (!rows.length) throw new Error('CSV vacío');

  const headers = rows[0].map(norm);
  const col = (nombre) => headers.indexOf(norm(nombre));
  const iSlug = col('Identificador de URL');
  const iNombre = col('Nombre');
  const iCategorias = col('Categorias');
  const iPrecio = col('Precio');
  const iStock = col('Stock');
  const iSku = col('SKU');
  if (iSlug < 0 || iNombre < 0) {
    throw new Error('El archivo no parece un CSV de productos de Tiendanube (faltan columnas "Identificador de URL" / "Nombre")');
  }

  // pares (nombre de propiedad N, valor de propiedad N)
  const props = [];
  for (let n = 1; n <= 3; n++) {
    const iN = col(`Nombre de propiedad ${n}`);
    const iV = col(`Valor de propiedad ${n}`);
    if (iN >= 0 && iV >= 0) props.push([iN, iV]);
  }

  const productos = new Map(); // key slug|color -> producto
  let ctx = null; // datos del producto actual (las filas de variante vienen vacías)

  for (const row of rows.slice(1)) {
    const slug = (row[iSlug] || '').trim();
    if (!slug) continue;

    const nombre = (row[iNombre] || '').trim();
    if (nombre) {
      ctx = {
        slug,
        modelo: nombre.toUpperCase(),
        categoriaStr: (row[iCategorias] || '').trim(),
        sku: null,
        precio: null,
      };
    }
    if (!ctx || ctx.slug !== slug) {
      // variante huérfana (sin fila principal previa): contexto mínimo
      ctx = { slug, modelo: slug.replace(/-/g, ' ').toUpperCase(), categoriaStr: '', sku: null, precio: null };
    }

    // propiedades de la variante
    let talle = '', color = '';
    for (const [iN, iV] of props) {
      const pn = norm(row[iN]);
      const pv = (row[iV] || '').trim();
      if (!pn || !pv) continue;
      if (pn === 'talle' || pn === 'talla' || pn === 'size') talle = pv;
      else if (pn === 'color') color = pv;
    }

    const precio = iPrecio >= 0 ? parsePrecio(row[iPrecio]) : null;
    const stock = iStock >= 0 ? parseInt(String(row[iStock] || '').trim(), 10) : NaN;
    const sku = iSku >= 0 ? (row[iSku] || '').trim() : '';
    if (precio != null && ctx.precio == null) ctx.precio = precio;
    if (sku && !ctx.sku) ctx.sku = sku;

    const key = slug + '|' + color;
    if (!productos.has(key)) {
      productos.set(key, {
        url: storeBase + '/productos/' + slug + '/',
        slug,
        modelo: ctx.modelo,
        color,
        colores: color ? [color] : [],
        talles: [],
        stockPorTalle: {},
        disponible: false,
        precio: ctx.precio,
        sku: ctx.sku,
        categoria: ctx.categoriaStr ? ctx.categoriaStr.split('>').map((s) => s.trim()) : [],
        categoriaStr: ctx.categoriaStr,
        imagen: '',
        lastmod: '',
        enriquecido: true,
        fuente: 'csv',
      });
    }
    const p = productos.get(key);
    if (talle && !p.talles.includes(talle)) p.talles.push(talle);
    if (talle) p.stockPorTalle[talle] = Number.isFinite(stock) ? stock : null;
    if (Number.isFinite(stock) && stock > 0) p.disponible = true;
    if (p.precio == null && precio != null) p.precio = precio;
    if (!p.sku && ctx.sku) p.sku = ctx.sku;
  }

  return [...productos.values()];
}

module.exports = { decodeCsvBuffer, parseCsv, importProducts, parsePrecio };
