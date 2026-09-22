# Diseño "Etiquetas prendas aikon sport" (62 × 30 mm, sin QR)

`../aikon-sport-62x30.json` es la escena Polotno que reproduce el diseño de Canva
`Etiquetas prendas aikon sport.pdf` (Florencia Reyes, ago-2026) con los textos como
casilleros variables. Viene incorporada en la app: **Impresión → Diseño de etiqueta → Aikon Sport 62×30 mm (sin QR)**.
El registro de diseños incorporados está en `desktop/disenos.js`.

| Elemento del PDF        | En la escena                         |
|-------------------------|--------------------------------------|
| Logo AIKON SPORT        | `logo.svg` (vector extraído del PDF) |
| Asterisco               | `asterisco.svg` (ídem)               |
| `REMERA NET`            | texto `{{modelo}}`, centrado         |
| `TALLE S`               | texto `TALLE {{talle}}`              |
| `GRIS OSCURO`           | texto `{{color}}`                    |
| `WWW.AIKONXMAYOR.COM`   | texto fijo, alineado a la derecha    |

Las posiciones y tamaños salen de medir la tinta del PDF a 600 dpi (en pt); la
página es 175.5 × 84.75 pt = 62 × 30 mm (escala 4 px/pt en la escena).

## Fuente y regeneración

Fuente Arimo embebida y helper `escena.js`: ver `../comun-src/README.md`.

```bash
node build-scene.js            # escribe ../aikon-sport-62x30.json
```

Para ajustar el diseño a mano, también se puede abrir el `.json` en
https://studio.polotno.com y volver a descargarlo.
