# Diseño "QR ART OPCION 2" (30 × 62 mm vertical, QR abajo)

`../aikon-sport-30x62-qr.json` es la escena Polotno que reproduce el diseño de Canva
`QR ART OPCION 2.pdf` (Florencia Reyes, sep-2026): logo en dos líneas, textos centrados
y el QR del producto abajo. Viene incorporada en la app: **Impresión → Diseño de
etiqueta → Aikon Sport 30×62 mm vertical (QR abajo)**. El registro de diseños
incorporados está en `desktop/disenos.js`.

| Elemento del PDF        | En la escena                                                  |
|-------------------------|---------------------------------------------------------------|
| Logo AIKON / SPORT      | `logo.svg` (las dos líneas, vector extraído del PDF)          |
| Asteriscos (dos)        | `asterisco.svg` (ídem)                                        |
| `REMERA NET PRINT`      | texto `{{modelo}}`, centrado                                  |
| `GRIS OSCURO`           | texto `{{color}}`, centrado                                   |
| `TALLE S`               | texto `TALLE {{talle}}`, centrado                             |
| QR                      | imagen llamada `qr`: la app pone el QR de la URL del producto |

Las posiciones y tamaños salen de medir la tinta del PDF a 600 dpi (en pt); la
página es 84.75 × 175.5 pt = 30 × 62 mm (escala 4 px/pt en la escena). El QR ocupa
el cuadrado de los módulos del PDF (17.6 mm), centrado.

Es un diseño **vertical**: en el rollo continuo de 62 mm (QL-800) la app lo gira sola
90° para que salga como etiqueta de 62 × 30 mm; en térmicas TSPL lo gira si así entra
más grande en la etiqueta troquelada (`label-render.js`).

## Fuente y regeneración

Fuente Arimo embebida y helper `escena.js`: ver `../comun-src/README.md`.

```bash
node build-scene.js            # escribe ../aikon-sport-30x62-qr.json
```
