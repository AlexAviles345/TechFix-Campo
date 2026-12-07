# Integrante 1 · Arquitectura base, Cache API e instalabilidad

> **Para estudiar el código integrado:** consulta la [ruta detallada del integrante 1](./integrante-1/README.md), con inventario de archivos, explicación del flujo, ejercicios y defensa. Este documento conserva las tareas y ejemplos de construcción; algunos ejemplos describen etapas anteriores a la integración final.

> **De la actividad:** "Diseño del *App Shell* responsivo, configuración de `manifest.json` (con detección y guía manual para iOS), estrategias de caché diferenciadas (`Cache First` con TTL para catálogo de tarifas/refacciones y `Network First` para estatus de órdenes) y control de cuota FIFO."

Eres la base sobre la que trabajan los demás: si el shell, el Service Worker o el despliegue fallan, nadie puede probar en el teléfono. Por eso tus primeras tareas van **antes** que las de todos.

## Archivos que te pertenecen

```text
.github/workflows/deploy-pages.yml      .github/workflows/verificar-pr.yml
.github/pull_request_template.md
client/index.html   client/manifest.json   client/sw.js (excepto el bloque 'sync')
client/css/*        client/icons/*
client/js/config.js client/js/app.js
client/js/ui/router.js   client/js/ui/ui-helpers.js
client/js/services/api-client.js
```

## Lo que expones (contrato)

`CONFIG`, `UI`, `Router`, `ApiClient` — ver firmas en [contratos-de-modulos](../02-arquitectura/contratos-de-modulos.md).

## Lo que consumes

- `DBHelper.reemplazarTodos`, `DBHelper.guardar`, `DBHelper.guardarEntregasServidor` (I2) en `ApiClient.hidratarCatalogosLocales()`.
- `SyncCliente.iniciar()` (I3) y el registro de rutas de las vistas (I2, I4) se llaman desde tu `app.js`.

---

## Tareas en orden

### T0.2 · Workflow de despliegue y configuración inicial — `chore/deploy-pages-workflow`

1. `.github/workflows/deploy-pages.yml`:

   ```yaml
   name: Desplegar PWA en GitHub Pages
   on:
     push:
       branches: [main]
     workflow_dispatch:
   permissions:
     contents: read
     pages: write
     id-token: write
   concurrency:
     group: pages
     cancel-in-progress: true
   jobs:
     verificar:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v4
         - name: Prohibir async/await
           run: |
             if grep -rnE "\basync\b|\bawait\b" client/ server/src/ --include=*.js; then
               echo "::error::Se encontró async/await. Usa new Promise / .then() / .catch()."
               exit 1
             fi
     desplegar:
       needs: verificar
       runs-on: ubuntu-latest
       environment:
         name: github-pages
         url: ${{ steps.deployment.outputs.page_url }}
       steps:
         - uses: actions/checkout@v4
         - uses: actions/configure-pages@v5
         - uses: actions/upload-pages-artifact@v3
           with:
             path: client
         - id: deployment
           uses: actions/deploy-pages@v4
   ```

