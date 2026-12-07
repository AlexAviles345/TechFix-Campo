# I1 · Práctica, diagnóstico y defensa

[Ruta de estudio](./README.md) · [Guion del equipo](../../06-calidad/guion-de-defensa.md)

## 1. Pruebas automatizadas que debes conocer

Desde `server/`:

```bash
npm run check:async
node --test test/pwa.catalogos.test.js test/pwa.historial.test.js
```

En [pwa.catalogos.test.js](../../../server/test/pwa.catalogos.test.js) localiza límites de TTL, timestamp, copia vencida, falta de copia, cuota e hidratación. En [pwa.historial.test.js](../../../server/test/pwa.historial.test.js), revisa prioridad de red, URLs distintas, listas y detalles compartiendo 25 entradas, 30 consultas simultáneas y fallos de almacenamiento.

Son pruebas con dobles de APIs del navegador. La [auditoría histórica](../../06-calidad/auditoria-pwa.md) y la [matriz](../../06-calidad/matriz-de-pruebas.md) explican otras comprobaciones; no atribuyas sus resultados a un teléfono físico.

## 2. Ejercicios de lectura en DevTools

Abrir la PWA, esperar a que el SW controle la página y ejecutar en la consola de **la ventana**:

```javascript
navigator.serviceWorker.ready.then(function (registro) {
  console.log('Scope:', registro.scope);
  console.log('Controlador:', navigator.serviceWorker.controller);
});
caches.keys().then(console.log);
```

Para revisar las entradas de datos y su timestamp:

```javascript
caches.open('techfix-datos-v1').then(function (cache) {
  return cache.keys().then(function (peticiones) {
    return Promise.all(peticiones.map(function (peticion) {
      return cache.match(peticion).then(function (respuesta) {
        return { url: peticion.url, timestamp: respuesta.headers.get('x-sw-timestamp') };
      });
    }));
  });
}).then(console.table).catch(console.error);
```

Para revisar el límite de historial sin modificar sus entradas:

```javascript
caches.open('techfix-historial-v1')
  .then(function (cache) { return cache.keys(); })
  .then(function (llaves) { console.log('Consultas guardadas:', llaves.length); });
```

## 3. Recorrido manual con resultado esperado

| Acción | Qué observar | Código que lo explica |
|---|---|---|
| Abrir con red y revisar Application → Manifest | Campos e iconos coherentes | `manifest.json`, `index.html` |
| Esperar controlador y activar Offline; recargar | Sigue apareciendo la estructura de la aplicación | `APP_SHELL`, `install`, fallback de navegación |
| Consultar un catálogo previamente cargado | Respuesta disponible y objetos locales presentes | `cacheFirstConTTL`, hidratación |
| Probar historial con URL guardada y otra nueva | Fallback de la primera; 503 de la segunda si no hay copia | `networkFirstFIFO` |
| Revisar la navegación a un folio | Cambia el hash sin pedir otro HTML a Pages | `Router.coincidir`, `Router.ir` |
| Cambiar a ancho móvil | Controles accesibles y sin scroll horizontal general | Los tres CSS |

El ensayo de 30 consultas y la expiración artificial del TTL están descritos en la matriz. Haz cambios de configuración solo en una copia local de práctica y restaura los valores exigidos por la actividad.

## 4. Preguntas y respuestas que debes poder desarrollar

| Pregunta | Respuesta y lugar que debes señalar |
|---|---|
| ¿Por qué dos estrategias? | Catálogos: reutilización con caducidad. Historial: prioridad de información nueva. Router `fetch`. |
| ¿Qué mide el TTL? | Edad desde `x-sw-timestamp`, no fecha de creación de una orden. `estampar`/`esFresca`. |
| ¿FIFO o LRU? | Se elimina la primera inserción; una lectura offline no renueva su puesto. `guardarHistorial`/`limpiarFIFO`. |
| ¿Qué ocurre si no hay cuota? | Se intenta entregar la respuesta correcta de red aunque no se pueda guardar. Catches de caché. |
| ¿Qué hacen `skipWaiting` y `clients.claim`? | Facilitan activación y control; no envían registros del Outbox. Listeners de ciclo de vida. |
| ¿Por qué rutas relativas? | El proyecto vive en un subdirectorio de Pages. HTML, registro y manifest. |
| ¿El badge comprueba la API? | No: refleja `navigator.onLine`; los GET manejan sus errores. `actualizarIndicadorRed`. |
| ¿Por qué se hidrata otra vez al recibir control del SW? | Para llenar también la caché cuando las primeras consultas precedieron al control. `controllerchange`. |

## 5. Guion individual de 90 segundos

Explica en unos 20 segundos la estructura y navegación; en otros 20, instalación y rutas; en 35, Cache First/TTL frente a Network First/FIFO; y en los últimos 15, una comprobación offline y el versionado. Usa tus palabras y señala funciones concretas.

Tu parte de la demo conjunta consiste en abrir la URL, instalar, abrir desde el icono y mostrar el shell en Modo Avión. Ensaya el recorrido en el teléfono que se usará, además de estudiar el código.

## 6. Modificaciones de práctica

- Localiza dónde cambiar el TTL de servicios a una hora y por qué tendrías que subir `VERSION` al publicar ese cambio.
- Localiza cómo se añade una ruta nueva al router y cómo se incluye su módulo en el precaché.
- Explica por qué limitar historial a 25 no borra las fotos ni las órdenes de IndexedDB.
- Diagnostica un archivo inexistente en `APP_SHELL` y un registro incorrecto como `/sw.js` desde el subdirectorio de Pages.

Las modificaciones son ensayos locales: la entrega debe conservar los valores de la actividad.
