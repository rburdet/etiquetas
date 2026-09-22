// scrape.js — scraping en el proceso MAIN de Electron (Node, sin CORS).
// Misma estrategia que la extensión, pero con fetch de Node y extracción por
// regex (no hay DOMParser en el main). Verificado contra la tienda real.

const DEFAULT_CONFIG = {
  storeBase: 'https://www.aikonxmayor.com',
  sitemapUrl: 'https://www.aikonxmayor.com/sitemap.xml',
  concurrency: 4,
};

// --- fetch "educado": throttle adaptativo + retry con backoff -------------
// La tienda (Cloudflare) limita a ~60-70 requests/min y el bloqueo 429 dura
// ~80s (medido). Estrategia: espaciar el inicio de cada request a ~50/min
// (gap global compartido por todo el pool); ante 429/503 el gap se duplica y
// se reintenta tras ~90s (o Retry-After si viene).

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const throttle = { gapMs: 1200, min: 1200, max: 8000, nextAt: 0 };
const ESPERA_429_MS = 90000;

async function esperarTurno() {
  while (true) {
    const now = Date.now();
    if (now >= throttle.nextAt) {
      throttle.nextAt = now + throttle.gapMs;
      return;
    }
    await sleep(Math.min(throttle.nextAt - now, 250));
  }
}

async function politeFetch(url, maxRetries = 5) {
  for (let intento = 0; ; intento++) {
    await esperarTurno();
    let res;
    try {
      res = await fetch(url);
    } catch (e) {
      if (intento >= maxRetries) throw e;
      await sleep(Math.min(30000, 2000 * 2 ** intento) + Math.random() * 1000);
      continue;
    }
    if (res.status === 429 || res.status === 503) {
      // frenar globalmente y reintentar cuando el bloqueo se levante (~80s)
      throttle.gapMs = Math.min(throttle.max, throttle.gapMs * 2);
      if (intento >= maxRetries) throw new Error('HTTP ' + res.status + ' (límite de la tienda, reintentos agotados)');
      const ra = Number(res.headers.get('retry-after'));
      await sleep(ra > 0 ? ra * 1000 : ESPERA_429_MS + Math.random() * 5000);
      continue;
    }
    // éxito: volver muy de a poco hacia el ritmo base
    throttle.gapMs = Math.max(throttle.min, Math.round(throttle.gapMs * 0.97));
    return res;
  }
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function decodeEntities(s) {
  if (!s) return s;
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í')
    .replace(/&oacute;/g, 'ó').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ');
}

function matchMeta(html, prop) {
  const re = new RegExp(
    '<meta[^>]+(?:property|name)=["\']' + escapeRegex(prop) + '["\'][^>]*content=["\']([^"\']*)["\']',
    'i'
  );
  let m = html.match(re);
  if (!m) {
    const re2 = new RegExp(
      '<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']' + escapeRegex(prop) + '["\']',
      'i'
    );
    m = html.match(re2);
  }
  return m ? decodeEntities(m[1].trim()) : null;
}

function fromSlug(url) {
  const slug = url.replace(/\/+$/, '').split('/').pop() || '';
  const pretty = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return { slug, tentativo: pretty };
}

// parsea todos los bloques JSON-LD de la página
function ldJsonBlocks(html) {
  const out = [];
  const re = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    try { out.push(JSON.parse(m[1].trim())); } catch (_) {}
  }
  return out;
}

// categoría desde el BreadcrumbList: nombres entre "Inicio" y el modelo
function categoriaDe(blocks, modelo) {
  const bc = blocks.find((b) => b && (b['@type'] === 'BreadcrumbList' ||
    (b['@type'] === 'WebPage' && b.breadcrumb)));
  const list = bc && (bc.itemListElement || (bc.breadcrumb && bc.breadcrumb.itemListElement));
  if (!Array.isArray(list)) return [];
  const nombres = list.map((it) => it.name || (it.item && it.item.name)).filter(Boolean);
  const cat = [];
  for (const n of nombres) {
    if (/^inicio$/i.test(n)) continue;
    if (n === modelo || n.startsWith(modelo) || /aikon sport/i.test(n)) break;
    cat.push(n);
  }
  return cat;
}

// --- paso 1: sitemap (regex, sin DOMParser) ------------------------------

