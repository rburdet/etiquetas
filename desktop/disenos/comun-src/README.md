# Común a los diseños incorporados

Lo que comparten los `build-scene.js` de `../*-src/` para regenerar las escenas
Polotno (`../*.json`) que la app trae en **Impresión → Diseño de etiqueta**.

- `escena.js` — helper: `elementos(dir)` da `texto()`, `imagen()` y `qr()` con las
  medidas en pt del PDF original (tinta medida a 600 dpi), `escena()` arma la página
  (4 px/pt = 288 dpi, unidad mm) y `escribir()` guarda el `.json`. Los textos llevan
  casilleros `{{modelo}}`, `{{talle}}`, `{{color}}`; el elemento llamado `qr` lo
  reemplaza la app por el QR de la URL del producto (`polotno-scene.js`).
- `arimo-regular.ttf` (v1.341) y `arimo-bold.ttf` (v1.33, de
  https://github.com/googlefonts/Arimo) — **Arimo**, SIL Open Font License
  (https://openfontlicense.org), métricamente compatible con Helvetica/Arial. Los
  PDFs de Canva usan Helvetica LT Pro (no redistribuible); la escena embebe Arimo
  como data URI para que el render sea idéntico en Windows y Mac sin internet. El
  tamaño de letra se ajusta para igualar la altura de mayúsculas del original
  (Helvetica 0.718 vs Arimo 0.688 del cuerpo).

Si un valor no entra en su casillero (modelos largos), Polotno achica la letra hasta
que entre en la altura de la caja: en un renglón si alcanza, si no en dos a la mitad.
Nunca se pisa con el elemento de abajo.

Esta carpeta no viaja en el instalador (`package.json` excluye `disenos/*-src`).
