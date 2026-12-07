# Pruebas en dispositivos físicos

Siempre con la URL **HTTPS de GitHub Pages** (una IP local no es contexto seguro).

## Equipos probados

Pruebas del 2026-12-07 con la PWA instalada desde GitHub Pages y la API en `https://techfix-campo.duckdns.org/api/v1`. En cada teléfono se comprobó antes que `/salud` respondiera.

| Equipo | Sistema | Navegador |
|---|---|---|
| Redmi Note 12S | Android 13 (TP1A.220624.014) | Chrome 158 |
| iPhone 12 mini | iOS | Safari 27.2.1 |

## Resultados

✅ pasó · ⏳ pendiente · — no aplica

| Prueba | Android (Chrome) | iPhone (Safari) |
|---|---|---|
| Instalar | ✅ Botón propio de la app | ✅ Guía Compartir → Agregar a inicio |
| Abre en `standalone` (sin barra) | ✅ | ✅ |
| Pre-permiso antes del diálogo de cámara (P-03) | ✅ | ✅ |
| Cámara trasera y frontal, alternar | ✅ | ✅ (con `playsinline`: el video se queda en la página) |
| Tres fotos y sensor apagado al capturar (P-02, P-05) | ✅ | ✅ |
| Permiso de cámara bloqueado → instrucciones | No probado (opcional) | ✅ |
| Permisos se piden de nuevo en la app instalada | — | ✅ (permisos aislados de Safari) |
| Pre-permiso antes del diálogo de ubicación | ✅ | ✅ |
| GPS exterior (anotar `accuracy`) | ⏳ | ⏳ |
| GPS interior (anotar `accuracy`) | ⏳ | ⏳ |
| Lectura a más de 200 m exige nota aclaratoria (P-07) | ✅ | ✅ |
| Plan B: dirección a mano con calle y colonia | ✅ | ✅ |
| Ubicación denegada → Plan B (P-09) | ✅ | ✅ |
| Modo Avión → orden → cerrar app → quitar Modo Avión | ✅ Se sincroniza **con la app cerrada** | ✅ Se sincroniza **al reabrir** (fallback) |
| La API devuelve la orden por su folio | ✅ | ✅ |
| Cambio de estatus sin conexión → se sincroniza al volver la red | ✅ | ✅ |

### Detalles

- **Android.** Con la app cerrada y sin Modo Avión, Background Sync envió la orden. Al abrir la app, la bandeja ya la mostraba como sincronizada.
- **iPhone.** Safari no tiene Background Sync. Al reabrir la app salió «Se sincronizó 1 orden.». Al quitar el Modo Avión con la app abierta salió «Se sincronizó 1 cambio de estatus.».
- **GPS.** La alerta de más de 200 m, el Plan B y la negación del permiso se comprobaron en los dos teléfonos. Faltan las lecturas en exterior e interior con su precisión. Las filas ⏳ se completarán al hacerlas.

Para mostrar IndexedDB y la consola del teléfono en el proyector: conecta el Android por USB, abre `chrome://inspect` en la laptop y elige la PWA (depuración remota).

## Persistencia tras reinicio comprobada en escritorio

El 2026-12-06 se verificó en Edge 158.0.4370.61 el cierre total del navegador y su reapertura con el mismo perfil temporal, sin conexión y con los servidores de prueba apagados. Los cuatro Object Stores conservaron sus registros completos: 8 servicios, 3 clientes, 4 órdenes (incluidas sus fotos y folios) y 5 registros de bitácora. La PWA cargó desde su App Shell y la bandeja mostró la orden pendiente sin errores JavaScript.

El resultado y el procedimiento reproducible están en la [matriz de pruebas](./matriz-de-pruebas.md#promesas-explícitas-folio-y-persistencia-tras-reinicio) y en el [reporte JSON](./evidencias/matriz-promesas-persistencia-2026-12-06.json). Esta comprobación cubre el reinicio de T2.6. Las pruebas en dispositivos físicos están arriba.
