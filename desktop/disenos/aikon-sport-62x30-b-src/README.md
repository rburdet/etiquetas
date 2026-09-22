# Diseño "Etiq AS" (62 × 30 mm, sin QR ni dirección web)

`../aikon-sport-62x30-b.json` es la escena Polotno que reproduce el diseño de Canva
`Etiq AS.pdf` (Florencia Reyes, sep-2026): variante del 62×30 con el asterisco y el
modelo en la misma línea, letra más grande y sin la dirección web. Viene incorporada en
la app: **Impresión → Diseño de etiqueta → Aikon Sport 62×30 mm (sin QR, sin web)**.
El registro de diseños incorporados está en `desktop/disenos.js`.

| Elemento del PDF        | En la escena                                   |
|-------------------------|------------------------------------------------|
| Logo AIKON SPORT        | `logo.svg` (vector extraído del PDF)           |
| Asterisco               | `asterisco.svg` (ídem)                         |
| `REMERA NET PRINT`      | texto `{{modelo}}`, a la derecha del asterisco |
| `TALLE S`               | texto `TALLE {{talle}}`                        |
| `GRIS OSCURO`           | texto `{{color}}`                              |

Las posiciones y tamaños salen de medir la tinta del PDF a 600 dpi (en pt); la
página es 175.5 × 84.75 pt = 62 × 30 mm (escala 4 px/pt en la escena).

## Fuente y regeneración

Fuente Arimo embebida y helper `escena.js`: ver `../comun-src/README.md`.

```bash
node build-scene.js            # escribe ../aikon-sport-62x30-b.json
```
