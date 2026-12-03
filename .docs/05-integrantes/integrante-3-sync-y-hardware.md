# Integrante 3 · Sincronización en segundo plano y módulos de hardware

> **De la actividad:** "Implementación de *Background Sync API* (`sync` en `sw.js`), notificaciones a pantalla mediante `postMessage`, respaldo controlado con evento `online` para Safari/iOS, y construcción de los módulos reutilizables `camera-helper.js` (evidencia física del equipo) y `geo-helper.js` (comprobación de visita domiciliaria) con UX de Pre-Permiso ético."

Tienes los dos momentos más vistosos de la demo: la cámara/GPS en la recepción y la orden que se sincroniza sola con la app cerrada. También tienes las preguntas más técnicas del interrogatorio (condición de carrera `sync` vs `online`, `playsinline`, compresión con `<canvas>`).

**Apuntes de la materia para repasar:** Tema 5.3 y su práctica (Background Sync, `postMessage`, degradación elegante, `throw error`), Tema 6.1–6.2 y su práctica (cámara, pre-permiso, iOS), Tema 6.3 y su práctica (`geo-helper.js`, `accuracy`, Plan B).

## Archivos que te pertenecen

```text
client/js/helpers/sync-helper.js     (worker-safe)
client/js/services/sync-cliente.js   (solo ventana)
client/js/helpers/camera-helper.js
client/js/helpers/geo-helper.js
client/js/ui/paso-evidencia.js
client/js/ui/paso-ubicacion.js
client/sw.js  → solo el bloque entre "// === SYNC (Integrante 3) ===" y "// === FIN SYNC ==="
              + agregar db-helper.js y sync-helper.js al importScripts (T3.4)
```

## Lo que expones (contrato)

`SyncHelper`, `SyncCliente`, `CameraHelper`, `GeoHelper`, `PasoEvidencia`, `PasoUbicacion` — firmas en [contratos-de-modulos](../02-arquitectura/contratos-de-modulos.md).

## Lo que consumes

- `CONFIG` (I1): `API_BASE_URL`, `SYNC_TAG`, `MENSAJES_SW`, `REGLAS`.
- `DBHelper.obtenerPendientes / marcarOrden / marcarMovimiento` (I2) en el motor de sync.
- `UI.toast` (I1) y `VistaBandeja.refrescar` (I2) al recibir mensajes del SW.

---

## Tareas en orden

### T3.1 · `camera-helper.js` — `feat/camara-helper`

Parte del código de la práctica "Instalabilidad nativa y acceso ético a cámara" y conviértelo en módulo sin DOM propio (recibe el `<video>` por parámetro).

- `iniciarCamara(video, modo)`: **primero** `detenerCamara(video)`; luego `getUserMedia({ video: { facingMode: { ideal: modo } }, audio: false })`; `video.srcObject = stream`; `video.play()` con `.catch`.
- `alternarCamara(video)`: invierte `'environment'` ↔ `'user'` y reinicia (el `track.stop()` previo es obligatorio en iOS o da `NotReadableError`).
- `capturarFoto(video)` — **RN-02**:

  ```javascript
  function capturarFoto(video) {
    return new Promise(function (resolve, reject) {
      if (!video.videoWidth) { reject(new Error('La cámara aún no está lista.')); return; }
      const escala = Math.min(1, CONFIG.REGLAS.FOTO_ANCHO_MAX / video.videoWidth);
      const canvas = document.createElement('canvas');       // oculto: nunca se agrega a la página
      canvas.width = Math.round(video.videoWidth * escala);
      canvas.height = Math.round(video.videoHeight * escala);
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataURL = canvas.toDataURL('image/jpeg', CONFIG.REGLAS.FOTO_CALIDAD);
      detenerCamara(video);                                   // apagar el sensor inmediatamente
      resolve(dataURL);
    });
  }
  ```

- `detenerCamara(video)`: `stream.getTracks().forEach(t => t.stop())`, `video.srcObject = null`.
- Traducción de errores: `NotAllowedError` (permiso denegado), `NotFoundError` (no hay ese lente), `NotReadableError` (sensor ocupado), otro.

**Aceptación:** una foto de 4000 px queda en ≤ 800 px de ancho y en JPEG (revisa el prefijo `data:image/jpeg`); tras capturar, el indicador de cámara del navegador/teléfono se apaga; alternar lentes funciona en un teléfono real.

