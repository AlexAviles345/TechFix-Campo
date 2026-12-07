# Guías de estudio por integrante

Estas guías explican el código integrado, sus decisiones y cómo demostrarlo. Las guías de tareas originales se conservan en esta carpeta: sirven para consultar el reparto y los criterios de aceptación, mientras que los manuales de las subcarpetas siguen la implementación actual.

El [enunciado original](../actividad_Inicial.md) conserva su prioridad. Estas explicaciones no cambian los requisitos ni convierten una prueba simulada en una prueba física aprobada.

## Por dónde empezar

1. Leer la [guía común](./guia-comun.md): vocabulario, promesas, contextos y recorrido completo de una orden.
2. Abrir el índice de tu integrante y seguir su ruta de lectura.
3. Mantener abiertos el manual y los archivos de código enlazados. Buscar las funciones por nombre; los números de línea pueden cambiar.
4. Ejecutar los ejercicios de tu módulo y preparar las respuestas de defensa con el código a la vista.

| Integrante | Índice de estudio | Responsabilidad | Guía de tareas |
|---|---|---|---|
| 1 · AlexAviles345 | [Shell, instalación y caché](./integrante-1/README.md) | Arranque, navegación, instalación, Cache API y Pages | [T0.2, T1.1–T1.6](./integrante-1-app-shell-y-cache.md) |
| 2 · gust2050308 | [Persistencia y Outbox](./integrante-2/README.md) | IndexedDB, transacciones, protección de recepción y bandeja | [T2.1–T2.6](./integrante-2-persistencia-y-outbox.md) |
| 3 · TomyCodigoInsanoRamirez | [Sincronización y hardware](./integrante-3/README.md) | Envíos, Background Sync, mensajes, cámara y GPS | [T3.1–T3.7](./integrante-3-sync-y-hardware.md) |
| 4 · MijangosDev | [Negocio y taller](./integrante-4/README.md) | Cotización, reglas, recepción, detalle, estatus y métricas | [T4.1–T4.7](./integrante-4-negocio-y-taller.md) |

Cada carpeta contiene cuatro archivos: un mapa de lectura, dos explicaciones de código y una guía de pruebas y defensa. El mapa distingue los archivos propios de las dependencias que solo necesitas comprender para integrar tu parte.

## Documentos compartidos

| Documento | Para qué consultarlo |
|---|---|
| [Responsabilidades y dependencias](./responsabilidades-y-dependencias.md) | Reparto, revisiones entre integrantes y definición de terminado |
| [Contratos](../02-arquitectura/contratos-de-modulos.md) | Firmas públicas, entradas y resultados de los módulos |
| [Modelo de datos](../02-arquitectura/modelo-de-datos.md) | Nombres de campos, stores e índices |
| [Decisiones D-01…D-09](../01-producto/decisiones-de-interpretacion.md) | Qué se decidió ante huecos del enunciado; D-03 requiere confirmación del docente |
| [Plan de trabajo](../04-proceso/plan-de-trabajo.md) | Tareas, fases y dependencias históricas |
| [Guion de defensa](../06-calidad/guion-de-defensa.md) | Demostración de equipo y participación individual |
| [Matriz de pruebas](../06-calidad/matriz-de-pruebas.md) | Casos, comandos y evidencia técnica |
| [Pruebas físicas](../06-calidad/pruebas-en-dispositivos.md) | Qué falta comprobar en Android e iPhone reales |

## Cómo mantener estas guías

- Si cambia una función pública, actualizar el contrato y la explicación del integrante que la expone.
- Si cambia un flujo compartido, actualizar también la guía del consumidor. Por ejemplo, recepción consume persistencia y hardware.
- Conservar los documentos de evidencia históricos con su fecha; una medición antigua no describe automáticamente la versión actual.
- Un cambio solo en `.docs/` no modifica el App Shell y no necesita subir `VERSION`. Si se modifica un recurso de `client/` precargado, revisar el versionado de `sw.js`.
- La API pertenece al administrador. Para Alex, esa responsabilidad se estudia además del módulo 1, en la documentación de [API y despliegue](../03-api/arquitectura-servidor.md).
