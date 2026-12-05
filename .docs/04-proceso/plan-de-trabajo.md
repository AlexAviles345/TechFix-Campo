# Plan de trabajo

El plan está ordenado por **dependencias**, no por fechas. Las duraciones son estimadas; ajústenlas a la fecha de entrega que dé el docente.

IDs de tarea: `T<integrante>.<n>` (por ejemplo `T3.4` = Integrante 3, tarea 4). `T0.x` son tareas de arranque. `A#` son fases de la API (administrador del repositorio).

## Resumen visual

```text
            FASE 0          FASE 1                FASE 2                       FASE 3               FASE 4
            Arranque        Fundaciones           Recepción offline            Taller               Estabilización
            (1-2 días)      (~1 semana)           (~1.5 semanas)               (~1 semana)          (3-4 días)
                                                                                                          
I1 Shell    T0.2 ────────▶  T1.1 → T1.2 → T1.3 ─▶ T1.4 (caché TTL) ──────────▶ T1.5 (Network First)  T1.6
I2 DB       T0.1            T2.1 → T2.2 ────────▶ T2.3 (outbox) → T2.4 ───────▶ T2.5 (movimientos)   T2.6
I3 Sync/HW  T0.1            T3.1 ║ T3.2 ────────▶ T3.3 → T3.4 ║ T3.5 ────────▶ T3.6 (sync mov.)     T3.7
I4 Negocio  T0.1            T4.1 → T4.2 ────────▶ T4.3 → T4.4 ────────────────▶ T4.5 → T4.6           T4.7
API (admin) T0.3 A0         A1 ─────────────────▶ A2 → A3 (deploy) ───────────▶ A4                   —
                                    │                              │                       │
                                    M1 (v0.1.0)                    M2 (v0.2.0)             M3 (v0.3.0)   Entrega v1.0.0
```

`→` = en orden · `║` = en paralelo.

## Fase 0 · Arranque (todos)