### T3.2 · `geo-helper.js` — `feat/geo-helper`

Parte del código de la práctica 6.3 y agrega lo específico de RN-03.

- `consultarEstadoPermisoGeo()` y `obtenerUbicacionActual(opciones)` como en la práctica (rechazo con `Error` que conserva `code` 1/2/3). Opciones por defecto: `enableHighAccuracy: true`, `timeout: 10000`, `maximumAge: 0` (la lectura debe ser **del momento** de la visita).
- `calcularDistanciaMetros` con Haversine:

  ```javascript
  function calcularDistanciaMetros(lat1, lon1, lat2, lon2) {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    const a = Math.pow(Math.sin(dLat / 2), 2) +
              Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.pow(Math.sin(dLon / 2), 2);
    return 2 * R * Math.asin(Math.sqrt(a));
  }
  ```

- `evaluarVisitaDomiciliaria(lectura, domicilio)` — **RN-03**:
  - `precisionValida = lectura.precisionMetros <= CONFIG.REGLAS.GEO_PRECISION_MAX_M` (50 m).
  - Si el domicilio no tiene coordenadas → `distanciaMetros: null`, `alerta: null` (no hay contra qué comparar).
  - `alerta = 'ubicacion_discrepante'` solo si `precisionValida && distancia > 200`.

**Aceptación:** dos puntos conocidos a ~1 km dan ~1000 m; una lectura con `accuracy` 80 m nunca genera alerta (D-02).

### T3.3 · Motor de sincronización — `feat/sync-motor`

`sync-helper.js` es **worker-safe**: se usa desde el SW (evento `sync`) y desde la ventana (fallback). Nada de `window` ni `document`.

1. **Envío con clasificación de errores** (lo usa también el Outbox de I2):

   ```javascript
   function enviar(url, cuerpo) {
     return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
                         body: JSON.stringify(cuerpo) })
       .catch(function () {
         const e = new Error('Sin conexión con el servidor.'); e.tipo = 'red'; throw e;
       })
       .then(function (r) {
         if (r.ok) return r.json();
         return r.json().catch(function () { return {}; }).then(function (cuerpoError) {
           const e = new Error((cuerpoError.error && cuerpoError.error.mensaje) || 'HTTP ' + r.status);
           e.status = r.status;
           e.tipo = (r.status >= 500 || r.status === 408 || r.status === 429) ? 'servidor' : 'rechazo';
           throw e;
         });
       });
   }
   ```

2. `sincronizarOutbox()`:
   - **Candado** `sincronizando`: si ya hay una sincronización en curso en este contexto, no inicia otra.
   - Lee `DBHelper.obtenerPendientes()`.
   - **Órdenes** en paralelo con `Promise.all`. Cada promesa individual tiene su `.catch` que decide: `rechazo` → `marcarOrden(..., 'rechazado', motivo)`; `red/servidor` → se queda `pendiente`. Así un error no detiene a las demás.
   - **Movimientos** solo de órdenes ya sincronizadas, **agrupados por folio**: grupos en paralelo, pero dentro de un folio **en secuencia** (de lo contrario `reparado` podría llegar antes que `diagnostico` y la API lo rechazaría por transición inválida). Si uno de un folio queda pendiente, los siguientes de ese folio esperan al próximo intento.
   - Regresa el `resumen`. Si `resumen.pendientes > 0`, **rechaza** (con el resumen adjunto) para que el navegador reprograme el `sync`.

**Aceptación:** con 3 órdenes pendientes y la API respondiendo 422 a una, quedan 2 `sincronizado` y 1 `rechazado`; con la red caída la promesa rechaza y nada cambia; dos movimientos de la misma orden llegan en orden.

### T3.4 · Background Sync, `postMessage` y fallback — `feat/sync-background`

En `sw.js`, agregar al `importScripts` existente `'./js/helpers/db-helper.js'` y `'./js/helpers/sync-helper.js'`, verificar que estén en `APP_SHELL` y subir `VERSION`. Luego, en tu bloque:

