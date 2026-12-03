# Pruebas en dispositivos físicos

Siempre con la URL **HTTPS de GitHub Pages** (una IP local no es contexto seguro).

| Prueba | Android (Chrome) | iPhone (Safari) |
|---|---|---|
| Instalar | Botón propio de la app | Guía Compartir → Agregar a inicio |
| Abre en `standalone` (sin barra) | ☐ | ☐ |
| Cámara trasera y frontal, alternar | ☐ | ☐ (con `playsinline`) |
| Permisos se piden de nuevo en la app instalada | — | ☐ (permisos aislados de Safari) |
| GPS exterior (anotar `accuracy`) | ☐ | ☐ |
| GPS interior / Plan B | ☐ | ☐ |
| Modo Avión → orden → cerrar app → quitar Modo Avión | Se sincroniza **con la app cerrada** | Se sincroniza **al reabrir** (fallback) |

Para mostrar IndexedDB y la consola del teléfono en el proyector: conecta el Android por USB, abre `chrome://inspect` en la laptop y elige la PWA (depuración remota).
