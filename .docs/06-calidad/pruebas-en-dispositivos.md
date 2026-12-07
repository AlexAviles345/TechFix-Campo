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

## Persistencia tras reinicio comprobada en escritorio

El 2026-12-06 se verificó en Edge 158.0.4370.61 el cierre total del navegador y su reapertura con el mismo perfil temporal, sin conexión y con los servidores de prueba apagados. Los cuatro Object Stores conservaron sus registros completos: 8 servicios, 3 clientes, 4 órdenes (incluidas sus fotos y folios) y 5 registros de bitácora. La PWA cargó desde su App Shell y la bandeja mostró la orden pendiente sin errores JavaScript.

El resultado y el procedimiento reproducible están en la [matriz de pruebas](./matriz-de-pruebas.md#promesas-explícitas-folio-y-persistencia-tras-reinicio) y en el [reporte JSON](./evidencias/matriz-promesas-persistencia-2026-12-06.json). Esta comprobación cubre el reinicio de T2.6; las casillas de Android/iOS de arriba permanecen pendientes hasta probar los dispositivos físicos.
