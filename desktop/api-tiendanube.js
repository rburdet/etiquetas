// api-tiendanube.js — sincronización del catálogo vía API oficial de Tiendanube.
// Requiere un token de "Aplicaciones a medida" (admin de la tienda) + el ID de
// tienda. GET /v1/{store_id}/products paginado (200 por página) → catálogo
// completo (con imágenes y stock por variante) en segundos.
//
// Docs: https://tiendanube.github.io/api-documentation/
// Nota: la API usa el header no estándar "Authentication" (se manda también
// Authorization por las dudas) y exige User-Agent identificando la app.

const API_BASE = 'https://api.tiendanube.com/v1';
const USER_AGENT = 'Etiquetas Aikon (github.com/rburdet/etiquetas)';
const PER_PAGE = 200;
const MAX_PAGES = 100; // tope de seguridad (100 páginas = 20.000 productos)

// campos i18n de la API: pueden ser string u objeto {es: "...", pt: "..."}
function val(x) {
  if (x == null) return '';
  if (typeof x === 'string') return x;
  if (typeof x === 'object') return x.es || Object.values(x)[0] || '';
  return String(x);
}

function normName(s) {
  return val(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

async function fetchPage(storeId, token, page, extraQuery = '&published=true') {
  const url = `${API_BASE}/${encodeURIComponent(storeId)}/products?per_page=${PER_PAGE}&page=${page}${extraQuery}`;
  const res = await fetch(url, {
    headers: {
      'Authentication': 'bearer ' + token,
      'Authorization': 'bearer ' + token,
      'User-Agent': USER_AGENT,
      'Content-Type': 'application/json',
    },
  });
  if (res.status === 401 || res.status === 403) throw new Error('token inválido o sin permisos de lectura de productos');
  if (res.status === 404) throw new Error('ID de tienda incorrecto');
  if (res.status === 429) {
    // rate limit de la API: esperar y devolver null para reintentar la página
    const ra = Number(res.headers.get('retry-after')) || 2;
    await new Promise((r) => setTimeout(r, ra * 1000));
    return null;
  }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

// Mapea un producto de la API a filas de nuestro catálogo (una por color,
// como el resto de las fuentes; sin propiedad Color -> una sola fila).
function mapProduct(prod, storeBase) {
  const slug = val(prod.handle);
  const modelo = val(prod.name).toUpperCase().trim();
  const url = storeBase + '/productos/' + slug + '/';
  const imagen = (prod.images && prod.images[0] && prod.images[0].src) || '';
  const categoriaNames = (prod.categories || []).map((c) => val(c.name)).filter(Boolean);

  // attributes define qué es cada posición de variant.values (ej. [Color, Talle])
  const attrs = (prod.attributes || []).map(normName);
  let iColor = attrs.findIndex((a) => a === 'color');
  let iTalle = attrs.findIndex((a) => a === 'talle' || a === 'talla' || a === 'size');
  // sin atributos declarados pero con valores: asumir único atributo = talle
  if (iTalle < 0 && iColor < 0 && attrs.length <= 1) iTalle = 0;

  const publicado = prod.published !== false; // para el merge incremental
  const porColor = new Map();
  for (const v of prod.variants || []) {
    const values = (v.values || []).map(val);
    const color = iColor >= 0 ? (values[iColor] || '') : '';
    const talle = iTalle >= 0 ? (values[iTalle] || '') : '';
    const key = color;
    if (!porColor.has(key)) {
      porColor.set(key, {
        url,
        slug,
        publicado,
        modelo,
        color,
        colores: color ? [color] : [],
        talles: [],
        stockPorTalle: {},
        disponible: false,
        precio: null,
        sku: null,
        categoria: categoriaNames,
        categoriaStr: categoriaNames.join(' / '),
        imagen,
        lastmod: prod.updated_at || '',
        enriquecido: true,
        fuente: 'api',
      });
    }
    const p = porColor.get(key);
    if (talle && !p.talles.includes(talle)) p.talles.push(talle);
    // stock null en la API = infinito
    const stock = v.stock === null ? null : Number(v.stock);
    if (talle) p.stockPorTalle[talle] = stock;
    if (stock === null || stock > 0) p.disponible = true;
    const precio = parseFloat(v.price);
    if (p.precio == null && Number.isFinite(precio)) p.precio = Math.round(precio);
    if (!p.sku && v.sku) p.sku = String(v.sku).trim();
  }

  // producto sin variantes: fila única igual
  if (!porColor.size) {
    porColor.set('', {
      url, slug, publicado, modelo, color: '', colores: [], talles: [], stockPorTalle: {},
      disponible: true, precio: null, sku: null,
      categoria: categoriaNames, categoriaStr: categoriaNames.join(' / '),
      imagen, lastmod: prod.updated_at || '', enriquecido: true, fuente: 'api',
    });
  }
  return [...porColor.values()];
}

// Descarga el catálogo. onProgress({done,total}) por página (total estimado).
// opts.updatedAtMin: solo productos modificados desde esa fecha (incremental).
// En modo incremental NO se filtra published=true, para enterarnos de los
// productos despublicados (vienen con publicado=false y el caller los saca).
async function fetchAllProducts({ storeId, token, storeBase, updatedAtMin }, onProgress) {
  const base = (storeBase || '').replace(/\/+$/, '');
  const extraQuery = updatedAtMin
    ? '&updated_at_min=' + encodeURIComponent(updatedAtMin)
    : '&published=true';
  const productos = [];
  let page = 1;
  while (page <= MAX_PAGES) {
    const data = await fetchPage(storeId, token, page, extraQuery);
    if (data === null) continue; // 429: reintentar la misma página
    if (!Array.isArray(data)) {
      // algunas APIs devuelven 404/objeto vacío cuando no hay resultados del filtro
      if (updatedAtMin && page === 1) return [];
      throw new Error('respuesta inesperada de la API');
    }
    for (const prod of data) productos.push(...mapProduct(prod, base));
    onProgress && onProgress({ done: page, total: data.length < PER_PAGE ? page : page + 1 });
    if (data.length < PER_PAGE) break;
    page++;
  }
  return productos;
}

module.exports = { fetchAllProducts, mapProduct, val };
