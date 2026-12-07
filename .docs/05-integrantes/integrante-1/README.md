# Integrante 1 · Ruta de estudio

[Índice del equipo](../README.md) · [Base común](../guia-comun.md) · [Tareas originales](../integrante-1-app-shell-y-cache.md)

Tu módulo hace que la aplicación abra, se instale, navegue y consulte datos sin conexión. Las tareas asignadas son T0.2 y T1.1–T1.6. La administración de la API que también realiza Alex es una responsabilidad adicional.

## Orden recomendado

1. [Shell, instalación y navegación](./01-shell-instalacion-y-navegacion.md), con `index.html`, manifest y `app.js` abiertos.
2. [Service Worker, caché y API](./02-service-worker-cache-y-api.md), siguiendo las funciones de `sw.js`.
3. [Pruebas y defensa](./03-pruebas-y-defensa.md), ejecutando las consultas y localizando las respuestas en código.

## Documentación que debes consultar

| Prioridad | Documento | Para qué |
|---|---|---|
| Primero | [Actividad original](../../actividad_Inicial.md) | Restricciones y requisitos de instalación/caché |
| Primero | [Arquitectura del cliente](../../02-arquitectura/arquitectura-cliente.md) | Módulos, scripts y vistas |
| Primero | [Service Worker y caché](../../02-arquitectura/service-worker-y-cache.md) | Estrategias y ciclo de vida |
| Primero | [Contratos](../../02-arquitectura/contratos-de-modulos.md) | `CONFIG`, `UI`, `Router`, `ApiClient` |
| Primero | [README de entrega](../../../README.md) | Explicación pública de TTL, FIFO y versionado |
| Integración | [Modelo de datos](../../02-arquitectura/modelo-de-datos.md) | Qué copia la hidratación a IndexedDB |
| Integración | [Decisiones](../../01-producto/decisiones-de-interpretacion.md) | D-08: copia vencida cuando falla la renovación |
| Evidencia | [Auditoría](../../06-calidad/auditoria-pwa.md), [matriz](../../06-calidad/matriz-de-pruebas.md), [pruebas físicas](../../06-calidad/pruebas-en-dispositivos.md) | Qué se comprobó y qué queda pendiente |
| Entrega | [Guion](../../06-calidad/guion-de-defensa.md), [flujo de ramas](../../04-proceso/flujo-de-ramas.md), [PRs](../../04-proceso/commits-y-pull-requests.md) | Demostración y publicación |

## Código propio que debes dominar

| Archivo | Qué tienes que localizar |
|---|---|
| [index.html](../../../client/index.html) | Estructura fija, enlaces relativos, accesibilidad y scripts |
| [manifest.json](../../../client/manifest.json) | Identidad, alcance, apertura e iconos |
| [icon-192.png](../../../client/icons/icon-192.png), [icon-512.png](../../../client/icons/icon-512.png) | Tamaños exactos e integración con manifest/HTML |
| [base.css](../../../client/css/base.css), [layout.css](../../../client/css/layout.css), [componentes.css](../../../client/css/componentes.css) | Variables, distribución responsiva y componentes |
| [config.js](../../../client/js/config.js) | API local/producción, TTL y límite de historial |
| [app.js](../../../client/js/app.js) | Arranque, instalación, red, SW y coordinación |
| [router.js](../../../client/js/ui/router.js) | Coincidencia de rutas, parámetros y ciclo de las vistas |
| [ui-helpers.js](../../../client/js/ui/ui-helpers.js) | Toasts, carga, moneda y fecha |
| [sw.js](../../../client/sw.js) | Precaché, activación, router GET, TTL y FIFO; el bloque `sync` es de I3 |
| [api-client.js](../../../client/js/services/api-client.js) | GET, validación de respuestas e hidratación |
| [deploy-pages.yml](../../../.github/workflows/deploy-pages.yml) | Publicación de `client/` desde `main` |
| [verificar-pr.yml](../../../.github/workflows/verificar-pr.yml), [verificar-asincronia.js](../../../server/scripts/verificar-asincronia.js) | Restricción automática en PRs |
| [Plantilla de PR](../../../.github/pull_request_template.md) | Evidencia y checklist de cada entrega |

## Dependencias que debes entender

No necesitas defender todo su interior, pero sí reconocer las llamadas:

- [DBHelper](../../../client/js/helpers/db-helper.js): `reemplazarTodos`, `guardar` y `guardarEntregasServidor` que consume la hidratación.
- [SyncCliente](../../../client/js/services/sync-cliente.js): `iniciar` y el callback que refresca las vistas desde `app.js`.
- Las vistas de [recepción](../../../client/js/ui/vista-recepcion.js), [bandeja](../../../client/js/ui/vista-bandeja.js), [detalle](../../../client/js/ui/vista-orden.js) y [taller](../../../client/js/ui/vista-taller.js): contrato `montar`/`desmontar` usado por el router.
- [Contrato HTTP](../../03-api/contrato-api.md): endpoints GET, formato de respuesta y origen configurado.

## Pruebas de referencia

[pwa.catalogos.test.js](../../../server/test/pwa.catalogos.test.js) verifica TTL, timestamp, errores e hidratación. [pwa.historial.test.js](../../../server/test/pwa.historial.test.js) verifica Network First, FIFO, concurrencia y cuota. Están en `server/test/`, pero ejercitan el cliente.

## Si también estudias tu papel de administrador

Consulta [arquitectura del servidor](../../03-api/arquitectura-servidor.md), [contrato API](../../03-api/contrato-api.md), [despliegue](../../03-api/despliegue-ec2-jenkins-nginx.md), [server/README.md](../../../server/README.md), [Jenkinsfile](../../../server/Jenkinsfile), [Compose](../../../server/docker-compose.yml) y [Dockerfile](../../../server/Dockerfile). Entiende cómo se suministra la configuración sin copiar contraseñas en documentos o diapositivas. Esto complementa tu módulo de PWA.