| ID | Responsable | Tarea | Rama |
|---|---|---|---|
| T0.1 | Todos | Leer `.docs/` completo. Configurar `git config user.email` con su correo de GitHub. Revisar y aceptar las [decisiones de interpretación](../01-producto/decisiones-de-interpretacion.md). | — |
| T0.2 | I1 | Workflow `deploy-pages.yml`, plantilla de PR, `client/js/config.js` inicial con todas las constantes de [contratos-de-modulos › CONFIG — js/config.js (I1, worker-safe)](../02-arquitectura/contratos-de-modulos.md#config--jsconfigjs-i1-worker-safe), `index.html` vacío con los `<script>` en orden. Activar Pages con *Source: GitHub Actions*. | `chore/deploy-pages-workflow` |
| T0.3 | Admin | A0: congelar contrato de API y subir `server/data/seed/*.json`. Elegir el subdominio de DuckDNS y comunicar a I1 la URL de producción de la API. Crear rama `develop`, protecciones de rama, etiquetas e Issues de todas las tareas. | `feat/api-estructura` |

**Salida de la fase:** todos pueden clonar, levantar `client/` en `localhost:8080` y ver el `index.html` vacío; `CONFIG` existe.

## Fase 1 · Fundaciones (trabajo en paralelo, casi sin dependencias)

Cada quien construye su base **aislada** y la prueba desde la consola de DevTools.

| ID | Resp. | Tarea | Depende de |
|---|---|---|---|
| T1.1 | I1 | App Shell: layout responsivo, CSS base, router por hash, `UI` (toasts), badge de red, registro del SW | T0.2 |
| T1.2 | I1 | `manifest.json`, iconos 192/512, `beforeinstallprompt`, guía iOS, `apple-touch-icon` | T1.1 |
| T1.3 | I1 | `sw.js`: precache del App Shell, `activate` con lista blanca, `fetch` Cache First + fallback de navegación | T1.1 |
| T2.1 | I2 | `db-helper.js`: `abrirDB` con los 4 stores e índices + operaciones genéricas | T0.2 |
| T2.2 | I2 | `db-helper.js`: operaciones de negocio (multi-store, guardia RN-07, pendientes, entregas por serie) | T2.1 |
| T3.1 | I3 | `camera-helper.js`: iniciar, alternar, capturar con canvas 800 px / JPEG 0.7, detener | T0.2 |
| T3.2 | I3 | `geo-helper.js`: permiso, lectura promisificada, Haversine, evaluación RN-03 | T0.2 |
| T4.1 | I4 | `cotizador.js` y `orden.js` (folio, construcción de orden) | T0.2 |
| T4.2 | I4 | `reglas-negocio.js` y `estatus.js` | T4.1 |
| A1 | Admin | `GET` de salud, catálogo, técnicos y clientes con CORS | T0.3 |

**Hito M1 → `v0.1.0`:** la app se instala desde GitHub Pages en Android y iOS y abre en Modo Avión mostrando el shell.

## Fase 2 · Recepción offline (integración — la fase más importante)

Aquí los módulos empiezan a usarse entre sí. El orden interno importa:

```text
T2.2 ──▶ T3.3 (SyncHelphttps://github.com/AlexAviles345/TechFix-Campo/issues/16er.enviarOrden / sincronizarOutbox) ──▶ T2.3 (OutboxService) ──▶ T4.4 (confirmar orden)
T3.1 + T3.2 ──▶ T3.5 (pasos de evidencia y ubicación) ──▶ T4.3 (asistente los monta)
T2.3 ──▶ T3.4 (evento sync en sw.js + SyncCliente + fallback online)
A1 + T2.1 ──▶ T1.4 (caché TTL + hidratación de catálogo)
```

| ID | Resp. | Tarea | Depende de |
|---|---|---|---|
| T1.4 | I1 | `api-client.js` (GET) + `hidratarCatalogosLocales` + `cacheFirstConTTL` con `x-sw-timestamp` en `sw.js` | A1, T1.3, T2.1 |
| T3.3 | I3 | `sync-helper.js`: `enviarOrden`, `enviarMovimiento`, `sincronizarOutbox` con clasificación red/servidor/rechazo | T2.2, A2 |
| T2.3 | I2 | `outbox-service.js`: `registrarOrden` (try POST → `.catch` encola) | T3.3 |
| T2.4 | I2 | `vista-bandeja.js`: lista de pendientes / sincronizados / rechazados | T2.3, T1.1 |
| T3.4 | I3 | Evento `sync` en `sw.js`, `postMessage`, `sync-cliente.js` con fallback `online` solo sin `SyncManager` | T2.3, T1.3 |
| T3.5 | I3 | `paso-evidencia.js` y `paso-ubicacion.js` con pre-permiso y Plan B | T3.1, T3.2, T1.1 |
| T4.3 | I4 | `vista-recepcion.js`: asistente (pasos 1, 2 y 6), RN-04 al capturar la serie, monta pasos 3 y 4 | T2.2, T4.2, T3.5* |
| T4.4 | I4 | Paso 5 (cotización + anticipo) y confirmación → `OutboxService.registrarOrden` | T4.3, T2.3 |
| A2 | Admin | `POST /ordenes` idempotente con validaciones | A1 |
| A3 | Admin | API en EC2: Docker, Jenkins con webhook y Nginx + Certbot (HTTPS). Primer build en verde ([despliegue-ec2-jenkins-nginx](../03-api/despliegue-ec2-jenkins-nginx.md)). I1 confirma que `CONFIG.API_BASE_URL` apunta a `https://<subdominio>.duckdns.org/api/v1`. | A2 |

\* Mientras T3.5 no esté listo, I4 monta un marcador de posición que entregue una foto falsa (`'data:image/jpeg;base64,...'`). **Trabajar contra el contrato, no contra la implementación.**

**Hito M2 → `v0.2.0`:** se puede ejecutar completo el [guion de la demo](../06-calidad/guion-de-defensa.md#guion-de-la-demostración-5-minutos) en un Android real: Modo Avión → recepción con foto, GPS y anticipo → cerrar la app → quitar Modo Avión → la orden aparece sincronizada.

## Fase 3 · Taller

| ID | Resp. | Tarea | Depende de |
|---|---|---|---|
| T1.5 | I1 | `networkFirstFIFO` (25) en `sw.js` + `obtenerHistorialOrdenes` / `obtenerOrden` en `ApiClient` | A4 |
| T2.5 | I2 | `OutboxService.registrarCambioEstatus` + movimientos en la bandeja | T2.3 |
| T3.6 | I3 | Sincronización de movimientos (después de órdenes) y mensajes `SYNC_COMPLETADO` / `SYNC_FALLIDO` completos | T3.4, T2.5 |
| T4.5 | I4 | `vista-orden.js`: detalle, avance de estatus, RN-06 (liquidación + prueba funcional) y RN-07 (recepción solo lectura) | T2.5 |
| T4.6 | I4 | `metricas.js` + `vista-taller.js`: carga por estatus, refacciones requeridas, tiempo promedio, fallas recurrentes | T1.5 |
| A4 | Admin | `GET /ordenes`, `GET /ordenes/:folio`, `POST .../movimientos`, `405` RN-07 | A2 |

**Hito M3 → `v0.3.0`:** las 7 reglas funcionan de punta a punta y el panel muestra datos.

## Fase 4 · Estabilización y defensa

| ID | Resp. | Tarea |
|---|---|---|
| T1.6 | I1 | Auditoría en DevTools (Manifest sin advertencias, SW activo, scope correcto, Lighthouse) + sección **Estrategias de caché** del `README.md` raíz |
| T2.6 | I2 | Sección **Esquema de Object Stores** del `README.md` raíz + prueba de reinicio de BD (borrar datos del sitio y reabrir) |
| T3.7 | I3 | Pruebas en Android e iPhone físicos: sync con app cerrada, fallback iOS, cámara frontal/trasera, GPS en interior/exterior |
| T4.7 | I4 | Ejecutar la [matriz de pruebas de reglas](../06-calidad/matriz-de-pruebas.md#matriz-de-pruebas-por-regla-de-negocio) y corregir lo que falle |
| — | Todos | Ventana de refactorización ([guia-de-refactorizacion](./guia-de-refactorizacion.md)), ensayo de la demo de 5 minutos y de las preguntas individuales |

**Entrega → `v1.0.0`.**

## Cómo trabajar sin bloquearse

1. **Contratos primero.** Las firmas de [contratos-de-modulos](../02-arquitectura/contratos-de-modulos.md) se respetan desde el día 1. Si necesitas una función de otro integrante que aún no existe, crea un *stub* local (no lo subas) que regrese `Promise.resolve(datoFalso)` con la misma firma.
2. **Forzar el modo offline para probar el Outbox** antes de que exista la API: apunta temporalmente a una URL inexistente o usa DevTools → Network → Offline.
3. **Integración frecuente.** Fusionen a `develop` en cuanto una tarea funcione, aunque sea pequeña. Ramas que viven semanas generan conflictos enormes en `sw.js` e `index.html`.
4. **Sesión de integración al final de cada fase** (todos juntos, 1 hora): fusionar, levantar `develop`, ejecutar el flujo del hito y abrir Issues `bug` de lo que falle.
5. **Reporte diario corto** en el chat del equipo: qué terminé, qué sigue, qué me bloquea.

## Matriz de responsabilidad por regla de negocio

| Regla | Implementa | Integra en UI | Re-valida la API |
|---|---|---|---|
| RN-01 Evidencia 1–3 fotos | I3 (`CameraHelper`, `PasoEvidencia`) | I4 (`validarEvidencia` en confirmación) | Sí |
| RN-02 Canvas 800 px JPEG 0.7 | I3 (`capturarFoto`) | — | Formato `data:image/jpeg` |
| RN-03 GPS / Plan B | I3 (`GeoHelper`, `PasoUbicacion`) | I4 (nota obligatoria) | Sí |
| RN-04 Garantía 30 días | I4 (`determinarGarantia`) | I4 | — |
| RN-04 (datos) | I2 (`buscarEntregasPorSerie`, `guardarEntregasServidor`) | — | — |
| RN-05 Cotización y anticipo | I4 (`Cotizador`) | I4 | Sí |
| RN-06 Bloqueo de entrega | I4 (`Estatus.validarTransicion`) | I4 | Sí |
| RN-07 Integridad | I2 (guardia en `DBHelper`) | I4 (solo lectura) | Sí (`405`) |
