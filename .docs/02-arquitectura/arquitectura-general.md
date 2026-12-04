# Arquitectura general

## Vista de alto nivel

```text
TELÉFONO DEL TÉCNICO
====================

 HILO PRINCIPAL (window)                     SERVICE WORKER (self)
 +------------------------------+            +------------------------------+
 | ui/       vistas y router    |   fetch    | sw.js                        |
 | domain/   reglas RN-01..07   | ---------> |  install  -> precache shell  | ---> Internet
 | services/ api-client, outbox |            |  fetch    -> enrutador caché |      (GitHub Pages
 | helpers/  camera, geo        | <--------- |  sync     -> SyncHelper      |       y API REST)
 | helpers/  db, sync           | postMessage|  notificarClientes()         |
 +--------------+---------------+            +-------+---------------+------+
                |                                    |               |
                v                                    v               v
      +-------------------+                +-------------------+ +----------------+
      | IndexedDB         | <-- misma BD --| IndexedDB         | | Cache API      |
      | techfix-campo-db  |                | (importScripts)   | | 3 contenedores |
      +-------------------+                +-------------------+ +----------------+

 Hardware: cámara (getUserMedia) y GPS (geolocation), solo tras pre-permiso.


SERVIDORES
==========

 +-----------------------------------+      +-----------------------------------+
 | GitHub Pages                      |      | API REST propia (server/)         |
 | https://<usuario>.github.io/      |      | https://<subdominio>.duckdns.org  |
 |   TechFix-Campo/                  |      |   /api/v1                         |
 | Sirve únicamente client/          |      | EC2: Nginx (HTTPS) -> Docker Node |
 | Publica: GitHub Actions           |      | Publica: Jenkins (webhook)        |
 +-----------------------------------+      +-----------------------------------+
```

## Monorepo: por qué cliente y servidor viven juntos

- Un solo repositorio público cumple el entregable "repositorio con historial de los 4 integrantes".
- El contrato de la API ([arquitectura-servidor](../03-api/arquitectura-servidor.md)) y el cliente que lo consume cambian en el mismo Pull Request si hace falta.
- Cada integrante puede levantar la API en local (`server/`) y desarrollar contra ella.

**Solo `client/` se publica en GitHub Pages.** El servidor se despliega aparte en una instancia EC2 con HTTPS (ver sección de despliegue).

## Despliegue

### Cliente → GitHub Pages (vía GitHub Actions)

GitHub Pages con "Deploy from a branch" solo permite publicar la raíz o `/docs`. Como la PWA vive en `client/`, se publica con un workflow:

1. Repositorio → **Settings → Pages → Source: GitHub Actions**.
2. El archivo `.github/workflows/deploy-pages.yml` (lo crea el Integrante 1, ver [integrante-1-app-shell-y-cache](../05-integrantes/integrante-1-app-shell-y-cache.md)) se ejecuta en cada `push` a `main`:
   - Verifica que no exista `async`/`await` en `client/`.
   - Publica la carpeta `client/` como sitio.
3. URL final: `https://<usuario>.github.io/TechFix-Campo/`. Como la app usa rutas relativas (`./`), funciona dentro de ese subdirectorio y el *scope* del Service Worker queda en `/TechFix-Campo/`.

> Trampa clásica: cualquier ruta que empiece con `/` (`/sw.js`, `/index.html`) apunta a `https://<usuario>.github.io/sw.js` y da 404. **Todas** las rutas del cliente empiezan con `./`.

### Servidor → EC2 con Jenkins y Nginx

