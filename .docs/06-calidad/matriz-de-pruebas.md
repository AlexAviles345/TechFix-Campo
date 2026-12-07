# Matriz de pruebas

## Pruebas automáticas de catálogos (T1.4)

Desde `server/`, ejecutar `npm run test:pwa` para catálogos y `npm test` para el contrato HTTP. `test/pwa.catalogos.test.js` usa el ejecutor nativo de Node y carga los módulos reales de `../client/` en un contexto aislado, sin dependencias adicionales en la PWA. Se ejecuta desde el repositorio completo; las pruebas HTTP de Jenkins siguen siendo independientes de `client/`. Comprueba los límites de TTL, renovación y timestamp, fallback vencido, respuesta 503 sin copia, cuota agotada, enrutamiento, errores de API e hidratación sin modificar el Outbox. Estas pruebas usan dobles de Cache API e IndexedDB; las pruebas de navegador de abajo siguen siendo necesarias.

Para verificar en DevTools: abrir la PWA con red, esperar al SW activo y ejecutar `ApiClient.hidratarCatalogosLocales().then(console.log).catch(console.error)`. Revisar `techfix-datos-v1` (catálogo, clientes y técnicos, con `x-sw-timestamp`) e IndexedDB (`catalogo_servicios`, `clientes_frecuentes` y entregas en `bitacora_taller`). Activar Offline y consultar `ApiClient.obtenerCatalogoServicios()`; debe recuperar la copia, y una recarga debe conservar los registros locales. Una consulta de historial nueva, con filtros distintos o expulsada por FIFO, puede causar un aviso de actualización incompleta sin borrar los datos locales.

## Pruebas automáticas de historial (T1.5)

`npm run test:pwa` también ejecuta `test/pwa.historial.test.js`. Cubre prioridad de red, fallback exacto, respuestas 503, aislamiento de contenedores, 30 consultas simultáneas con límite de 25, limpieza recursiva, inserciones renovadas frente a lecturas offline, límite compartido por listas y detalles, fallos de cuota/almacenamiento, errores HTTP y rutas/métodos excluidos.

En DevTools, con el SW activo, ejecutar 30 consultas distintas a `ApiClient.obtenerHistorialOrdenes({ numeroSerie: 'PRUEBA-' + indice })`, esperar a que terminen y revisar las llaves de `techfix-historial-v1`: deben quedar 25. Activar Offline y repetir una URL conservada: recupera su copia. Una URL nueva o expulsada debe rechazar con HTTP 503 y un mensaje legible. Repetir con `ApiClient.obtenerOrden(folio)` para verificar que el detalle comparte el mismo límite.

## Matriz de pruebas por regla de negocio

`npm run test:pwa` desde `server/` también ejecuta `test/pwa.negocio.test.js`: evidencia, GPS y Plan B, precisión y rangos válidos, garantía de menos de 30 días sin aceptar entregas futuras, validación integral de órdenes, cotización, transiciones secuenciales, liquidación/prueba funcional y bloqueo de recepción sincronizada. Usa los módulos reales del dominio sin DOM ni dependencias adicionales.

Responsable de ejecutarla: Integrante 4 (T4.7). Cada fila se prueba **offline** salvo que diga lo contrario. Marca ✅/❌ y la fecha.

**Ejecución técnica de T4.7 (2026-12-06): 21/21 ✅ con hardware simulado.** Se recorrió la matriz completa con la UI real automatizada en Chromium/Edge. La repetición independiente queda registrada en el [reporte JSON por caso](./evidencias/matriz-reglas-2026-12-06.json), que identifica revisión de código, hashes, navegador y condición offline. El entorno de prueba:

- API Express con repositorios en memoria.
- Service Worker, IndexedDB y Outbox reales.
- Cámara sintética Y4M de 1920×1080, usando `getUserMedia`, video y canvas reales.
- GPS simulado; el permiso negado se forzó con DevTools Protocol.

Primero se hidrataron los catálogos y se sincronizó una orden con red. Después se apagaron la API y el servidor estático y se activó Offline, así que todo lo de la tabla corrió sin conexión. Las recepciones quedaron `pendiente` y los cambios de estatus se guardaron como movimientos `pendiente`.

Resultados:

- **P-01** falló en la primera corrida. El bloqueo funcionaba, pero el motivo decía "Captura de 1 a 3 fotos…". Se corrigió en `ReglasNegocio.validarEvidencia` y se agregó su prueba en `pwa.negocio.test.js`.
- **P-02:** al llegar a 3 fotos, el botón de captura no se deshabilita; desaparece. El resultado es el mismo: no se puede tomar una 4.ª foto.

