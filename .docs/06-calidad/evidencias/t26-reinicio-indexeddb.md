# T2.6 · Reinicio e hidratación de IndexedDB

**Fecha** 7 de diciembre de 2026  
**Entorno** Chrome DevTools en `http://localhost:8080`, con la API local en Docker Compose.

## Procedimiento

1. Borrar los datos del sitio desde **Application → Storage → Clear site data**.
2. Reabrir la PWA con conexión y esperar la hidratación del catálogo.
3. En **Application → IndexedDB**, abrir `techfix-campo-db` e inspeccionar sus stores e índices.
4. Seleccionar `catalogo_servicios` y comprobar que contiene registros.

## Observaciones

| Object Store | Índices visibles |
|---|---|
| `catalogo_servicios` | Sin índices secundarios |
| `clientes_frecuentes` | `por_telefono` |
| `outbox_ordenes` | `por_estatusSync`, `por_numeroSerie` |
| `bitacora_taller` | `por_folio`, `por_numeroSerie`, `por_estatusSync` |

**Resultado** Pasó la prueba de reinicio e hidratación del catálogo de servicios. Después de borrar los datos del sitio y reabrir la PWA con conexión, se recrearon los cuatro stores con sus índices y se cargaron **8 servicios** en `catalogo_servicios` (filas 0 a 7).

## Evidencia visual

### Esquema y catálogo de servicios

Después del reinicio, DevTools muestra los cuatro stores y los ocho registros de `catalogo_servicios`.

![IndexedDB con los cuatro stores y ocho servicios](./pulido-visual/Captura%20de%20pantalla%202026-12-07%20132228.png)

### Clientes frecuentes

DevTools muestra tres registros en `clientes_frecuentes`.

![Tres registros en clientes_frecuentes](./pulido-visual/Captura%20de%20pantalla%202026-12-07%20132122.png)

### Bitácora de taller

El índice `por_estatusSync` de `bitacora_taller` muestra un movimiento con estado `sincronizado`.

![Movimiento sincronizado en bitacora_taller](./pulido-visual/Captura%20de%20pantalla%202026-12-06%20224209.png)

### Orden pendiente sin conexión

Con la PWA sin conexión, el índice `por_estatusSync` de `outbox_ordenes` muestra una orden con estado `pendiente`.

![Orden pendiente en IndexedDB con la PWA sin conexión](./pulido-visual/Captura%20de%20pantalla%202026-12-06%20225205.png)