```javascript
// === SYNC (Integrante 3) ===
self.addEventListener('sync', function (event) {
  if (event.tag !== CONFIG.SYNC_TAG) return;
  event.waitUntil(
    SyncHelper.sincronizarOutbox()
      .then(function (resumen) {
        return notificarClientes(CONFIG.MENSAJES_SW.SYNC_COMPLETADO, resumen);
      })
      .catch(function (error) {
        return notificarClientes(CONFIG.MENSAJES_SW.SYNC_FALLIDO, { mensaje: error.message })
          .then(function () { throw error; });   // relanzar = el navegador reintenta después
      })
  );
});

function notificarClientes(tipo, datos) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then(function (clientes) {
      clientes.forEach(function (cliente) {
        cliente.postMessage({ tipo: tipo, datos: datos, timestamp: Date.now() });
      });
    });
}
// === FIN SYNC ===
```

En `sync-cliente.js`:

- `programarSincronizacion()`: si hay `SyncManager`, `navigator.serviceWorker.ready.then(reg => reg.sync.register(CONFIG.SYNC_TAG))`. **Nunca rechaza** (atrapa y registra en consola): un fallo al registrar el `sync` no debe hacer creer al técnico que su orden no se guardó.
- `iniciar({ alSincronizar })` (se llama desde `app.js`):
  - Escucha `navigator.serviceWorker` → `message`: `SYNC_COMPLETADO` → `UI.toast('N órdenes sincronizadas', 'exito')` + `alSincronizar(resumen)`; `SYNC_FALLIDO` → toast de aviso.
  - **Degradación elegante:** `if (!('SyncManager' in window))` → `window.addEventListener('online', fallback)` y, si `navigator.onLine` al abrir, ejecutar `fallback()` una vez. `fallback()` = `SyncHelper.sincronizarOutbox()` + toast + `alSincronizar`.
  - Con `SyncManager`: al abrir, si hay pendientes, volver a llamar `programarSincronizacion()` (Chrome deja de reintentar tras algunos fallos; así los pendientes no se quedan atorados).

**Aceptación (prueba de la pestaña cerrada):** en Chrome, Offline → crear orden → DevTools → Background Services → Background Sync muestra `sync-techfix` registrado → cerrar la PWA → quitar Offline → al reabrir, la orden está `sincronizado`. En Safari (o Firefox) el mismo flujo funciona por el evento `online` / al abrir la app, y en Chrome **no** se ejecuta el fallback (revisa la consola: un solo envío por orden).

### T3.5 · Pasos de evidencia y ubicación — `feat/recepcion-pasos-hardware`

**`PasoEvidencia`** (paso 3 del asistente, RN-01 / RN-02):

1. Tarjeta de **pre-permiso** (sin tocar la cámara al montar): *"Tomaremos de 1 a 3 fotos del equipo (frente, reverso y detalle de daños) para dejar constancia de su estado físico al recibirlo. Esto protege al cliente y al taller ante reclamos por golpes o piezas faltantes. Las fotos se guardan en este teléfono y se envían solo al sistema del taller."* Botón **"Entendido, encender cámara"**.
2. `<video autoplay playsinline muted>` creado por el paso (los 3 atributos, o iOS abre el reproductor a pantalla completa).
3. Tres casillas: Frontal / Trasera / Detalle de daño. Capturar → miniatura → la cámara se apaga. Botones: alternar lente, apagar, eliminar foto.
4. No permite más de `FOTOS_MAX`. Llama `alCambiar(fotos)` en cada cambio.
5. `desmontar()` apaga la cámara siempre.
6. Si el permiso está denegado: explicar cómo reactivarlo en ajustes (no se puede volver a mostrar el diálogo desde JS).

**`PasoUbicacion`** (paso 4, solo si `tipoRecepcion === 'domicilio'`, RN-03):

1. Botón "Registrar ubicación de la visita" → `consultarEstadoPermisoGeo()`:
   - `granted` → leer directamente.
   - `prompt` → tarjeta de pre-permiso: *"Para comprobar la visita a domicilio registraremos una sola vez la ubicación de este teléfono y la compararemos con la dirección del cliente."* + botón **"Compartir ubicación"** que llama `obtenerUbicacionActual()` **directamente en el manejador del clic** (iOS ignora la petición si no nace de un toque).
   - `denied` → Plan B manual + instrucciones para reactivar.
2. Con la lectura: mostrar precisión ("Precisión GPS alta" < 30 m / "Ubicación aproximada") y la distancia al domicilio.
   - `accuracy > 50 m` → "Precisión insuficiente": botones **Reintentar** o **Captura manual** (D-02).
   - `alerta === 'ubicacion_discrepante'` → textarea **obligatoria** "Nota aclaratoria".