No sustituye las pruebas en Android/iOS físicos (T3.7). En P-05 se comprueba que las pistas terminan; el indicador físico del sistema todavía debe observarse en dispositivos reales.

### Repetir la matriz automatizada

El [ejecutor opcional](../../server/test/browser/matriz-reglas.cjs) usa Playwright Core instalado fuera del cliente y un Chrome/Edge local. No agrega dependencias a `client/` ni a las pruebas predeterminadas de Jenkins. Se verificó con Playwright Core 1.65.2 y Edge 158.0.4370.61. No lee `.env` ni accede a MySQL: crea API y servidor estático locales en puertos efímeros, prepara datos en memoria y apaga ambos antes de **cada** caso P-01…P-21. Cada resultado aprobado comprueba `navigator.onLine === false` y servidores apagados.

Ejemplo en PowerShell, desde `server/`:

```powershell
$herramientasQa = Join-Path $env:TEMP 'techfix-qa'
npm.cmd install --prefix $herramientasQa --no-package-lock --no-audit --no-fund playwright-core@1.65.2
$env:PLAYWRIGHT_CORE_PATH = Join-Path $herramientasQa 'node_modules/playwright-core'
$env:CHROME_PATH = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
npm.cmd run test:matriz -- ../.docs/06-calidad/evidencias/matriz-reglas-2026-12-06.json
```

La ruta del navegador se puede cambiar a Chrome. El ejecutor crea un perfil aislado y un video sintético temporal; las órdenes y el servicio de prueba de $1,500 solo viven en ese entorno. El reporte guarda resultados y metadatos, sin fotografías ni datos personales. Si falla un caso, termina con error y el reporte no se marca completo.

| ID | Regla | Escenario | Resultado esperado | Resultado (T4.7) |
|---|---|---|---|---|
| P-01 | RN-01 | Confirmar sin fotos | Bloqueado: "Se requiere al menos 1 fotografía" | ✅ 2026-12-06 · Mensaje corregido en este PR (antes: "Captura de 1 a 3 fotos…") |
| P-02 | RN-01 | Intentar una 4.ª foto | La captura adicional queda indisponible al llegar a 3 | ✅ 2026-12-06 · Con 3 fotos el control de captura desaparece (no se puede tomar una 4.ª) |
| P-03 | RN-01 | Abrir el paso de evidencia | Aparece la tarjeta de pre-permiso; **no** aparece el diálogo nativo hasta aceptar | ✅ 2026-12-06 · `getUserMedia` no se llama hasta aceptar |
| P-04 | RN-02 | Capturar con cámara de alta resolución | En IndexedDB la foto empieza con `data:image/jpeg` y mide ≤ 800 px de ancho | ✅ 2026-12-06 · Sensor 1920 px → JPEG de 800×450 |
| P-05 | RN-02 | Capturar una foto | La captura detiene las pistas de cámara; comprobar además el indicador físico en T3.7 | ✅ técnico 2026-12-06 · Todas las pistas quedan `ended`; indicador físico pendiente en dispositivos |
| P-06 | RN-03 | Domicilio, GPS con `accuracy ≤ 50` y a < 200 m | Sin alerta | ✅ 2026-12-06 · ~56 m con ±10 m |
| P-07 | RN-03 | Domicilio, GPS con `accuracy ≤ 50` y a > 200 m | Alerta `ubicacion_discrepante`; no deja avanzar sin nota | ✅ 2026-12-06 · ~1.1 km; con nota avanza y se guarda la alerta |
| P-08 | RN-03 | `accuracy > 50` (prueba en interior o laptop) | Ofrece reintentar o Plan B; no marca discrepancia | ✅ 2026-12-06 · ±80 m: Reintentar / Captura manual |
| P-09 | RN-03 | Negar el permiso de ubicación | Plan B manual (calle/colonia); la orden se termina | ✅ 2026-12-06 · Orden guardada `pendiente` con método `manual` |
| P-10 | RN-03 | Recepción en `taller` | El paso de ubicación no aparece | ✅ 2026-12-06 · 5 pasos; del 3 pasa a Cotización |
| P-11 | RN-04 | Serie entregada hace 10 días | `esGarantia: true`, mano de obra $0.00, aviso con folio origen | ✅ 2026-12-06 |
| P-12 | RN-04 | Serie entregada hace 31 días | Sin garantía | ✅ 2026-12-06 |
| P-13 | RN-05 | Total $1,500.00 | No exige anticipo | ✅ 2026-12-06 · Con un servicio de prueba de $1,500.00 (la semilla no suma 1500) |
| P-14 | RN-05 | Total $1,650.00 y anticipo $400 | Bloqueado; mínimo sugerido $495.00 | ✅ 2026-12-06 |
| P-15 | RN-05 | Garantía con refacciones que mantienen el total por encima de $1,500 | No exige anticipo | ✅ 2026-12-06 · SSD + batería: total $2,000, mano de obra $0.00 y anticipo no obligatorio |
| P-16 | RN-05 | Intentar editar una tarifa | No hay control para hacerlo | ✅ 2026-12-06 · Tarifas/totales de solo lectura; buscador y anticipo editables cuando corresponden |
| P-17 | RN-06 | Entregar con saldo pendiente | Bloqueado con motivo | ✅ 2026-12-06 · "Falta liquidar $155.00" |
| P-18 | RN-06 | Entregar sin marcar prueba funcional | Bloqueado con motivo | ✅ 2026-12-06 |
| P-19 | RN-06 | `recibido → reparado` | Bloqueado (no se saltan estatus) | ✅ 2026-12-06 · Solo se ofrece el siguiente estatus |
| P-20 | RN-07 | Orden sincronizada | Datos de recepción en solo lectura; `DBHelper.actualizarOrden` sobre la serie rechaza con `RN-07` (probar en consola) | ✅ 2026-12-06 · `actualizarOrden` rechaza con `RN-07` |
| P-21 | RN-07 | Cambiar estatus de una orden sincronizada offline | Movimiento nuevo `pendiente`; recepción intacta y estatus operativo actualizado | ✅ 2026-12-06 · La orden sigue `sincronizado` con fotos, serie, cliente y coordenadas intactos |