async function fetchSitemapProducts(config = DEFAULT_CONFIG) {
  const res = await politeFetch(config.sitemapUrl);
  if (!res.ok) throw new Error('No se pudo bajar el sitemap (HTTP ' + res.status + ')');
  const xml = await res.text();

  const productos = [];
  const vistos = new Set();
  const bloques = xml.match(/<url>[\s\S]*?<\/url>/g) || [];
  for (const b of bloques) {
    const url = (b.match(/<loc>([^<]+)<\/loc>/) || [])[1]?.trim();
    if (!url || !/\/productos\//.test(url) || /\/productos\/?$/.test(url)) continue;
    if (vistos.has(url)) continue;
    vistos.add(url);
    const imagen = ((b.match(/<image:loc>([^<]+)<\/image:loc>/) || [])[1] || '').trim();
    const lastmod = ((b.match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1] || '').trim();
    const { slug, tentativo } = fromSlug(url);
    productos.push({
      url,
      imagen: imagen.replace(/^http:/, 'https:'),
      lastmod,
      slug,
      modelo: tentativo,
      color: '',
      colores: [],
      talles: [],
      sku: null,
      precio: null,
      enriquecido: false,
    });
  }
  return productos;
}

// --- paso 2: enriquecer una página ---------------------------------------

// Versión del parser: al subirla se invalida el caché incremental y todos los
// productos se re-scrapean con la lógica nueva en la próxima actualización.
const PARSER_V = 2;

// Variantes del template nuevo de Tiendanube (2026): objetos JSON embebidos
// con orden de campos estable, + los nombres de las opciones en los <label>.
// Incluye TODAS las variantes (también las sin stock, que el formato viejo
// omitía — era la causa de que faltaran talles como XXL agotado).
function parseVariantes(html) {
  const labels = [...html.matchAll(/<label[^>]*for="variation_(\d+)"[^>]*>\s*([^<]+?)\s*<\/label>/g)]
    .sort((a, b) => Number(a[1]) - Number(b[1]))
    .map((m) => m[2].trim());
  const vre = /"stock":(\d+|null),"sku":("[^"]*"|null),"available":(true|false),"is_visible":(?:true|false),"contact":(?:true|false),"option0":("[^"]*"|null),"option1":("[^"]*"|null),"option2":("[^"]*"|null)/g;
  const variantes = [...html.matchAll(vre)].map((m) => ({
    stock: m[1] === 'null' ? null : Number(m[1]),
    sku: m[2] === 'null' ? null : JSON.parse(m[2]),
    available: m[3] === 'true',
    opts: [m[4], m[5], m[6]].map((o) => (o === 'null' ? null : JSON.parse(o))),
  }));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const iTalle = labels.findIndex((l) => ['talle', 'talla', 'size'].includes(norm(l)));
  const iColor = labels.findIndex((l) => norm(l) === 'color');
  return { labels, variantes, iTalle, iColor };
}

async function enrichProduct(p) {
  const res = await politeFetch(p.url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const html = await res.text();

  const modelo = matchMeta(html, 'og:title') || p.modelo;
  const imagen = (matchMeta(html, 'og:image') || p.imagen).replace(/^http:/, 'https:');

  const colores = new Set();
  const talles = new Set();
  const stockPorTalle = {};
  let sku = null;
  let disponible = false;

  const { variantes, iTalle, iColor } = parseVariantes(html);
  if (variantes.length) {
    for (const v of variantes) {
      const talle = iTalle >= 0 ? v.opts[iTalle] : null;
      const color = iColor >= 0 ? v.opts[iColor] : null;
      if (color) colores.add(color);
      if (talle) {
        talles.add(talle);
        // si el mismo talle aparece en varios colores, se suma el stock
        stockPorTalle[talle] = (stockPorTalle[talle] || 0) + (v.stock || 0);
      }
      if (v.available || (v.stock || 0) > 0) disponible = true;
      if (!sku && v.sku) sku = v.sku;
    }
  } else {
    // fallback: patrón del template viejo "MODELO (Color, Talle)"
    const re = new RegExp(escapeRegex(modelo) + '\\s*\\(([^,()]+),\\s*([^)]+)\\)', 'g');
    let m;
    while ((m = re.exec(html))) {
      colores.add(m[1].trim());
      talles.add(m[2].trim());
    }
    disponible = /"availability"\s*:\s*"[^"]*InStock/.test(html);
    const skuRe = new RegExp('"sku"\\s*:\\s*"([^"]+)"\\s*,\\s*"name"\\s*:\\s*"' + escapeRegex(modelo) + '[^"]*"');
    sku = (html.match(skuRe) || [])[1] || null;
  }

  const precioM = html.match(/"price"\s*:\s*"?(\d+(?:\.\d+)?)"?/);
  const precio = precioM ? Math.round(Number(precioM[1])) : null;

  const blocks = ldJsonBlocks(html);
  const categoria = categoriaDe(blocks, modelo);

  return {
    ...p,
    modelo,
    imagen,
    sku,
    color: [...colores][0] || fromSlug(p.url).tentativo,
    colores: [...colores],
    talles: [...talles],
    stockPorTalle,
    precio,
    categoria,               // ej. ["WOMEN","REMERAS"]
    categoriaStr: categoria.join(' / '),
    disponible,              // true si al menos un talle está disponible
    parserV: PARSER_V,
    enriquecido: true,
  };
}

// --- runner con concurrencia limitada ------------------------------------

async function runPool(items, worker, concurrency, onProgress, shouldStop) {
  const results = new Array(items.length);
  let i = 0, done = 0, ok = 0, fail = 0;

  async function next() {
    while (true) {
      if (shouldStop && shouldStop()) return;
      const idx = i++;
      if (idx >= items.length) return;
      try {
        results[idx] = await worker(items[idx], idx);
        ok++;
      } catch (e) {
        results[idx] = { ...items[idx], _error: String(e && e.message ? e.message : e) };
        fail++;
      }
      done++;
      onProgress && onProgress({ done, total: items.length, ok, fail });
    }
  }

  const n = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: n }, next));
  return results;
}

module.exports = { DEFAULT_CONFIG, PARSER_V, fetchSitemapProducts, enrichProduct, runPool };