2. `.github/workflows/verificar-pr.yml`: mismo job `verificar`, disparado con `on: pull_request` (ramas `develop` y `main`).
3. `.github/pull_request_template.md` con la plantilla de [commits-y-pull-requests › Plantilla de PR](../04-proceso/commits-y-pull-requests.md#plantilla-de-pr).
4. `client/js/config.js` con **todas** las constantes de [contratos-de-modulos › CONFIG — js/config.js (I1, worker-safe)](../02-arquitectura/contratos-de-modulos.md#config--jsconfigjs-i1-worker-safe). `API_BASE_URL` se decide con `self.location.hostname` (funciona en ventana y en el SW): `localhost` → API local; cualquier otro host → la URL de producción `https://<subdominio>.duckdns.org/api/v1` que comunica el administrador en la fase 0 ([ejemplo](../03-api/despliegue-ec2-jenkins-nginx.md#d9--conectar-la-pwa)). Si esa URL cambia después, se sube `VERSION` en `sw.js`.
5. `client/index.html` mínimo con los `<script>` comentados en el orden oficial.
6. Settings → Pages → *Source: GitHub Actions*.

**Aceptación:** un `push` a `main` publica `client/` en `https://<usuario>.github.io/TechFix-Campo/`; un PR con la palabra `await` en un `.js` falla la verificación.

### T1.1 · App Shell responsivo — `feat/shell-layout-router`

- `index.html`: `<head>` completo ([arquitectura-cliente › index.html (App Shell)](../02-arquitectura/arquitectura-cliente.md#indexhtml-app-shell)), header con nombre y badge de red, `<main id="vista">`, navegación inferior (Recepción · Bandeja · Taller), contenedor `#toasts` con `role="status"`.
- CSS *mobile-first* en `base.css`, `layout.css`, `componentes.css` (variables de color, botones, tarjetas, formularios, badges `pendiente`/`sincronizado`/`rechazado`, toasts). Sin librerías de CSS.
- `router.js`: escucha `hashchange`, resuelve parámetros (`#/orden/:folio`), llama `desmontar()` de la vista saliente y `montar(contenedor, params)` de la entrante. Ruta por defecto `#/recepcion`.
- `ui-helpers.js`: `UI.toast`, `UI.cargando/listo`, `UI.moneda` (`Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })`), `UI.fecha`.
- `app.js`: badge con `navigator.onLine` + eventos `online`/`offline`; registro del SW en `window.load` con `register('./sw.js')`; `Router.iniciar()`.

**Aceptación:** se ve bien de 360 px a escritorio sin scroll horizontal; cambiar de pestaña en la navegación cambia la vista; el badge cambia al activar Offline en DevTools.

### T1.2 · Instalabilidad — `feat/pwa-manifest-instalacion`

- `manifest.json`: `name`, `short_name` (≤ 12 caracteres, p. ej. `TechFix`), `description`, `lang: "es-MX"`, `start_url: "./index.html"`, `scope: "./"`, `display: "standalone"`, `orientation: "portrait"`, `background_color`, `theme_color`, iconos `./icons/icon-192.png` (192x192) y `./icons/icon-512.png` (512x512) con `type: "image/png"`.
- Iconos PNG con las **dimensiones exactas** (Chrome rechaza la instalación si no coinciden).
- `app.js`: `beforeinstallprompt` → `preventDefault()`, guardar el evento, mostrar `#btn-instalar`; al clic `prompt()` y `userChoice.then(...)`; `appinstalled` oculta el botón.
- Detección iOS: `/iPad|iPhone|iPod/.test(navigator.userAgent)` y "no instalada" (`navigator.standalone !== true` y `!matchMedia('(display-mode: standalone)').matches`) → mostrar `#instrucciones-ios`: *"Para instalar en iPhone: botón Compartir → Agregar a inicio"*. Mencionar que instalarla evita que Safari borre los datos tras 7 días sin uso.

**Aceptación:** DevTools → Application → Manifest sin advertencias; se instala en Android con tu botón; en iPhone aparece la guía y, una vez agregada a inicio, abre sin barra del navegador.

### T1.3 · Service Worker: App Shell — `feat/sw-app-shell`

- Constantes: `VERSION`, `CACHE_SHELL = 'techfix-shell-' + VERSION`, `CACHE_DATOS`, `CACHE_HISTORIAL`, `APP_SHELL` (todas las rutas con `./`).
- `importScripts('./js/config.js')` únicamente. (I3 agregará `db-helper.js` y `sync-helper.js` en T3.4; si importas un archivo que todavía no existe, `importScripts` falla y **el SW no se instala**.)
- `install`: precache + `skipWaiting()`. `activate`: borrar contenedores fuera de la lista blanca + `clients.claim()`.
- `fetch`: ignorar métodos ≠ `GET` y orígenes externos (por ahora); mismo origen → Cache First; navegación sin red → `./index.html`.
- Deja marcado el espacio para I3:

  ```javascript
  // === SYNC (Integrante 3) ===
  // === FIN SYNC ===
  ```

**Aceptación (hito M1):** en GitHub Pages, Application → Service Workers muestra *activated and is running* con scope `/TechFix-Campo/`; con Offline la app recarga y pinta el shell; en Cache Storage está todo el `APP_SHELL`.

### T1.4 · Caché con TTL para catálogos — `feat/cache-ttl-catalogos`

Depende de A1 (GET de la API) y T2.1.

- En `sw.js`: `estampar(respuesta)` (copia cabeceras, agrega `x-sw-timestamp`, reconstruye con `.blob()`), `esFresca(respuesta, ttlMs)` y `cacheFirstConTTL(request, ttlMs)` según el pseudocódigo de [service-worker-y-cache](../02-arquitectura/service-worker-y-cache.md). Tabla de rutas → TTL desde `CONFIG.TTL_MS`.
- Decisión D-08: TTL vencido **y** sin red → regresar la copia vencida.
- `api-client.js`: funciones `GET` que regresan `respuesta.json().then(r => r.data)` y rechazan con un `Error` legible si `r.error === true`; `hidratarCatalogosLocales()`; llamarla al arrancar en `app.js` (sin bloquear la interfaz).

**Aceptación:** en Cache Storage → `techfix-datos-v1` cada respuesta tiene `x-sw-timestamp`; dentro del TTL no hay petición a la red (pestaña Network: *from ServiceWorker*); con TTL bajado a 30 s para probar, después de 30 s sí sale a la red; offline con TTL vencido el catálogo sigue apareciendo; IndexedDB `catalogo_servicios` queda lleno.

### T1.5 · Network First con FIFO para historial — `feat/cache-historial-fifo`

Depende de A4.

- `networkFirstFIFO(request)` y `limpiarFIFO(nombre, max)` recursiva (borra `keys[0]` mientras `keys.length > max`), con `CONFIG.HISTORIAL_LIMITE_FIFO = 25`.
- Ruta `/ordenes` (lista y detalle) del origen de la API.
- Sin red ni caché → `respuestaSinConexion()` (503 + JSON).
- `ApiClient.obtenerHistorialOrdenes(filtros)` (arma el *query string*) y `obtenerOrden(folio)`.

**Aceptación:** con 30 consultas distintas, `techfix-historial-v1` nunca pasa de 25 entradas y las que quedan son las más recientes; offline, una consulta ya hecha responde desde caché y una nueva da el mensaje de sin conexión.

### T1.6 · Auditoría y README de entrega — `docs/readme-estrategias-cache`

- DevTools: Manifest sin advertencias, SW activo, scope correcto, sin 404 en consola, Lighthouse en modo móvil.
- Sección **"Estrategias de caché"** del `README.md` raíz: tabla de contenedores, estrategia por tipo de recurso, TTL, FIFO y versionado (puedes partir de [modelo-de-datos › Cache API](../02-arquitectura/modelo-de-datos.md#cache-api)).

---

## Errores típicos

- Rutas con `/` inicial → 404 en GitHub Pages (`register('/sw.js')` busca en la raíz del dominio).
- Olvidar subir `VERSION` → los teléfonos siguen con el JS viejo.
- Un archivo de `APP_SHELL` mal escrito → `addAll` rechaza y el SW no se instala.
- Llamar `cache.put` con la respuesta original y además regresarla: el cuerpo solo se lee una vez → usar `.clone()`.
- `clients.claim()` olvidado → en la primera visita la página no queda controlada y no funciona offline hasta recargar.

## Preparación para la defensa

| Pregunta probable | Qué señalar |
|---|---|
| ¿Por qué Cache First para el catálogo y Network First para las órdenes? | El enrutador del `fetch` en `sw.js`. Catálogo cambia poco y se necesita offline; el estatus de una orden debe ser lo más fresco posible. |
| ¿Por qué inyectan `x-sw-timestamp` en vez de usar la cabecera `Date`? | `estampar()`. Muchas APIs no mandan `Date` o CORS no la expone; las respuestas son inmutables, por eso se reconstruyen con `.blob()`. |
| Explica el FIFO. | `limpiarFIFO()`: `cache.keys()` regresa en orden de inserción; se borra `keys[0]` y se vuelve a llamar hasta quedar en 25. |
| ¿Qué pasa si cambio `styles.css` y no toco `sw.js`? | Comparación byte a byte: no hay `install` nuevo; los usuarios conservan el CSS viejo. |
| ¿Para qué `skipWaiting()` y `clients.claim()`? | `install` / `activate`. Evitan el estado *waiting* y controlan las pestañas abiertas sin recargar. |
| ¿Por qué no aparece el botón Instalar en iPhone? | `beforeinstallprompt` no existe en WebKit → `#instrucciones-ios`. |
| Modificación en vivo: "cambia el TTL del catálogo a 1 hora" | `CONFIG.TTL_MS.CATALOGO` + subir `VERSION`. |