## Promesas explícitas, folio y persistencia tras reinicio

Verificación del 2026-12-06 para completar la documentación de T2.6 y la revisión del enunciado original:

- `npm test`: 21 pruebas HTTP aprobadas.
- `npm run test:pwa`: 65 pruebas aprobadas, incluidas las regresiones de generación del folio. El resumen usa `Orden.preparar()` sin folio; `Orden.crear()` valida antes de generar uno. Una recepción inválida no consume un folio y un fallo de guardado conserva la misma identidad para reintentar.
- `npm run check:async`: cliente, API, pruebas y scripts pasan la prohibición de las palabras reservadas, incluyendo extensiones `.js`, `.cjs` y `.mjs`. GitHub Actions ejecuta el mismo verificador.
- Matriz en navegador: 21/21 escenarios aprobados usando promesas explícitas, sin modificar los criterios de las reglas.

El [reporte de esta ejecución](./evidencias/matriz-promesas-persistencia-2026-12-06.json) incluye los resultados y hashes de los archivos del cliente comprobados. El ejecutor ahora usa un perfil temporal persistente de Edge: después de la matriz, cierra totalmente el navegador y lo vuelve a abrir con ese mismo perfil y sin conexión, manteniendo apagados los servidores locales. Compara los registros completos de los cuatro stores antes y después, incluidas fotos, folios, estados y movimientos, y comprueba que la bandeja vuelva a mostrar una orden pendiente.

Resultado de persistencia: **8 servicios, 3 clientes, 4 órdenes y 5 registros de bitácora conservados**, sin errores JavaScript. Antes de comparar se retira el servicio sintético `MATRIZ-1500`, que solo se insertó en IndexedDB para P-13 y no pertenece al catálogo HTTP de la semilla. El cierre de navegador se prueba con datos sintéticos; no acredita hardware móvil ni Background Sync con la PWA cerrada en un teléfono.

Para repetir esta ejecución, usar las mismas variables de Playwright y navegador del ejemplo anterior y ejecutar desde `server/`:

```powershell
npm.cmd run test:matriz -- ../.docs/06-calidad/evidencias/matriz-promesas-persistencia-2026-12-06.json
```

El ejecutor intenta eliminar su perfil temporal al terminar. Si Windows impide borrar archivos por permisos, avisa con la ruta del perfil sin cambiar el resultado de las comprobaciones funcionales.

## Pruebas técnicas (DevTools)

### Regresiones del asistente (T4.3/T4.4, PR #55 y #56)

