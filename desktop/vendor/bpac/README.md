# Instalador de b-PAC (para embeber en la app)

Dejá acá el instalador del **b-PAC Client Component (64 bits)** que bajaste de
Brother, con extensión `.exe` o `.msi`. El nombre no importa (la app toma el
primer `.exe`/`.msi` de esta carpeta).

- Descarga: https://support.brother.com/g/s/es/dev/en/bpac/download/index.html
- Elegí la versión **64-bit** (la app es x64).

Cuando esté acá y se genere el instalador, la app va a mostrar el botón
**"Instalar b-PAC"** si detecta que no está instalado, y lo corre desde el
recurso embebido.

> Este archivo README no se empaqueta (solo se incluyen `*.exe` / `*.msi`).
> Commiteá el instalador al repo para que el build de GitHub Actions lo incluya.
