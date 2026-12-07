# Documentación del proyecto TechFix Campo

PWA offline-first para recepción, diagnóstico en sitio y trazabilidad de reparaciones.
La especificación oficial está en [actividad_Inicial.md](./actividad_Inicial.md). **Todo lo que aquí se documenta se deriva de ella; si algo choca con la actividad, gana la actividad.**

Para estudiar y defender el código integrado, empezar por las [guías detalladas por integrante](./05-integrantes/README.md). Incluyen mapas de archivos, explicación de funciones y flujos, ejercicios y preparación individual.

## Restricciones que aplican a todo el código del cliente

| # | Restricción | Cómo se verifica |
|---|---|---|
| 1 | **100 % JavaScript Vanilla.** Sin React/Angular/Vue ni librerías para PWA o base de datos (`Workbox`, `Dexie`, `PouchDB`, `idb`). | Revisión en cada PR. No existe `package.json` en `client/`. |
| 2 | **Cero `async` / `await`.** Solo `new Promise()`, `.then()`, `.catch()`, `.finally()` y `Promise.all()`. | Paso de verificación en el workflow de despliegue + checklist del PR. |
| 3 | **Producción en GitHub Pages** bajo HTTPS con rutas relativas `./`. Debe funcionar en computadora, Android e iOS. | Prueba en teléfono físico antes de cada release. |
| 4 | **Cero solicitudes automáticas de permisos** al cargar la página. Cámara y GPS solo tras una tarjeta de pre-permiso. | Prueba manual con permisos reiniciados. |

## Mapa de la documentación

```text
.docs/
├── README.md                                  ← este índice
├── actividad_Inicial.md                       Especificación oficial de la actividad
├── 01-producto/
│   ├── vision-y-alcance.md
│   └── decisiones-de-interpretacion.md
├── 02-arquitectura/
│   ├── arquitectura-general.md
│   ├── arquitectura-cliente.md
│   ├── contratos-de-modulos.md
│   ├── service-worker-y-cache.md
│   └── modelo-de-datos.md
├── 03-api/
│   ├── arquitectura-servidor.md
│   ├── contrato-api.md
│   └── despliegue-ec2-jenkins-nginx.md
├── 04-proceso/
│   ├── plan-de-trabajo.md
│   ├── flujo-de-ramas.md
│   ├── commits-y-pull-requests.md
│   └── guia-de-refactorizacion.md
├── 05-integrantes/
│   ├── README.md                              Índice de estudio del equipo
│   ├── guia-comun.md                          Promesas, contextos e integración
│   ├── integrante-1/                          Shell/instalación, caché/API y defensa
│   ├── integrante-2/                          IndexedDB, Outbox/bandeja y defensa
│   ├── integrante-3/                          Sync, hardware y defensa
│   ├── integrante-4/                          Recepción, detalle/taller y defensa
│   ├── responsabilidades-y-dependencias.md
│   ├── integrante-1-app-shell-y-cache.md
│   ├── integrante-2-persistencia-y-outbox.md
│   ├── integrante-3-sync-y-hardware.md
│   └── integrante-4-negocio-y-taller.md
└── 06-calidad/
    ├── auditoria-pwa.md
    ├── auditoria-pwa-local.json
    ├── matriz-de-pruebas.md
    ├── pruebas-en-dispositivos.md
    └── guion-de-defensa.md
```

### 01 · Producto

| Documento | Contenido |
|---|---|
| [vision-y-alcance](./01-producto/vision-y-alcance.md) | Problema, qué se construye, qué **no** se construye y glosario. |
| [decisiones-de-interpretacion](./01-producto/decisiones-de-interpretacion.md) | Huecos de la actividad y cómo se resolvieron (D-01…D-09). Algunas deben validarse con el docente. |

### 02 · Arquitectura

| Documento | Contenido |
|---|---|
| [arquitectura-general](./02-arquitectura/arquitectura-general.md) | Vista del sistema (cliente + servidor en un mismo repo), despliegue y flujo completo de la demo. |
| [arquitectura-cliente](./02-arquitectura/arquitectura-cliente.md) | Capas, archivos y dueños, patrón de módulo, orden de `<script>`, router, vistas y compatibilidad iOS/Android. |
| [contratos-de-modulos](./02-arquitectura/contratos-de-modulos.md) | Firmas públicas de cada módulo (`CONFIG`, `DBHelper`, `SyncHelper`…). **Referencia diaria al programar.** |
| [service-worker-y-cache](./02-arquitectura/service-worker-y-cache.md) | Contenedores de Cache API, enrutador `fetch`, TTL, FIFO, ciclo de vida y versionado. |
| [modelo-de-datos](./02-arquitectura/modelo-de-datos.md) | Entidades, Object Stores e índices, transacciones multi-store, ciclo `estatusSync` y RN-07. |

### 03 · API (responsable: administrador del repositorio)

| Documento | Contenido |
|---|---|
| [arquitectura-servidor](./03-api/arquitectura-servidor.md) | Stack, estructura de `server/`, despliegue, datos semilla y fases A0–A4. |
| [contrato-api](./03-api/contrato-api.md) | Convenciones, códigos HTTP, endpoints con sus validaciones, CORS. |
| [despliegue-ec2-jenkins-nginx](./03-api/despliegue-ec2-jenkins-nginx.md) | Despliegue en EC2: Dockerfile, Compose, Jenkinsfile, Nginx + Certbot (DuckDNS), webhook, pasos D1–D9, errores frecuentes y checklist. |

### 04 · Proceso