Desde `server/`, `npm run test:pwa` incluye catorce pruebas en
`test/pwa.recepcion.test.js` sobre la vista y los módulos de dominio reales.
Cubren fallo y reintento del historial de garantía, cambio de serie mientras se
consulta, consultas simultáneas, descarte con promesas pendientes, hidratación
inicial de clientes y conservación de fotos/ubicación al cambiar de vista.
La cotización cubre umbral exacto, mínimo y saldo del anticipo, garantía y tarifas
actualizadas. La confirmación cubre doble toque, bloqueo de edición, revisión
final de garantía, confirmación adicional si cambió el precio y reintento con
el mismo folio tras fallar IndexedDB, incluso después de cambiar de vista.
El DOM y los componentes de hardware se sustituyen en esas pruebas; no validan
el comportamiento de un teléfono físico.

En navegador Chromium/Edge se comprobaron además los pasos 1–4 y 6 con datos
semilla, cámara de prueba y GPS simulado: pre-permiso, captura JPEG y apagado,
nota por discrepancia, resumen, salto de ubicación para taller y recarga offline.
T4.4 añade el paso 5 y el envío con la API Express y repositorios en memoria,
IndexedDB y Outbox reales: respuesta 201, reintento idempotente 200 después de
fallo local, rechazo 422 y guardado pendiente sin conexión. Android/iOS físicos
quedan en las pruebas de dispositivos; no se usa MySQL de producción.

### Matriz técnica

T4.5 (PR #57) añade seis regresiones en `test/pwa.orden.test.js`, incluidas en
`npm run test:pwa`: orden remota sincronizada/RN-07, bloqueo de entrega RN-06,
guardado que termina en otra vista, reintento con UUID y datos originales,
conservación del formulario al refrescar e importación sin sobrescribir cambios
locales. La prueba de navegador usa API Express con repositorios en memoria e
IndexedDB/Outbox reales; comprueba también pagos en centavos, HTTP 201/200/422,
entrega offline, recarga y sincronización posterior. No reemplaza las pruebas
físicas Android/iOS ni modifica MySQL de producción.

T4.6 (PR #58) añade diez pruebas en `test/pwa.taller.test.js`: fechas y promedios,
agrupación de refacciones en centavos, códigos sin colisiones con `Object`, top
estable y no mutación, unión sin duplicados, fallos de ambas fuentes, actualización
tras sincronización, respuestas tardías y limpieza del listener `online`. En
navegador se comprueban además las barras y enlaces, texto del usuario, caché
offline con y sin historial, recuperación de red, botones secundarios y tamaños
360/1280 px. Los datos corresponden a la consulta indicada, no a todo el histórico
del servidor.

| ID | Qué | Cómo | Esperado |
|---|---|---|---|
| T-01 | App Shell offline | Network → Offline → recargar | La app carga completa |
| T-02 | Scope en Pages | Application → Service Workers | Scope `/TechFix-Campo/`, *activated and is running* |
| T-03 | Manifest | Application → Manifest | Sin advertencias; iconos 192 y 512 |
| T-04 | TTL | Cache Storage → `techfix-datos-v1` → cabeceras | `x-sw-timestamp` presente; con TTL vencido sale a la red |
| T-05 | FIFO | 30 consultas distintas al historial | `techfix-historial-v1` ≤ 25 entradas |
| T-06 | Actualización del SW | Subir `VERSION` y recargar | Contenedor viejo borrado; nueva versión activa |
| T-07 | Esquema | Application → IndexedDB | 4 stores con sus índices |
| T-08 | Transacción multi-store | Forzar fallo en el upsert del cliente | No queda la orden a medias |
| T-09 | Background Sync | Background Services → Background Sync → grabar | Aparece `sync-techfix` registrado y luego despachado |
| T-10 | Pestaña cerrada | Offline → orden → cerrar pestaña → Online → reabrir | `sincronizado` |
| T-11 | Sin duplicados | Network → filtrar `POST` durante la sincronización en Chrome | Un solo `POST` por orden |
| T-12 | Fallback | En Safari o Firefox: Offline → orden → Online | Se sincroniza por el evento `online` |
| T-13 | Rechazo | Hacer que la API responda 422 (p. ej. anticipo alterado en consola) | `rechazado` con motivo en la bandeja |
| T-14 | Restricción de la actividad | `grep -rnE "\basync\b\|\bawait\b" client/` | Sin resultados |
