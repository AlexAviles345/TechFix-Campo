# Integrante 2 · Ruta de estudio

[Índice del equipo](../README.md) · [Base común](../guia-comun.md) · [Tareas originales](../integrante-2-persistencia-y-outbox.md)

Tu responsabilidad es conservar datos locales consistentes y presentar su estado. El envío HTTP lo ejecuta I3; tu Outbox decide cómo conservar el resultado y qué registros deben esperar. Tus tareas son T2.1–T2.6.

## Orden recomendado

1. [IndexedDB y transacciones](./01-indexeddb-y-transacciones.md): esquema, eventos y operaciones de negocio.
2. [Outbox y bandeja](./02-outbox-y-bandeja.md): guardar, clasificar y presentar órdenes/movimientos.
3. [Pruebas y defensa](./03-pruebas-y-defensa.md): persistencia, atomicidad y protección de la recepción.

## Documentación de consulta

| Prioridad | Documento | Para qué |
|---|---|---|
| Primero | [Actividad original](../../actividad_Inicial.md) | Requisitos de persistencia, estados y RN-07 |
| Primero | [Modelo de datos](../../02-arquitectura/modelo-de-datos.md) | Stores, claves, índices y atributos |
| Primero | [Contratos](../../02-arquitectura/contratos-de-modulos.md) | `DBHelper`, `OutboxService`, `VistaBandeja` y llamadas a I3 |
| Primero | [README de entrega](../../../README.md) | Esquema y procedimiento de reinicio |
| Integración | [Arquitectura del cliente](../../02-arquitectura/arquitectura-cliente.md), [general](../../02-arquitectura/arquitectura-general.md) | Uso desde ventana y worker |
| Integración | [Decisiones](../../01-producto/decisiones-de-interpretacion.md) | D-01, D-06 y D-07: rechazos, cliente embebido y formatos |
| Integración | [Contrato API](../../03-api/contrato-api.md) | Éxito, errores e idempotencia que consume el Outbox |
| Evidencia | [Matriz](../../06-calidad/matriz-de-pruebas.md), [reinicio y dispositivos](../../06-calidad/pruebas-en-dispositivos.md) | Alcance real de los resultados |
| Entrega | [Guion de defensa](../../06-calidad/guion-de-defensa.md), [refactorización](../../04-proceso/guia-de-refactorizacion.md) | Presentación de stores y cambios de esquema |

## Archivos propios

| Código | Qué debes poder explicar |
|---|---|
| [db-helper.js](../../../client/js/helpers/db-helper.js) | Toda la API pública, apertura, esquema, transacciones y RN-07 |
| [outbox-service.js](../../../client/js/services/outbox-service.js) | Órdenes, movimientos, clasificación y consulta de bandeja |
| [vista-bandeja.js](../../../client/js/ui/vista-bandeja.js) | Lectura local, badges, motivos, contadores y consultas tardías |

## Dependencias que debes comprender

| Código ajeno | Qué consumes o debes reconocer |
|---|---|
| [config.js](../../../client/js/config.js) | `DB_NAME`, `DB_VERSION`, `STORES` |
| [sync-helper.js](../../../client/js/helpers/sync-helper.js) | `enviarOrden`/`enviarMovimiento`; errores con `tipo` |
| [sync-cliente.js](../../../client/js/services/sync-cliente.js) | Programar un reintento sin confundirlo con guardar |
| [api-client.js](../../../client/js/services/api-client.js) | Hidratación que llena catálogo, clientes y entregas |
| [vista-recepcion.js](../../../client/js/ui/vista-recepcion.js), [orden.js](../../../client/js/domain/orden.js) | Orden validada con folio que recibes |
| [vista-orden.js](../../../client/js/ui/vista-orden.js), [estatus.js](../../../client/js/domain/estatus.js) | Validación de transiciones y UUID estable de un movimiento |
| [app.js](../../../client/js/app.js), [router.js](../../../client/js/ui/router.js), [UI](../../../client/js/ui/ui-helpers.js) | Refresco de bandeja, montaje/desmontaje y presentación |
| [sw.js](../../../client/sw.js) | Usa tu helper también fuera de la ventana |

## Pruebas que debes consultar

- [pwa.catalogos.test.js](../../../server/test/pwa.catalogos.test.js): verifica las llamadas de hidratación con dobles de DBHelper.
- [pwa.recepcion.test.js](../../../server/test/pwa.recepcion.test.js): reintentos del guardado y conservación del folio con Outbox simulado.
- [pwa.orden.test.js](../../../server/test/pwa.orden.test.js): importación y movimientos concurrentes con almacenamiento simulado.
- [matriz-reglas.cjs](../../../server/test/browser/matriz-reglas.cjs): IndexedDB/Outbox reales en navegador, RN-07 y persistencia tras cierre total.
- [Evidencia de persistencia](../../06-calidad/evidencias/matriz-promesas-persistencia-2026-12-06.json): registros conservados y condiciones de prueba.

No hay que presentar los dobles de DBHelper de las pruebas de vistas como una prueba real de sus transacciones. La atomicidad se explica desde el helper y se verifica con un ensayo específico en una base de prueba.