| Documento | Contenido |
|---|---|
| [plan-de-trabajo](./04-proceso/plan-de-trabajo.md) | Fases, tareas `T#.#` en orden, dependencias, hitos M1–M3 y responsables por regla. |
| [flujo-de-ramas](./04-proceso/flujo-de-ramas.md) | `main` / `develop`, ramas `feat/`, `fix/`, `refactor/`…, ciclo diario, releases y hotfix. |
| [commits-y-pull-requests](./04-proceso/commits-y-pull-requests.md) | Convención de commits, plantilla y revisión de PR, archivos compartidos, Issues. |
| [guia-de-refactorizacion](./04-proceso/guia-de-refactorizacion.md) | Cómo regresar a un módulo ya integrado sin romper contratos, IndexedDB ni la caché del SW. |

### 05 · Integrantes

Las subcarpetas explican la implementación actual. Los documentos de tareas conservan la planificación y ejemplos de las etapas de construcción.

| Manual de estudio | Contenido |
|---|---|
| [Índice y guía común](./05-integrantes/README.md) | Ruta de lectura, vocabulario y conexión entre módulos |
| [Integrante 1](./05-integrantes/integrante-1/README.md) | Inventario de archivos, shell, instalación, router, TTL/FIFO, API, pruebas y defensa |
| [Integrante 2](./05-integrantes/integrante-2/README.md) | Inventario, esquema, transacciones, RN-07, Outbox, bandeja y defensa |
| [Integrante 3](./05-integrantes/integrante-3/README.md) | Inventario, POST, sync, mensajes, prepermiso, cámara, GPS y pruebas físicas |
| [Integrante 4](./05-integrantes/integrante-4/README.md) | Inventario, dominio, folio validado, asistente, movimientos, métricas y defensa |

| Documento | Contenido |
|---|---|
| [responsabilidades-y-dependencias](./05-integrantes/responsabilidades-y-dependencias.md) | Quién hace qué, quién revisa a quién y definición de "terminado". |
| [integrante-1-app-shell-y-cache](./05-integrantes/integrante-1-app-shell-y-cache.md) | App Shell, manifest, instalabilidad, `sw.js`, caché TTL/FIFO, despliegue. |
| [integrante-2-persistencia-y-outbox](./05-integrantes/integrante-2-persistencia-y-outbox.md) | `db-helper.js`, Outbox, bitácora, bandeja de salida. |
| [integrante-3-sync-y-hardware](./05-integrantes/integrante-3-sync-y-hardware.md) | Background Sync, `postMessage`, fallback iOS, cámara y GPS. |
| [integrante-4-negocio-y-taller](./05-integrantes/integrante-4-negocio-y-taller.md) | Reglas RN-01…RN-07, cotizador, asistente de recepción, estatus y panel de taller. |

### 06 · Calidad

| Documento | Contenido |
|---|---|
| [auditoria-pwa](./06-calidad/auditoria-pwa.md) | Auditoría T1.6: Lighthouse móvil, manifest, scope, rutas y recarga offline; incluye resultados estructurados. |
| [matriz-de-pruebas](./06-calidad/matriz-de-pruebas.md) | Pruebas por regla de negocio y pruebas técnicas en DevTools. |
| [pruebas-en-dispositivos](./06-calidad/pruebas-en-dispositivos.md) | Pruebas en Android e iPhone físicos. |
| [guion-de-defensa](./06-calidad/guion-de-defensa.md) | Demo de 5 minutos repartida entre los 4, checklist del día y preguntas del interrogatorio. |

## Estructura del repositorio

```text
TechFix-Campo/
├── .docs/                  # Esta documentación
├── .github/workflows/      # deploy-pages.yml (publica client/ en GitHub Pages)
├── client/                 # La PWA (lo único que se publica en GitHub Pages)
│   ├── index.html          # App Shell
│   ├── manifest.json
│   ├── sw.js               # Service Worker (debe vivir en la raíz de client/ para tener scope ./)
│   ├── css/
│   ├── icons/              # icon-192.png y icon-512.png (tamaños exactos)
│   └── js/
│       ├── config.js
│       ├── app.js
│       ├── helpers/        # db-helper, camera-helper, geo-helper, sync-helper
│       ├── services/       # api-client, outbox-service, sync-cliente
│       ├── domain/         # reglas de negocio puras (cotizador, estatus, métricas)
│       └── ui/             # router, vistas y componentes de pantalla
├── server/                 # API REST propia (Node.js); se despliega en EC2 con Jenkins, no en Pages
│   ├── src/                # routes / controllers / services / repositories / middlewares / utils
│   ├── data/seed/          # Datos iniciales (catálogo, técnicos, clientes, órdenes)
│   ├── deploy/environment/ # Plantillas de Nginx + Certbot para ~/environment en EC2
│   └── Dockerfile · docker-compose.yml · Jenkinsfile   (se agregan en A3)
└── README.md               # README de entrega (esquema de Object Stores + estrategias de caché)
```

Las carpetas vacías se conservan con `.gitkeep`. Cuando una carpeta reciba su primer archivo real, el `.gitkeep` se puede borrar en ese mismo commit.

## Cómo levantar el proyecto en local

```bash
# Cliente (PWA) — desde la raíz del repo
npx http-server ./client -p 8080 -c-1
# abrir http://localhost:8080  (localhost es contexto seguro; file:// NO sirve)

# Servidor (API) — cuando exista
cd server && npm install && npm run dev
# API en http://localhost:3000/api/v1
```

`-c-1` desactiva la caché HTTP del servidor de desarrollo. En DevTools → Application → Service Workers activa **Update on reload** mientras programas.

Para probar en el teléfono **no** uses la IP local (`http://192.168.x.x` no es contexto seguro y el Service Worker no se registra). Usa la URL de GitHub Pages o depuración remota por USB (`chrome://inspect` → Port forwarding).
