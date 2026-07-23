# Plantilla de etiqueta para b-PAC (.lbx) — OPCIONAL

> **Ya no hace falta P-touch Editor.** Desde la versión con "Diseño de etiqueta"
> la app genera las etiquetas sola (opción **Automático**) o usa una **imagen
> propia** (ej. exportada de Canva). Esta guía queda solo para el caso avanzado
> de querer un diseño hecho en P-touch (opción "Diseño de P-touch").


La confirmación real por etiqueta (contar las que salieron / fallaron de verdad)
usa **Brother b-PAC**, que imprime a partir de una plantilla `.lbx` diseñada en
**P-touch Editor** (gratis, de Brother). Hay que crearla una vez.

## 1. Instalar

- **P-touch Editor** (para diseñar la etiqueta).
- **b-PAC Client Component / SDK** (para que la app pueda imprimir vía COM).
  Ambos se bajan del sitio de soporte de Brother para la QL-800.

## 2. Crear la etiqueta

1. Abrí P-touch Editor, elegí la impresora **QL-800** y el rollo **DK-22205
   (62 mm continuo)**.
2. Poné el tamaño/orientación como querés que salga. Orden recomendado
   (de arriba hacia abajo): **NOMBRE, TALLE, COLOR, Nº ARTÍCULO, y el QR abajo**
   (el QR puede ser chico, ~30-38 mm). El ancho es el del rollo de 62 mm.
3. Agregá estos objetos y asignales **exactamente estos nombres**. El nombre se
   pone en el panel **"Propiedades extendidas"** (Extended Properties), la solapa
   del **extremo derecho** de la pantalla: seleccioná el objeto y escribí el
   nombre en la columna **"Nombre del objeto"**. (No es el diálogo normal de
   propiedades.) Los nombres deben coincidir con los de la app:

   | Objeto            | Nombre   | Contenido que setea la app         |
   |-------------------|----------|------------------------------------|
   | Código de barras **QR** | `qr`     | la URL del producto+color          |
   | Texto             | `modelo` | ej. `REMERA MARIN`                 |
   | Texto             | `art`    | ej. `ART 104` (vacío si no hay SKU)|
   | Texto             | `talle`  | ej. `TALLE "S"`                    |
   | Texto             | `color`  | ej. `MARINO`                       |

   > Si preferís otros nombres, cambialos en la app (ajustes → `fields`) para que
   > coincidan.

4. Para el objeto QR: **Insertar → Código de barras**, pestaña **Protocolo** =
   **QR Code**. En la pestaña **Entrada/Datos** poné cualquier texto placeholder
   (la app lo reemplaza por la URL al imprimir). Nivel de corrección M o Q.
5. Guardá como `etiqueta.lbx`.

## 3. Conectar en la app

- Abrí la app → panel **Impresión** → pegá la ruta del `.lbx` en
  **Plantilla .lbx**, marcá **Usar b-PAC** y elegí la impresora **QL-800**.
- Listo: al imprimir, cada etiqueta se cuenta como impresa/fallida según lo que
  reporte la impresora (sin papel, offline, etc.).

## Sin b-PAC

Si no instalás b-PAC (o no es Windows), la app usa **impresión silenciosa** con
el diseño HTML propio: no necesita `.lbx`, pero el contador refleja el estado de
*envío* de cada etiqueta, no la confirmación física.
