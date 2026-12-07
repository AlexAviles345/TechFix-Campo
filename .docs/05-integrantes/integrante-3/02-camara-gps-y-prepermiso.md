# I3 · Captura de evidencia y ubicación

[Ruta de estudio](./README.md) · Anterior: [sync](./01-envios-y-sincronizacion.md) · Siguiente: [pruebas](./03-pruebas-y-defensa.md)

Los helpers encapsulan APIs del navegador; los pasos construyen la interfaz y deciden cuándo llamarlos. Montar un componente no debe encender la cámara ni obtener ubicación automáticamente.

## 1. Cámara: estado por video y solicitudes tardías

En [camera-helper.js](../../../client/js/helpers/camera-helper.js), `estados` es un `WeakMap` cuya clave es el video. Guarda modo (`environment` o `user`) y número de solicitud.

`iniciarCamara(video, modo)` primero detiene cualquier stream previo. Configura reproducción, solicita video sin audio y conecta el stream a `video.srcObject`. Si una llamada a `detenerCamara()` invalidó la solicitud mientras el usuario decidía el permiso, el stream tardío se apaga en vez de permanecer activo sin pantalla.

`alternarCamara()` elige el otro modo y reutiliza ese flujo. `detenerCamara()` incrementa la solicitud, ejecuta `track.stop()` para todas las pistas y quita el stream del video.

Los errores nativos se convierten en mensajes entendibles mediante `traducirError`: permiso, cámara inexistente, cámara ocupada y falta de soporte. La preferencia `facingMode` es una solicitud al navegador; el cambio físico de lente debe comprobarse en cada dispositivo.

## 2. Capturar y comprimir antes de guardar

`capturarFoto(video)` devuelve una promesa con una data URL JPEG. Si todavía no hay ancho de video, rechaza porque no existe un fotograma listo para capturar.

```text
escala = min(1, FOTO_ANCHO_MAX / videoWidth)
anchoCanvas = round(videoWidth × escala)
altoCanvas  = round(videoHeight × escala)
drawImage → toDataURL('image/jpeg', FOTO_CALIDAD)
```

Con un fotograma de 1920 × 1080 y límite de 800, la salida es 800 × 450. Una imagen de menos de 800 px de ancho no se amplía. El límite se refiere al ancho; se conserva la proporción, no se obliga a que ambas dimensiones sean 800.

El canvas se crea sin añadirlo al DOM. La codificación usa calidad `0.7` desde `CONFIG`. Esa calidad no garantiza un peso de archivo exacto. En `finally`, la captura detiene la cámara incluso si falla el procesamiento.

El helper no guarda en IndexedDB. Entrega el dato al componente y este al asistente; la orden completa se guarda a través de I2.

## 3. Cómo funciona el paso de evidencia

Abre [paso-evidencia.js](../../../client/js/ui/paso-evidencia.js). `montar()` crea el video con `autoplay`, `playsinline` y `muted`, recupera fotos previas y muestra el prepermiso antes de iniciar hardware.

El componente conserva `fotos`, `objetivo`, aceptación del prepermiso, callback y `generacion`. El orden del arreglo representa frontal, trasera y detalle de daño (D-09). Se permite repetir una casilla; para eliminar, el código permite quitar la última foto y así no desplazar accidentalmente el significado de las anteriores.

`capturar()` recibe el JPEG, verifica que la generación siga vigente, actualiza la casilla y ejecuta `alCambiar(fotos)`. Al alcanzar tres fotos, desaparece el control de captura adicional. `desmontar()` invalida promesas tardías y apaga la cámara.

El prepermiso explica el propósito. El permiso nativo lo solicita `getUserMedia` después de la acción del usuario; no son la misma pantalla ni dos permisos equivalentes.

## 4. GPS: de callbacks a promesa

En [geo-helper.js](../../../client/js/helpers/geo-helper.js), `consultarEstadoPermisoGeo()` consulta Permissions API. Si no existe o falla, devuelve `prompt` para que el componente muestre su prepermiso.

`obtenerUbicacionActual()` adapta `getCurrentPosition` con `new Promise`. Sus opciones por defecto piden precisión alta, plazo de 10 segundos y no reutilizar una lectura antigua. Devuelve nombres del modelo: `latitud`, `longitud`, `precisionMetros`, `timestamp`.

Los errores 1, 2 y 3 se traducen a permiso denegado, posición no disponible y tiempo agotado. No hay seguimiento continuo mediante `watchPosition`: se registra una lectura de la visita.

## 5. Distancia y precisión son datos distintos

`calcularDistanciaMetros()` aplica Haversine. `evaluarVisitaDomiciliaria()` compara precisión y coordenadas del domicilio. Con precisión válida y distancia **mayor** de 200 m marca `ubicacion_discrepante`. El cálculo se compara sin redondear; la UI redondea solo para mostrar.

Si no hay coordenadas de domicilio, la distancia queda `null`: no se inventa una dirección ni una alerta. Una lectura imprecisa no sirve para acusar discrepancia; se ofrece reintento o Plan B (D-02). Las validaciones finales del dominio añaden controles de tipo, rango y estructura antes de aceptar la recepción.

## 6. Cómo funciona el paso de ubicación

En [paso-ubicacion.js](../../../client/js/ui/paso-ubicacion.js), `montar()` muestra la acción inicial. Tras el clic, `consultarPermiso()` decide el camino:

| Estado | Rama de interfaz |
|---|---|
| `granted` | Intenta leer la posición |
| `prompt` o consulta no disponible | Muestra prepermiso y botón para compartir ubicación |
| `denied` | Muestra explicación y captura manual |

`leerUbicacion()` obtiene la lectura; `mostrarLectura()` presenta precisión y distancia. Si la precisión no alcanza, emite `null` y ofrece reintento/manual. Si hay discrepancia, crea nota obligatoria; el dominio impedirá avanzar si falta.

`mostrarPlanB()` pide calle y colonia, con referencia opcional. Emite una ubicación de `metodo: 'manual'` únicamente al completar los campos necesarios. El Plan B no inventa coordenadas GPS.

`generacion` cambia al desmontar o seleccionar manual. Una lectura que termine después no reemplaza lo capturado por el usuario. Igual que la cámara, se comunica mediante `alCambiar`; I4 conserva el resultado en el estado del asistente y lo valida.
