# Diseño "QR del ART" (50 × 62 mm vertical, QR y talle abajo)

`../aikon-sport-50x62-qr.json` es la escena Polotno que reproduce el diseño de Canva
`QR del ART.pdf` (Florencia Reyes, sep-2026): logo en dos líneas, modelo y color
centrados, y abajo el QR del producto a la izquierda con el talle en negrita a la
derecha. Viene incorporada en la app: **Impresión → Diseño de etiqueta → Aikon Sport
50×62 mm vertical (QR + talle)**. El registro de diseños incorporados está en
`desktop/disenos.js`.

| Elemento del PDF        | En la escena                                                  |
|-------------------------|---------------------------------------------------------------|
| Logo AIKON / SPORT      | `logo.svg` (las dos líneas, vector extraído del PDF)          |
| Asterisco grande        | `asterisco.svg` (ídem)                                        |
| `REMERA NET PRINT`      | texto `{{modelo}}`, centrado                                  |
| `GRIS OSCURO`           | texto `{{color}}`, centrado                                   |
| QR                      | imagen llamada `qr`: la app pone el QR de la URL del producto |
| `TALLE S` (negrita)     | texto `TALLE {{talle}}` en Arimo Bold, centrado en la columna derecha |
| Asterisco chico         | `asterisco-chico.svg`, debajo del talle                       |

Las posiciones y tamaños salen de medir la tinta del PDF a 600 dpi (en pt); la
página es 141.75 × 175.5 pt = 50 × 62 mm (escala 4 px/pt en la escena). El QR ocupa
el cuadrado de los módulos del PDF (21.2 mm).

Es un diseño **vertical**: en el rollo continuo de 62 mm (QL-800) la app lo gira sola
90° para que salga como etiqueta de 62 × 50 mm; en térmicas TSPL lo gira si así entra
más grande en la etiqueta troquelada (`label-render.js`).

## Fuente y regeneración

Fuente Arimo (regular y bold) embebida y helper `escena.js`: ver `../comun-src/README.md`.

```bash
node build-scene.js            # escribe ../aikon-sport-50x62-qr.json
```
