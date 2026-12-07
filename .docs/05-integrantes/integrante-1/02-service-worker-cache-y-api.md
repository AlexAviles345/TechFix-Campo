# I1 · Cómo funcionan las cachés y el acceso a la API

[Ruta de estudio](./README.md) · Anterior: [shell](./01-shell-instalacion-y-navegacion.md) · Siguiente: [pruebas](./03-pruebas-y-defensa.md)

Mantén abiertos [sw.js](../../../client/sw.js), [config.js](../../../client/js/config.js) y [api-client.js](../../../client/js/services/api-client.js).

## 1. Tres contenedores con propósitos diferentes

| Contenedor | Qué guarda | Política |
|---|---|---|
| `techfix-shell-vN` | HTML, estilos, módulos, manifest e iconos | Cache First; el nombre cambia con `VERSION` |
| `techfix-datos-v1` | Respuestas de servicios, técnicos y clientes | Cache First con TTL: 12 h / 24 h / 24 h |
| `techfix-historial-v1` | Listados y detalles de órdenes | Network First, fallback exacto y FIFO de 25 respuestas |

El límite es de **respuestas HTTP**, no de órdenes de MySQL ni de objetos de IndexedDB. Una lista con varias órdenes ocupa una entrada de Cache API. Una consulta con filtros distintos tiene otra URL y otra entrada.

## 2. Instalación, activación y actualización

En `install`, `evento.waitUntil()` mantiene la tarea asociada a `caches.open(...).then(cache.addAll(...))`. `APP_SHELL` contiene todos los recursos necesarios para abrir las vistas offline. Si uno de ellos falla, el precaché puede impedir que la instalación termine correctamente.

Después se llama `skipWaiting()`. En `activate`, el código conserva los tres contenedores permitidos, elimina los demás del origen y llama `clients.claim()`. Esa limpieza no borra IndexedDB. Como recorre las cachés del origen, no debe entenderse como una limpieza general aislada de cualquier otra aplicación que pudiera compartir ese mismo origen.

Para publicar un cambio en un recurso precargado, revisa `APP_SHELL` y sube `VERSION`. Cambiar el nombre del shell hace que el siguiente worker prepare la copia nueva y retire el shell anterior al activar. No cambies automáticamente `DB_VERSION`: versionar caché y migrar esquema de base de datos son operaciones diferentes.

## 3. El router del evento `fetch`

Lee el listener `fetch` desde arriba. Primero descarta métodos distintos de GET. Luego reconoce el origen y prefijo de la API configurada para asignar cada endpoint a la estrategia de datos o historial. Los recursos propios del shell usan Cache First y la navegación dispone de fallback a `index.html`.

Los POST de órdenes y movimientos no entran en estas estrategias de caché: pertenecen a I2/I3. El SW no resuelve una orden pendiente buscando un POST en Cache API.

## 4. Timestamp y frescura

`estampar(respuesta)` copia sus cabeceras, añade `x-sw-timestamp`, lee el cuerpo como `blob()` y construye otra `Response`. Las respuestas y sus cuerpos requieren cuidado: un cuerpo no puede consumirse repetidamente sin clonar. Por eso verás `.clone()` antes de almacenar o reconstruir copias.

`esFresca()` calcula `Date.now() - timestamp`. Solo acepta un timestamp positivo, edad no negativa y edad **menor** que el TTL. Un timestamp ausente, futuro o en el límite exacto no es una copia fresca.

## 5. Cache First con TTL, paso a paso

`cacheFirstConTTL(request, ttlMs)`:

1. Abre `CACHE_DATOS` y busca la URL.
2. Si hay copia fresca, la devuelve sin pedir otra a la API.
3. Si falta o venció, intenta `fetch`.
4. Si la respuesta es correcta, la estampa, intenta guardarla y la devuelve.
5. Si la red responde con error HTTP, devuelve la copia previa si existe; si no, conserva el error recibido.
6. Si falla la conexión, devuelve la copia previa aunque esté vencida (D-08). Sin copia, construye el JSON 503 de `respuestaSinConexion()`.

Si Cache Storage falla o no hay cuota, el código intenta conservar el servicio de red. Un fallo de caché no debería convertir una respuesta de red correcta en una pantalla sin datos. La copia vencida offline mejora continuidad, pero sus tarifas podrían estar desactualizadas: no significa que se haya renovado el TTL.

## 6. Network First y FIFO

`networkFirstFIFO()` consulta siempre la red primero. Una respuesta correcta se estampa y se guarda; un fallo de conexión busca **esa misma petición** en historial. Si no está, responde 503. Una respuesta HTTP 4xx/5xx se devuelve como tal y no se reemplaza por una orden vieja: una respuesta de error no equivale a un rechazo de `fetch` por falta de conexión.

`limpiarFIFO(nombre, maximo)` consulta `cache.keys()`, elimina la primera llave si excede el máximo y vuelve a llamarse hasta quedar dentro del límite. `guardarHistorial()` encadena las escrituras con `escrituraHistorial`: las descargas pueden ser paralelas, pero guardar y limpiar se ordenan para evitar carreras.

Renovar una consulta desde red la reinserta al final. Leerla offline no altera su antigüedad. Es FIFO por inserción/renovación, no una política LRU por cada lectura.

## 7. Qué añade `ApiClient`

El SW decide de dónde viene una respuesta HTTP. `ApiClient` convierte esa respuesta en datos utilizables y errores legibles.

| Función | Responsabilidad |
|---|---|
| `obtener(ruta)` | Hace GET, maneja fallo de red, JSON inválido, estado HTTP y error del cuerpo |
| `obtenerCatalogoServicios`, `obtenerTecnicos`, `obtenerClientes` | Exponen recursos concretos |
| `obtenerHistorialOrdenes(filtros)` | Construye los filtros admitidos en el query string |
| `obtenerOrden(folio)` | Codifica el folio para la ruta de detalle |
| `hidratarCatalogosLocales()` | Lleva datos descargados a los stores que necesitan las vistas |

La hidratación usa `Promise.all`: reemplaza servicios, guarda clientes por clave y descarga entregas recientes para la garantía local. Para el catálogo, `DBHelper.reemplazarTodos()` agrupa `clear` y escrituras en una transacción. Los clientes se actualizan sin borrar todo el store. Las entregas se convierten en registros de bitácora mediante `guardarEntregasServidor()`.

Las operaciones de hidratación no son una única transacción global: un recurso puede actualizarse aunque otro falle. `app.js` informa de la actualización incompleta y permite continuar con los datos disponibles.

## 8. Ejemplo para explicar el recorrido

Al abrir recepción sin red, técnicos pueden venir de la respuesta HTTP guardada por el SW y servicios del catálogo local de IndexedDB. El usuario sigue usando el mismo App Shell. Si solicita un historial cuya URL nunca se guardó, esa consulta puede fallar sin que desaparezca una orden ya conservada en IndexedDB.

Para demostrar que entiendes tu parte, sigue una llamada concreta desde `ApiClient.obtenerCatalogoServicios()` hasta el router `fetch`, su TTL y la hidratación. Luego repite el recorrido para `obtenerOrden(folio)` y señala por qué utiliza otra estrategia.
