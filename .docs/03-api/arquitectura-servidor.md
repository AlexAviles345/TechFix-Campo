# Arquitectura del servidor

> **Responsable:** administrador del repositorio. **No** forma parte de las tareas de los 4 integrantes.
> Los integrantes **consumen** el [contrato-api](./contrato-api.md); si necesitan un cambio, abren un Issue con la etiqueta `api` en lugar de tocar `server/`.

La actividad pide "una API REST simulada o propia". Se hace **propia** para poder demostrar sincronización real, idempotencia y rechazos (`4xx`) que alimentan el estado `rechazado`.

## Stack

| Elemento | Decisión | Motivo |
|---|---|---|
| Runtime | Node.js 20 LTS | Mismo lenguaje que el cliente; `--watch` y `--env-file` nativos (sin `nodemon` ni `dotenv`). |
| Framework HTTP | Express 4 + `cors` | Las restricciones de "cero frameworks/librerías" aplican a la PWA (`client/`). En el servidor se usa el mínimo indispensable. |
| Persistencia | Archivos JSON detrás de una capa *repository* | Sin instalar base de datos. Si después se quiere MongoDB/SQLite, solo se cambia `repositories/`. |
| Asincronía | **Sin `async/await`**, solo promesas (`.then/.catch`) | Coherencia con la regla de la actividad; el workflow de CI y el pipeline de Jenkins revisan también `server/src`. |
| Despliegue | Docker + Jenkins + Nginx (proxy inverso con HTTPS) en una instancia EC2 | Despliegue continuo con webhook y HTTPS con un certificado de confianza en Android e iOS. Ver [despliegue-ec2-jenkins-nginx](./despliegue-ec2-jenkins-nginx.md). |

Dependencias de producción: `express`, `cors`. Nada más.

## Estructura de `server/`

```text
server/
├── package.json             "scripts": { "start": "node --env-file=.env src/index.js",
│                                          "dev":   "node --watch --env-file=.env src/index.js" }
├── package-lock.json        Se versiona (el Dockerfile usa npm ci)
├── Dockerfile               node:20-alpine; CMD ["node", "src/index.js"] (sin --env-file)
├── .dockerignore
├── docker-compose.yml       Servicio techfix-api + volumen externo techfix-api-datos (lo usa Jenkins)
├── Jenkinsfile              Verificar → Parar → Eliminar imágenes → Construir → Levantar → Comprobar salud
├── deploy/environment/      Plantillas de nginx + certbot que se copian una vez a ~/environment en EC2
├── .env.example             PORT=3000
│                            CORS_ORIGINS=https://<usuario>.github.io,http://localhost:8080
│                            DATA_DIR=./data/db
├── src/
│   ├── index.js             Lee process.env, inicializa datos (seed → db si no existe) y hace app.listen
│   ├── app.js               express(), cors(), express.json({ limit: '5mb' }), rutas, 404, manejador de errores
│   ├── routes/              salud.routes.js · catalogo.routes.js · tecnicos.routes.js
│   │                        clientes.routes.js · ordenes.routes.js
│   ├── controllers/         Traducen req/res ↔ servicios. Sin reglas de negocio.
│   ├── services/            ordenes.service.js: validaciones, RN en servidor, idempotencia, transiciones
│   ├── repositories/        json.repository.js (leer/escribir una colección) + uno por colección
│   ├── middlewares/         error-handler.js · not-found.js · logger.js
│   └── utils/               respuesta.js (ok/error) · error-http.js (clase ErrorHttp) · validar.js
└── data/
    ├── seed/                catalogo-servicios.json · tecnicos.json · clientes.json · ordenes.json
    └── db/                  Generado en runtime (ignorado por git). Se copia de seed/ al primer arranque.
                             En producción es el volumen Docker techfix-api-datos.
```

Flujo de una petición: `route → controller → service → repository`. El `service` es el único que conoce reglas de negocio.

