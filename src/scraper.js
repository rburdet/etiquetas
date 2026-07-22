// scraper.js — obtención del catálogo desde la tienda (Tiendanube / Aikon).
//
// Estrategia (verificada contra la tienda real):
//   1) sitemap.xml lista TODOS los productos con { url, imagen, lastmod }.
//      Cada URL = un modelo+color (ej. /productos/remera-marin-marino).
//      => la grilla puede dibujarse al instante desde acá.
//   2) Cada página de producto trae:
//        - og:title  => nombre del MODELO ("REMERA MARIN")
//        - patrón "MODELO (Color, Talle)" => color(es) y talles exactos
//        - "price":"16000.00" => precio
//      => se enriquece en segundo plano, con concurrencia limitada.
//
// El QR de cada etiqueta apunta a `url` (la URL producto+color del sitemap),
// que es exactamente el link a la tienda con el producto y color.

export const CONFIG = {
  storeBase: 'https://www.aikonxmayor.com',
  sitemapUrl: 'https://www.aikonxmayor.com/sitemap.xml',
  concurrency: 6, // páginas simultáneas al enriquecer
};

// --- utilidades -----------------------------------------------------------

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function decodeEntities(s) {
  if (!s) return s;
  const el = document.createElement('textarea');
  el.innerHTML = s;
  return el.value;
}

function matchMeta(html, prop) {
  // busca <meta property|name="prop" ... content="...">, en cualquier orden de atributos
  const re = new RegExp(
    '<meta[^>]+(?:property|name)=["\']' + escapeRegex(prop) + '["\'][^>]*content=["\']([^"\']*)["\']',
    'i'
  );
  let m = html.match(re);
  if (!m) {
    // orden inverso: content antes de property
    const re2 = new RegExp(
      '<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']' + escapeRegex(prop) + '["\']',
      'i'
    );
    m = html.match(re2);
  }
  return m ? decodeEntities(m[1].trim()) : null;
}

// modelo/color tentativo a partir del slug, antes de enriquecer
function fromSlug(url) {
  const slug = url.replace(/\/+$/, '').split('/').pop() || '';
  const pretty = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return { slug, tentativo: pretty };
}

// --- paso 1: sitemap ------------------------------------------------------

export async function fetchSitemapProducts() {
  const res = await fetch(CONFIG.sitemapUrl, { credentials: 'omit' });
  if (!res.ok) throw new Error('No se pudo bajar el sitemap (HTTP ' + res.status + ')');
  const xml = await res.text();
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Sitemap XML inválido');

  const productos = [];
  for (const u of doc.getElementsByTagName('url')) {
    const url = u.getElementsByTagName('loc')[0]?.textContent?.trim();
    if (!url || !/\/productos\//.test(url)) continue;
    if (/\/productos\/?$/.test(url)) continue; // el listado, no un producto
    const imagen = u.getElementsByTagName('image:loc')[0]?.textContent?.trim() || '';
    const lastmod = u.getElementsByTagName('lastmod')[0]?.textContent?.trim() || '';
    const { slug, tentativo } = fromSlug(url);
    productos.push({
      url,
      imagen: imagen.replace(/^http:/, 'https:'),
      lastmod,
      slug,
      modelo: tentativo, // provisorio hasta enriquecer
      color: '',
      colores: [],
      talles: [],
      precio: null,
      enriquecido: false,
    });
  }
  // de-duplicar por URL por las dudas
  const vistos = new Set();
  return productos.filter((p) => (vistos.has(p.url) ? false : vistos.add(p.url)));
}

// --- paso 2: enriquecer una página ---------------------------------------

export async function enrichProduct(p) {
  const res = await fetch(p.url, { credentials: 'omit' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const html = await res.text();

  const modelo = matchMeta(html, 'og:title') || p.modelo;
  const imagen = (matchMeta(html, 'og:image') || p.imagen).replace(/^http:/, 'https:');

  // color(es) y talles desde el patrón "MODELO (Color, Talle)"
  const colores = new Set();
  const talles = new Set();
  const re = new RegExp(escapeRegex(modelo) + '\\s*\\(([^,()]+),\\s*([^)]+)\\)', 'g');
  let m;
  while ((m = re.exec(html))) {
    colores.add(m[1].trim());
    talles.add(m[2].trim());
  }

  const precioM = html.match(/"price"\s*:\s*"?(\d+(?:\.\d+)?)"?/);
  const precio = precioM ? Math.round(Number(precioM[1])) : null;

  // SKU / número de artículo: el sku del offer cuyo name empieza con el modelo
  // (ej. offer "REMERA MARIN (Marino, S)" -> sku "104"). Es el SKU del modelo.
  const skuRe = new RegExp('"sku"\\s*:\\s*"([^"]+)"\\s*,\\s*"name"\\s*:\\s*"' + escapeRegex(modelo) + '[^"]*"');
  const sku = (html.match(skuRe) || [])[1] || null;

  return {
    ...p,
    modelo,
    imagen,
    sku,
    color: [...colores][0] || fromSlug(p.url).tentativo,
    colores: [...colores],
    talles: [...talles],
    precio,
    enriquecido: true,
  };
}

// --- runner con concurrencia limitada ------------------------------------

// Ejecuta `worker(item)` sobre todos los items con `concurrency` en paralelo.
// Llama onProgress({done,total,ok,fail}) tras cada uno. No aborta ante fallos:
// devuelve el resultado o {error} por item.
export async function runPool(items, worker, concurrency, onProgress, shouldStop) {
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
