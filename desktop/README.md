# Etiquetas Aikon — App de escritorio (Electron)

Versión de escritorio del generador de etiquetas. A diferencia de la extensión,
puede **hablarle directo a la Brother QL-800** para tener **confirmación real por
etiqueta** (impresas / fallaron de verdad) usando **Brother b-PAC** en Windows.

## Qué hace

1. **Catálogo** — scrapea la tienda (sitemap + páginas) desde el proceso Node,
   sin CORS. Grilla al instante + enriquecido en segundo plano (modelo, color,
   talles, ART/SKU, precio), cacheado en disco.
2. **Selección por talle** — cantidad por cada talle de cada producto+color.
3. **Impresión** — dos modos:
   - **b-PAC (recomendado, Windows)**: imprime desde una plantilla `.lbx` y
     cuenta cada etiqueta según el estado real de la impresora.
   - **Fallback silencioso (cualquier OS)**: imprime el diseño HTML propio a la
     impresora elegida, sin diálogo; cuenta el estado de envío por etiqueta.

## Requisitos

- **Node.js 18+** y **npm**.
- Para confirmación real: **Windows** + **b-PAC SDK** + **P-touch Editor**
  (ver `templates/README-plantilla.md`).

## Instalar y correr (desarrollo)

```bash
cd desktop
npm install
# En Windows, para habilitar b-PAC (módulo nativo winax):
npm run rebuild        # reconstruye winax contra Electron
npm start
```

> En Linux/Mac `winax` no se instala (es optionalDependency) y la app funciona
> igual en modo fallback.

## Empaquetar instalador (Windows)

```bash
npm run dist           # genera un instalador NSIS en dist/
```

## Configurar impresión

1. Panel **Impresión** de la app.
2. Elegí la **QL-800** en la lista de impresoras.
3. Para confirmación real: pegá la ruta del `.lbx`, marcá **Usar b-PAC**.
   (Ver `templates/README-plantilla.md` para crear la plantilla.)
4. Sin b-PAC: dejá **Usar b-PAC** desmarcado → impresión silenciosa HTML.

## Estructura

```
main.js            proceso principal: ventana + IPC + orquestación
preload.js         API segura hacia el renderer (contextBridge)
scrape.js          scraping en Node (sitemap + enriquecido)   [verificado]
store.js           cache de catálogo + settings en disco
bpac.js            puente Brother b-PAC (winax, Windows)       [probar en Windows]
print-fallback.js  impresión silenciosa vía webContents.print
qrgen.js           HTML+QR de la etiqueta para el fallback
qrcode.js          librería QR (MIT)
renderer/          UI (index.html, renderer.js, styles.css, qrcode.js)
disenos/           diseños de etiqueta incorporados (Polotno) + fuentes para regenerarlos
templates/         cómo crear la plantilla .lbx
```

## Estado de verificación

- ✅ **scrape.js** probado contra la tienda real (2096 productos, extracción OK).
- ✅ Sintaxis de todos los módulos verificada.
- ⚠️ **bpac.js** escrito según el SDK de b-PAC pero **debe probarse en Windows**
  con la impresora y la plantilla reales; los nombres de método COM pueden variar
  levemente entre versiones del SDK y se ajustan en ese archivo.
- ⚠️ La GUI y la impresión requieren `npm start` en la máquina destino.