3. **Plan B manual** (error 1, 2, 3 o el técnico lo elige): calle, colonia, referencia → `metodo: 'manual'`. La app **nunca** se queda bloqueada.
4. Emite `alCambiar(geolocalizacionRecepcion)` con la estructura de [modelo-de-datos › OrdenServicio (outbox_ordenes)](../02-arquitectura/modelo-de-datos.md#ordenservicio-outbox_ordenes).

**Aceptación:** al cargar la página no aparece ningún diálogo nativo de permisos; en un teléfono, negar el GPS lleva al Plan B y la orden se puede terminar.

### T3.6 · Sincronización de movimientos y mensajes — `feat/sync-movimientos`

- Activar en `sincronizarOutbox()` la fase de movimientos (si en T3.3 la dejaste preparada) y probarla con T2.5 de I2.
- `SYNC_COMPLETADO` con resumen completo (órdenes y movimientos); el toast lo dice en lenguaje claro: *"Se sincronizaron 2 órdenes y 1 cambio de estatus. 1 orden fue rechazada: revisa la bandeja."*

### T3.7 · Pruebas en dispositivos

En teléfonos reales con la URL de GitHub Pages (Android y iPhone): sync con la app cerrada (Android), fallback al reabrir (iPhone), cámara trasera/frontal, `playsinline`, GPS en interior y exterior (anota los `accuracy`), Plan B por permiso denegado. Cualquier corrección va en `fix/...`.

---

## Errores típicos

- Ejecutar la sincronización en `online` **y** en `sync` en Chrome → cada orden se envía dos veces (condición de carrera). La condición `!('SyncManager' in window)` lo evita; la idempotencia por folio de la API es la segunda red de seguridad.
- No hacer `return` de la cadena dentro de `event.waitUntil(...)` → el navegador puede matar el SW a la mitad.
- Atrapar el error en el `sync` sin relanzarlo → el navegador cree que todo salió bien y **no reintenta**.
- Llamar a `renderizar...()` desde `sw.js` → `ReferenceError`: el SW no tiene DOM; para eso existe `postMessage`.
- Pedir `getUserMedia` o `getCurrentPosition` al cargar la página → el usuario bloquea por reflejo y ya no se puede volver a preguntar.

## Preparación para la defensa

| Pregunta probable | Qué señalar |
|---|---|
| "Explica la compresión con `<canvas>`" (literal en la actividad) | `capturarFoto`: escala = `min(1, 800 / videoWidth)`, `drawImage` al tamaño reducido, `toDataURL('image/jpeg', 0.7)`. Por qué: evitar desbordar la cuota offline con 3 fotos por orden. |
| "Prevención de condiciones de carrera entre `sync` y `online`" (literal) | `sync-cliente.js`: el `online` solo se registra sin `SyncManager`; candado `sincronizando`; idempotencia por `folioOrden` / `idMovimiento` en la API. |
| "Funcionamiento de `playsinline` en iOS" (literal) | El `<video>` de `paso-evidencia.js`: sin `playsinline`, WebKit secuestra el video en pantalla completa y tapa los botones. |
| ¿Qué pasa si quitas `throw error` del `sync`? | El navegador da la tarea por completada y no reintenta; los pendientes quedan esperando hasta que se reabra la app. |
| ¿Cómo se entera la pantalla de que el SW sincronizó? | `notificarClientes()` → `clients.matchAll()` → `postMessage`; del otro lado `navigator.serviceWorker.addEventListener('message')`. |
| ¿Por qué `track.stop()` antes de cambiar de cámara? | El SO no permite dos sensores abiertos; en iOS da `NotReadableError` o se congela. |
| ¿Por qué tu `accuracy` en la laptop es de cientos de metros? | Sin chip GPS: triangulación Wi-Fi o IP. Por eso RN-03 descarta lecturas > 50 m. |
| ¿Background Sync se ejecuta en un momento exacto? | No: el navegador decide cuándo hay conectividad estable. Por eso los datos viven en IndexedDB hasta confirmarse. |
| Modificación en vivo: "cambia la calidad a 0.5 y el ancho a 640 px" | `CONFIG.REGLAS.FOTO_CALIDAD` / `FOTO_ANCHO_MAX` + subir `VERSION` en `sw.js`. |
