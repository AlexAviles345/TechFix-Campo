# I3 · Práctica, dispositivos y defensa

[Ruta de estudio](./README.md) · [Checklist físico](../../06-calidad/pruebas-en-dispositivos.md)

## 1. Qué evidencia automatizada existe

Desde `server/`:

```bash
npm run check:async
npm run test:pwa
```

La [matriz de navegador](../../../server/test/browser/matriz-reglas.cjs) necesita Playwright Core externo al cliente y Chrome/Edge local. Sigue los comandos de la [matriz documentada](../../06-calidad/matriz-de-pruebas.md). No requiere modificar `.env` ni accede a MySQL productivo.

| Comprobación | Evidencia técnica | Límite |
|---|---|---|
| Prepermiso de cámara | Contador de llamadas antes de aceptar | Permiso y cámara simulados |
| Compresión | Video 1920 × 1080, canvas y JPEG 800 × 450 con calidad 0.7 | No acredita todas las cámaras físicas |
| Apagado | Pistas en `ended` | Falta observar el indicador del sistema móvil |
| Precisión, distancia y Plan B | GPS y denegación controlados | No mide señal del salón o del domicilio |
| Encolado offline | SW, Outbox e IndexedDB reales con servidores apagados | No acredita ejecución móvil con la app cerrada |

Para estudiar el motor de sync, recorre el código con los casos de la sección siguiente. Las suites de vistas con dobles no son una prueba integral de ese motor.

## 2. Casos que debes ensayar con API de prueba

| Caso | Resultado esperado y función |
|---|---|
| Orden pendiente con dos movimientos | Primero orden; luego movimientos en secuencia. `ejecutarSincronizacion`/`sincronizarGrupo`. |
| Orden rechazada | Movimientos rechazados sin POST, con motivo. `leerEstadoOrden`/`rechazarSinEnviar`. |
| Error reintentable en primer movimiento | Los siguientes de ese folio esperan. `sincronizarGrupo`. |
| Error de DB al marcar un éxito | Se conserva resultado pendiente; el reintento usa la misma identidad. `procesar`. |
| Dos llamadas simultáneas al motor en el mismo contexto | Comparten promesa. `sincronizacionEnCurso`. |
| No existe `SyncManager` | Respaldo al abrir y en `online`; no se promete envío con ventana cerrada. `iniciar`. |

Los fallos HTTP se controlan en una API de prueba, no desconectando servicios de producción. Para inspeccionar soporte y registro sin enviar registros nuevos:

```javascript
console.log('SyncManager disponible:', 'SyncManager' in window);
navigator.serviceWorker.ready.then(function (registro) {
  console.log('Registro preparado:', registro.scope);
});
```

## 3. Ensayo físico de cámara y GPS

En Android e iPhone con la URL HTTPS:

1. Comprobar que cargar la página no muestra solicitudes nativas de cámara/GPS.
2. Abrir evidencia, leer el prepermiso, aceptar y capturar. Revisar la pista de software y el indicador físico del sensor.
3. Alternar lentes y salir de la vista. Comprobar que no queda cámara activa y que una autorización tardía no deja hardware abierto.
4. Probar GPS en exterior e interior y anotar `accuracy`; no dar por alta una precisión solo por recibir coordenadas.
5. Denegar ubicación y terminar por calle/colonia. Probar también la nota obligatoria ante discrepancia válida.

Registrar dispositivo, navegador, fecha, versión publicada, resultado y observaciones en [pruebas en dispositivos](../../06-calidad/pruebas-en-dispositivos.md). No marcar una casilla física basándose únicamente en la matriz simulada.

## 4. Ensayo de sincronización con cierre

Preparar datos con red, crear una orden offline, comprobar su estado pendiente y cerrar la PWA. En un navegador con Background Sync, recuperar conectividad y comprobar la llegada al servidor **antes de reabrir**, si es posible desde otro dispositivo o la API de prueba. Después reabrir y comprobar el estado local.

Verla sincronizada solo después de reabrir no permite distinguir por sí solo si el envío ocurrió cerrada o durante la reapertura. Registrar la evidencia del momento de llegada fortalece la demostración.

En la rama sin Background Sync, demostrar el respaldo al reabrir o recuperar conexión con la ventana activa. No presentarlo como ejecución de `online` dentro de una aplicación totalmente cerrada.

## 5. Preguntas de defensa

| Pregunta | Qué debes señalar |
|---|---|
| ¿Para qué `event.waitUntil`? | Vincula la vida del evento con la promesa completa de sincronización. |
| ¿Por qué relanzar el error? | Para no declarar finalizado un evento que dejó pendientes. |
| ¿Cómo avisa el worker a la UI? | `clients.matchAll` → `postMessage` → listener de `SyncCliente` → callback de `app.js`. |
| ¿El candado cubre todos los contextos? | No; cubre una instancia del helper. El diseño y la idempotencia protegen reintentos. |
| ¿Por qué detener antes de alternar? | Se libera el stream anterior antes de pedir otro. `iniciarCamara`. |
| ¿Qué hace `playsinline`? | Es parte de la configuración de reproducción del video integrado; mostrar atributos y probar el comportamiento físico. |
| ¿Dónde comprimes y dónde guardas? | Canvas en helper; callback al asistente; IndexedDB mediante Outbox. |
| ¿50 m de precisión son 50 m al domicilio? | No; precisión y distancia son magnitudes distintas. `evaluarVisitaDomiciliaria`. |

## 6. Guion individual de 90 segundos

Explica prepermiso y captura en 25 segundos, GPS/Plan B en 20, orden de envíos y reintentos en 25, y worker/mensajes/respaldo en 20. Ten abiertos los helpers y el listener `sync`.

Como modificación local de práctica, localiza ancho/calidad de foto o límite de precisión en `CONFIG`. Explica su efecto y la necesidad de versionar el App Shell al publicar. Restaura siempre los valores originales de la actividad después del ensayo.
