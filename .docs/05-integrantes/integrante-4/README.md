# Integrante 4 · Ruta de estudio

[Índice del equipo](../README.md) · [Base común](../guia-comun.md) · [Tareas originales](../integrante-4-negocio-y-taller.md)

Tu módulo reúne los componentes del equipo en el flujo de recepción y reparación. Tus tareas son T4.1–T4.7: reglas, cotización, asistente, detalle, movimientos, panel y matriz.

## Orden recomendado

1. [Dominio y recepción](./01-dominio-y-recepcion.md): cálculos, garantía, borrador, folio y confirmación.
2. [Detalle, estatus y taller](./02-detalle-estatus-y-taller.md): movimientos, reintentos, métricas y fuentes de datos.
3. [Pruebas y defensa](./03-pruebas-y-defensa.md): límites de reglas, carreras y casos de la matriz.

## Documentación de consulta

| Prioridad | Documento | Qué buscar |
|---|---|---|
| Primero | [Actividad original](../../actividad_Inicial.md) | RN-01…RN-07 y métricas exigidas |
| Primero | [Modelo de datos](../../02-arquitectura/modelo-de-datos.md) | Cliente, equipo, orden, ubicación y movimiento |
| Primero | [Contratos](../../02-arquitectura/contratos-de-modulos.md) | Dominio, vistas y dependencias |
| Primero | [Decisiones](../../01-producto/decisiones-de-interpretacion.md) | D-03 garantía, D-04 prueba funcional, D-05 flujo, D-07 dinero/fechas y D-09 fotos |
| Integración | [Arquitectura del cliente](../../02-arquitectura/arquitectura-cliente.md), [contrato API](../../03-api/contrato-api.md) | Conexión con router, persistencia y validaciones del servidor |
| Evidencia | [Matriz](../../06-calidad/matriz-de-pruebas.md), [dispositivos](../../06-calidad/pruebas-en-dispositivos.md) | Casos P-01…P-21 y límites de la simulación |
| Entrega | [Guion de defensa](../../06-calidad/guion-de-defensa.md), [refactorización](../../04-proceso/guia-de-refactorizacion.md) | Demostración y cambios coordinados de reglas |

## Código propio que debes dominar

| Archivo | Responsabilidad |
|---|---|
| [cotizador.js](../../../client/js/domain/cotizador.js) | Precios, centavos, garantía, anticipo y saldo |
| [reglas-negocio.js](../../../client/js/domain/reglas-negocio.js) | Validadores, garantía, borrador y orden completa |
| [orden.js](../../../client/js/domain/orden.js) | Preparar datos, validar y asignar folio |
| [estatus.js](../../../client/js/domain/estatus.js) | Secuencia de reparación y bloqueo de entrega |
| [metricas.js](../../../client/js/domain/metricas.js) | Carga, refacciones, tiempos y recurrencias |
| [vista-recepcion.js](../../../client/js/ui/vista-recepcion.js) | Asistente, estado, consultas y confirmación |
| [vista-orden.js](../../../client/js/ui/vista-orden.js) | Detalle, formularios, movimientos e identidad de reintentos |
| [vista-taller.js](../../../client/js/ui/vista-taller.js) | Combinación de datos, avisos, indicadores e historial |

## Dependencias de los otros integrantes

- I1: [CONFIG](../../../client/js/config.js), [UI](../../../client/js/ui/ui-helpers.js), [Router](../../../client/js/ui/router.js), [ApiClient](../../../client/js/services/api-client.js) y las estrategias de [sw.js](../../../client/sw.js).
- I2: [DBHelper](../../../client/js/helpers/db-helper.js) y [OutboxService](../../../client/js/services/outbox-service.js), sobre todo lecturas por serie/folio, importación remota y registro de movimientos.
- I3: [PasoEvidencia](../../../client/js/ui/paso-evidencia.js) y [PasoUbicacion](../../../client/js/ui/paso-ubicacion.js), con sus callbacks `alCambiar` y desmontaje.
- [app.js](../../../client/js/app.js): registra tus vistas y las refresca después de sincronizar.

## Pruebas que debes consultar

| Archivo | Qué ejercita |
|---|---|
| [pwa.negocio.test.js](../../../server/test/pwa.negocio.test.js) | Reglas, límites, folio y transiciones |
| [pwa.recepcion.test.js](../../../server/test/pwa.recepcion.test.js) | Garantía, catálogo, confirmación, carreras y reintentos |
| [pwa.orden.test.js](../../../server/test/pwa.orden.test.js) | Detalle, entrega, movimiento estable e importación concurrente |
| [pwa.taller.test.js](../../../server/test/pwa.taller.test.js) | Métricas, fuentes fallidas, unión por folio y refresco |
| [contexto-recepcion.js](../../../server/test/support/contexto-recepcion.js), [contexto-orden.js](../../../server/test/support/contexto-orden.js) | Dobles que permiten controlar estados de las vistas |
| [matriz-reglas.cjs](../../../server/test/browser/matriz-reglas.cjs) | Flujo integrado de reglas con navegador y hardware simulado |

La API revalida los datos recibidos; para entender desacuerdos consulta el contrato y, con el administrador, [ordenes.service.js](../../../server/src/modules/ordenes/ordenes.service.js). Cambiar una regla en el teléfono no cambia automáticamente su validación en servidor.
