# Integrante 3 · Ruta de estudio

[Índice del equipo](../README.md) · [Base común](../guia-comun.md) · [Tareas originales](../integrante-3-sync-y-hardware.md)

Tu módulo conecta la PWA con cámara, ubicación y servidor, respetando permisos y continuidad offline. Tus tareas son T3.1–T3.7. Necesitas distinguir la ventana del worker y el envío de un registro de la programación de un reintento.

## Orden recomendado

1. [Envíos y sincronización](./01-envios-y-sincronizacion.md): flujo HTTP, pendientes, worker y respaldo.
2. [Cámara, GPS y prepermiso](./02-camara-gps-y-prepermiso.md): helpers, componentes y recursos activos.
3. [Pruebas y defensa](./03-pruebas-y-defensa.md): evidencia técnica, pruebas físicas y explicación individual.

## Documentación de consulta

| Prioridad | Documento | Qué buscar |
|---|---|---|
| Primero | [Actividad original](../../actividad_Inicial.md) | RN-01, RN-02, RN-03; sync y permisos |
| Primero | [Contratos](../../02-arquitectura/contratos-de-modulos.md) | `SyncHelper`, `SyncCliente`, `CameraHelper`, `GeoHelper`, pasos de hardware |
| Primero | [Modelo de datos](../../02-arquitectura/modelo-de-datos.md) | Campos de ubicación, fotos, órdenes y movimientos |
| Primero | [Contrato API](../../03-api/contrato-api.md) | POST, errores e idempotencia |
| Integración | [Arquitectura del cliente](../../02-arquitectura/arquitectura-cliente.md), [SW y caché](../../02-arquitectura/service-worker-y-cache.md) | Dos contextos y bloque compartido del SW |
| Integración | [Decisiones](../../01-producto/decisiones-de-interpretacion.md) | D-02, D-06, D-09: precisión, cliente y orden de fotos |
| Evidencia | [Matriz](../../06-calidad/matriz-de-pruebas.md), [dispositivos](../../06-calidad/pruebas-en-dispositivos.md) | Simulación frente a sensores reales |
| Entrega | [Guion de defensa](../../06-calidad/guion-de-defensa.md) | Captura, GPS, cierre y recuperación de conectividad |

## Código propio

| Archivo | Qué debes dominar |
|---|---|
| [sync-helper.js](../../../client/js/helpers/sync-helper.js) | POST, clasificación, normalización de recepción y procesamiento de pendientes |
| [sync-cliente.js](../../../client/js/services/sync-cliente.js) | Registro del sync, mensajes, respaldo y textos de resultado |
| [sw.js](../../../client/sw.js) | Bloque `sync`, `event.waitUntil`, `notificarClientes` e imports compartidos |
| [camera-helper.js](../../../client/js/helpers/camera-helper.js) | Stream, lentes, captura, canvas, errores y cancelación |
| [geo-helper.js](../../../client/js/helpers/geo-helper.js) | Promesa de lectura, permisos, distancia y evaluación |
| [paso-evidencia.js](../../../client/js/ui/paso-evidencia.js) | Prepermiso, video, casillas, callbacks y desmontaje |
| [paso-ubicacion.js](../../../client/js/ui/paso-ubicacion.js) | Estados del permiso, precisión, discrepancia y captura manual |

## Dependencias que debes comprender

- [config.js](../../../client/js/config.js): etiqueta de sync, mensajes y límites de cámara/GPS.
- [db-helper.js](../../../client/js/helpers/db-helper.js): obtener pendientes, consultar la orden y marcar resultados.
- [outbox-service.js](../../../client/js/services/outbox-service.js): productor de registros y consumidor del envío inmediato.
- [app.js](../../../client/js/app.js): inicia `SyncCliente` y refresca las vistas al recibir resultados.
- [vista-recepcion.js](../../../client/js/ui/vista-recepcion.js): monta los pasos y conserva sus datos mediante `alCambiar`.
- [reglas-negocio.js](../../../client/js/domain/reglas-negocio.js): valida nuevamente evidencia y ubicación antes del folio.

## Pruebas y soporte

Consulta [matriz-reglas.cjs](../../../server/test/browser/matriz-reglas.cjs), que usa cámara sintética, GPS controlado, SW/IndexedDB/Outbox reales y servidores locales de prueba. El [reporte](../../06-calidad/evidencias/matriz-promesas-persistencia-2026-12-06.json) documenta ese alcance.

[pwa.negocio.test.js](../../../server/test/pwa.negocio.test.js) prueba reglas sobre datos de evidencia/ubicación. [pwa.recepcion.test.js](../../../server/test/pwa.recepcion.test.js) usa pasos de hardware simulados. Ninguna de esas dos suites demuestra por sí sola funcionamiento del sensor físico o del Background Sync con la app cerrada. Esa evidencia se registra en la tabla de dispositivos.