- La PWA corre en HTTPS y el navegador bloquea llamadas a una API `http://` (*mixed content*). La API **debe** tener HTTPS público para que el teléfono la alcance el día de la defensa.
- Infraestructura: contenedor Docker de la API en una instancia EC2. Nginx hace de proxy inverso con un certificado de Let's Encrypt para un subdominio de DuckDNS. Jenkins redespliega con cada `push` a `main` (webhook).
- La URL de producción queda escrita en `CONFIG.API_BASE_URL` (`client/js/config.js`). GitHub Pages no tiene variables de entorno.
- CORS: la API solo acepta el origen `https://<usuario>.github.io` en producción y `http://localhost:8080` en desarrollo.
- Un mismo PR de release (`develop → main`) publica ambas partes: GitHub Actions el cliente y Jenkins la API.
- Procedimiento completo en [despliegue-ec2-jenkins-nginx](../03-api/despliegue-ec2-jenkins-nginx.md).

## Flujo extremo a extremo (el que se demuestra en la defensa)

```text
1. Técnico abre la PWA instalada en Modo Avión
   └─ sw.js responde el App Shell desde caché (Cache First)
   └─ El catálogo sale de Cache API (TTL) y de IndexedDB catalogo_servicios

2. Captura la recepción (asistente de 6 pasos)
   ├─ Equipo: numeroSerie ──▶ RN-04 consulta bitacora_taller ──▶ ¿garantía?
   ├─ Fotos: pre-permiso ──▶ camera-helper ──▶ canvas 800px JPEG 0.7 (RN-01, RN-02) ──▶ track.stop()
   ├─ Domicilio: pre-permiso ──▶ geo-helper ──▶ accuracy/distancia (RN-03) o Plan B manual
   └─ Cotización: suma desde catálogo ──▶ anticipo 30 % si > $1,500 (RN-05)

3. Confirmar ──▶ se genera folioOrden ──▶ outbox-service intenta POST
   └─ fetch falla (.catch) ──▶ guarda en outbox_ordenes con estatusSync 'pendiente'
                            ──▶ registration.sync.register('sync-techfix')

4. Técnico cierra la PWA y quita el Modo Avión
   └─ El navegador dispara 'sync' en sw.js (aunque la app esté cerrada)
       └─ SyncHelper.sincronizarOutbox(): POST de órdenes, luego movimientos
       └─ Marca 'sincronizado' (o 'rechazado' si la API respondió 4xx)
       └─ postMessage({ tipo: 'SYNC_COMPLETADO' }) a las pestañas abiertas

5. Al abrir la PWA: la bandeja muestra la orden como sincronizada.
   En Safari/iOS (sin SyncManager) lo mismo ocurre vía window 'online' / al abrir la app.
```

## Responsabilidades por frente

| Frente | Responsable | Carpeta / archivos principales |
|---|---|---|
| App Shell, manifest, instalabilidad, `sw.js` (caché), despliegue | Integrante 1 | `index.html`, `manifest.json`, `sw.js`, `css/`, `icons/`, `js/app.js`, `js/config.js`, `js/ui/router.js`, `js/ui/ui-helpers.js`, `js/services/api-client.js` |
| IndexedDB, Outbox, bitácora, bandeja de salida | Integrante 2 | `js/helpers/db-helper.js`, `js/services/outbox-service.js`, `js/ui/vista-bandeja.js` |
| Background Sync, `postMessage`, fallback `online`, cámara, GPS | Integrante 3 | `js/helpers/sync-helper.js`, `js/services/sync-cliente.js`, `js/helpers/camera-helper.js`, `js/helpers/geo-helper.js`, `js/ui/paso-evidencia.js`, `js/ui/paso-ubicacion.js` + listener `sync` en `sw.js` |
| Reglas de negocio, cotizador, estatus, panel de taller | Integrante 4 | `js/domain/*`, `js/ui/vista-recepcion.js`, `js/ui/vista-orden.js`, `js/ui/vista-taller.js` |
| API REST | Administrador del repositorio | `server/**` |

`sw.js` es compartido: el Integrante 1 es dueño del archivo (install, activate, fetch) y el Integrante 3 agrega únicamente el bloque del evento `sync` y `notificarClientes()`. Ver reglas de archivos compartidos en [commits-y-pull-requests › Archivos compartidos](../04-proceso/commits-y-pull-requests.md#archivos-compartidos).