**Escrituras concurrentes al JSON:** encadenar todas las escrituras en una cola de promesas (`colaEscritura = colaEscritura.then(escribir)`) para que dos `POST` simultáneos (por ejemplo, el `Promise.all` del sync) no se pisen.

## Despliegue

La PWA vive en HTTPS, así que la API **debe** tener HTTPS. Si no, el navegador bloquea las peticiones por *mixed content*.

La API se despliega en una **instancia EC2** con Docker, Jenkins y Nginx. El detalle completo, con archivos, pasos D1–D9, errores frecuentes y checklist, está en **[despliegue-ec2-jenkins-nginx](./despliegue-ec2-jenkins-nginx.md)**. En resumen:

| Pieza | Decisión |
|---|---|
| Contenedor | `techfix-api` construido desde `server/Dockerfile` con `server/docker-compose.yml` |
| Datos | Volumen externo `techfix-api-datos`. Sobrevive a los redespliegues, a diferencia de un disco efímero. |
| CI/CD | Jenkins en la misma instancia. Job `techfix-api` sobre `*/main`, Script Path `server/Jenkinsfile`, disparado por webhook de GitHub. |
| Secretos | `.env` de producción como credencial *Secret file* `techfix-api-env`. Nunca en Git. |
| HTTPS | Nginx en Docker como proxy inverso (`/api/` → `host.docker.internal:3000`), certificado de Let's Encrypt con Certbot y subdominio de DuckDNS sobre una IP elástica |
| URL pública | `https://<subdominio>.duckdns.org/api/v1`. El subdominio se elige en la fase A0 para que el Integrante 1 lo escriba desde el inicio en `CONFIG.API_BASE_URL`. |

Nada de esto cambia el cliente: `client/` se sigue publicando en GitHub Pages con GitHub Actions, como pide la actividad.

## Datos semilla

`server/data/seed/` (ver la lista de casos que debe cubrir en [modelo-de-datos › Datos semilla](../02-arquitectura/modelo-de-datos.md#datos-semilla)):

| Archivo | Contenido |
|---|---|
| `catalogo-servicios.json` | ≥ 8 servicios de cómputo, telefonía y línea blanca |
| `tecnicos.json` | 3–4 técnicos, uno inactivo |
| `clientes.json` | Clientes frecuentes con coordenadas de domicilio reales |
| `ordenes.json` | Una orden entregada hace < 30 días y otra hace > 30 días (para RN-04) |

## Fases de la API (alineadas al plan del equipo)

| Fase API | Entregable | Lo necesita | Para cuándo |
|---|---|---|---|
| **A0** | Este contrato congelado + `seed/*.json` + subdominio de DuckDNS elegido (URL de producción conocida) | Todos | Fase 0 |
| **A1** | Estructura de `server/`, `GET salud/catálogo/técnicos/clientes`, CORS | I1 (caché TTL), I4 (cotizador) | Fin de fase 1 |
| **A2** | `POST /ordenes` idempotente con validaciones RN-01/03/05 | I2 (outbox), I3 (sync) | Inicio de fase 2 |
| **A3** | Despliegue en EC2: Docker, Jenkins con webhook, Nginx + Certbot (DuckDNS) y primer build en verde ([despliegue-ec2-jenkins-nginx](./despliegue-ec2-jenkins-nginx.md)) | Pruebas en teléfono | Antes del hito M2. La infraestructura (D1–D6) puede montarse desde la fase 1 porque no depende del código. |
| **A4** | `GET /ordenes` (filtros, sin fotos), `GET /ordenes/:folio`, `POST .../movimientos` (RN-06, transiciones), `405` RN-07 | I4 (taller), I3 (sync de movimientos), I1 (Network First) | Inicio de fase 3 |

Ramas de la API: `feat/api-estructura`, `feat/api-catalogos`, `feat/api-ordenes`, `feat/api-movimientos`, `chore/api-deploy` (ver [flujo-de-ramas](../04-proceso/flujo-de-ramas.md)). `chore/api-deploy` agrega `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `Jenkinsfile` y `deploy/environment/`.
