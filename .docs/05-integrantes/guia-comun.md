# Base común para explicar TechFix Campo

[Volver al índice](./README.md)

## 1. Qué problema resuelve cada capa

TechFix permite recibir equipos sin conexión, conservar evidencia y enviar los registros cuando sea posible. La interfaz, el almacenamiento y el envío son responsabilidades distintas.

| Capa | Pregunta que responde | Código de referencia |
|---|---|---|
| Arranque e interfaz compartida · I1 | ¿Cómo abre, se instala y navega la aplicación? | [app.js](../../client/js/app.js), [router.js](../../client/js/ui/router.js) |
| Cache API · I1 | ¿Qué recursos y respuestas HTTP puedo reutilizar sin red? | [sw.js](../../client/sw.js) |
| IndexedDB y Outbox · I2 | ¿Dónde queda una recepción y cómo se conserva su estado? | [db-helper.js](../../client/js/helpers/db-helper.js), [outbox-service.js](../../client/js/services/outbox-service.js) |
| Hardware y sincronización · I3 | ¿Cómo capturo evidencia y envío los pendientes? | [camera-helper.js](../../client/js/helpers/camera-helper.js), [geo-helper.js](../../client/js/helpers/geo-helper.js), [sync-helper.js](../../client/js/helpers/sync-helper.js) |
| Reglas y vistas de negocio · I4 | ¿Qué recepción es válida y qué operaciones puede hacer el taller? | [reglas-negocio.js](../../client/js/domain/reglas-negocio.js), [vista-recepcion.js](../../client/js/ui/vista-recepcion.js) |

Los enlaces de código de esta guía parten de `.docs/05-integrantes/`. En las carpetas de cada integrante encontrarás un inventario más completo.

## 2. Dos contextos de ejecución

La ventana tiene DOM: `document`, botones, formularios y videos. El Service Worker atiende eventos, no tiene DOM y puede trabajar sin una ventana abierta cuando el navegador lo permite.

`config.js`, `db-helper.js` y `sync-helper.js` se usan también en el worker. Por eso no dependen de `window` ni de `document`. `sw.js` los carga con `importScripts`; `index.html` carga los módulos de ventana mediante scripts clásicos.

Una variable en el worker no es la misma variable en la ventana. Un candado en memoria protege su contexto; la idempotencia del servidor protege frente a reintentos que crucen contextos o reinicios.

## 3. El patrón de módulo y las promesas

Los módulos suelen ser funciones ejecutadas inmediatamente que devuelven un objeto público. Sus variables internas conservan estado sin exponerse directamente. Los contratos indican qué métodos pueden llamar los demás integrantes.

Una promesa representa un resultado futuro, no el dato ya disponible:

```javascript
DBHelper.obtenerTodos(CONFIG.STORES.ORDENES)
  .then(function (ordenes) {
    console.log('Órdenes locales:', ordenes.length);
    return ordenes.filter(function (orden) { return orden.estatusSync === 'pendiente'; });
  })
  .then(function (pendientes) { console.table(pendientes); })
  .catch(function (error) { console.error(error.message); });
```

- `new Promise` adapta APIs de eventos/callbacks, como IndexedDB o geolocalización.
- `.then` transforma un resultado o devuelve la siguiente operación. **Devolver la promesa** permite que quien llama espere su finalización.
- `.catch` atiende rechazos anteriores; su posición define qué fallos intercepta.
- `.finally` libera bloqueos o indicadores tanto si hubo éxito como error.
- `Promise.all` espera operaciones independientes; el envío de movimientos de una misma orden usa una secuencia para conservar su orden.
- `Promise.race` aparece en el registro de sincronización para limitar la espera de la pantalla sin cancelar el registro que sigue en curso.

El verificador de [promesas explícitas](../../server/scripts/verificar-asincronia.js) recorre cliente, API, pruebas y scripts. No se deben introducir las palabras reservadas prohibidas en el código JavaScript.

## 4. Cache API e IndexedDB no guardan lo mismo

