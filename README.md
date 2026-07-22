# Etiquetas Aikon

Software para generar e imprimir etiquetas con **QR** de los productos de la
tienda Tiendanube (Aikon), para una **Brother QL-800** (rollo DK-22205, 62 mm).

Cada etiqueta lleva un QR que apunta a la URL del producto+color en la tienda,
más el modelo, el Nº de artículo (ART), el talle y el color.

Hay **dos versiones** en este repo:

## 1. `desktop/` — App de escritorio (Electron) · recomendada

Puede hablarle directo a la QL-800 vía **Brother b-PAC** para **confirmación real
por etiqueta** (impresas / fallaron de verdad). Si no hay b-PAC, imprime igual en
modo silencioso (estado por envío).

- Scrapea la tienda sin CORS (proceso Node), grilla + enriquecido en 2º plano.
- Selección de cantidad **por talle**.
- Instalador `.exe` para Windows (ver abajo).

Ver [`desktop/README.md`](desktop/README.md).

### Generar el instalador `.exe`

Sin necesidad de tener Windows, vía **GitHub Actions**: pestaña *Actions* →
workflow *Build Windows installer* → *Run workflow* (o pushear un tag `v*`). El
`.exe` queda como artefacto descargable. El workflow está en
`.github/workflows/build-windows.yml`.

En una PC con Windows: `cd desktop && npm install && npm run rebuild && npm run dist`.

## 2. Raíz (`manifest.json`, `src/`, `ui/`) — Extensión de navegador

Versión Chrome/Edge (Manifest V3), sin instalar nada pesado. Imprime vía el
diálogo del navegador (contador de *generación* de etiquetas). Útil como
alternativa liviana.

Instalar: `chrome://extensions` → Modo desarrollador → *Cargar descomprimida* →
elegir la raíz del repo.

## Datos de la tienda

- Fuente: `sitemap.xml` (todas las URLs de producto + imagen) + JSON/HTML de cada
  página (modelo, color, talles, SKU, precio). Verificado contra la tienda real.
- Para cambiar de tienda: `CONFIG`/`settings` en `src/scraper.js` (extensión) o
  `store.js` (escritorio), y los permisos de host en `manifest.json`.