| Almacenamiento | Guarda | Ejemplo | Qué no demuestra |
|---|---|---|---|
| Cache API | Pares petición/respuesta HTTP | HTML, JS o respuesta de catálogo | Que una orden ya esté registrada en el servidor |
| IndexedDB | Objetos consultables por clave e índice | Orden con fotos y movimiento pendiente | Que haya conectividad o un envío confirmado |
| MySQL en la API | Datos aceptados por el servidor | Orden sincronizada | Que este teléfono ya tenga una copia local |

El catálogo está en dos lugares con propósitos distintos: el SW conserva la respuesta HTTP y `ApiClient.hidratarCatalogosLocales()` copia objetos a IndexedDB para consultarlos offline. Los técnicos permanecen en Cache API. El asistente mantiene un borrador en memoria; todavía no es una orden durable.

## 5. Recorrido de una recepción

```mermaid
flowchart TD
  A[App Shell e hidratación · I1] --> B[Asistente y reglas · I4]
  B --> C[Cámara y ubicación · I3]
  C --> D[Borrador validado y folio · I4]
  D --> E[Outbox: intento de envío · I2 e I3]
  E --> F[Orden y cliente en IndexedDB · I2]
  F --> G[Bandeja: pendiente, sincronizado o rechazado]
  G --> H[Reintento del SW o respaldo de ventana · I3]
  H --> I[Mensajes y refresco de vistas]
```

El orden real de `registrarOrden()` es **intentar enviar, clasificar el resultado y guardar localmente**. Sin red, el fallo del envío se convierte en `pendiente`. Un fallo de IndexedDB se propaga a la pantalla: no se anuncia que la orden quedó guardada.

El folio solo se asigna después de validar. Si falla el guardado, la vista conserva la misma orden para reintentar. Tras un reinicio completo se recuperan registros ya guardados; el borrador que solo existía en memoria no tiene esa garantía.

## 6. Dos estados diferentes

`estatusReparacion` responde dónde está el equipo: `recibido → diagnostico → reparado → entregado`. `estatusSync` responde si un registro fue aceptado: `pendiente`, `sincronizado` o `rechazado`.

Una orden puede seguir `sincronizado` mientras tiene un movimiento nuevo `pendiente`. Su recepción original permanece protegida y su estado operativo local puede estar más avanzado que el del servidor. Los movimientos se envían después de las órdenes y en secuencia dentro de cada folio.

## 7. Qué puede demostrar cada prueba

Desde la raíz del repo, entrar a `server/`. Si faltan dependencias, ejecutar `npm ci`. En PowerShell, usar `npm.cmd` si la política del equipo bloquea `npm.ps1`.

| Comando, desde `server/` | Alcance |
|---|---|
| `npm run check:async` | Restricción de promesas explícitas en el código propio |
| `npm test` | Contrato HTTP usando repositorios en memoria; no prueba MySQL real |
| `npm run test:pwa` | Módulos reales del cliente con dobles de APIs/DOM |
| `npm run test:matriz -- <ruta-reporte.json>` | Navegador real y almacenamiento real, con cámara/GPS simulados; requiere el entorno indicado en la matriz |

Los comandos y resultados están en la [matriz](../06-calidad/matriz-de-pruebas.md). La prueba de reinicio de escritorio conserva un perfil entre dos procesos de navegador. No acredita instalación móvil, sensores físicos ni sincronización en segundo plano con la app cerrada en un teléfono.

Para ejercicios que creen órdenes o cambien estados, usar una API de prueba y un perfil dedicado. Los ejemplos de consola de estas guías que solo consultan datos no envían órdenes. La demo presencial y las pruebas físicas se registran aparte.

## 8. Cómo preparar una explicación

Para cada función importante responde: **quién la llama, qué recibe, qué devuelve, qué ocurre si falla y quién continúa el flujo**. Después señala una prueba que respalde tu respuesta. Entender la integración no exige memorizar todos los archivos del equipo.

Los documentos de tareas incluyen pseudocódigo histórico. Si un ejemplo ya no coincide con el código integrado, consulta las guías de estudio, el contrato actualizado y la implementación. Las decisiones de interpretación se explican como decisiones del equipo, no como frases añadidas al enunciado original.
