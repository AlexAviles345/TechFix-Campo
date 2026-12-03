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
| Asincronía | **Sin `async/await`**, solo promesas (`.then/.catch`) | Coherencia con la regla del curso; el workflow de CI revisa también `server/src`. |

Dependencias de producción: `express`, `cors`. Nada más.

## Estructura de `server/`

```text
server/
├── package.json             "scripts": { "start": "node --env-file=.env src/index.js",
│                                          "dev":   "node --watch --env-file=.env src/index.js" }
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
```

Flujo de una petición: `route → controller → service → repository`. El `service` es el único que conoce reglas de negocio.

**Escrituras concurrentes al JSON:** encadenar todas las escrituras en una cola de promesas (`colaEscritura = colaEscritura.then(escribir)`) para que dos `POST` simultáneos (por ejemplo, el `Promise.all` del sync) no se pisen.

## Despliegue

La PWA vive en HTTPS, así que la API **debe** tener HTTPS (si no, el navegador bloquea las peticiones por *mixed content*).

Recomendado: **Render → Web Service** (plan gratuito), *Root Directory* `server`, *Build* `npm install`, *Start* `npm start`, variables de entorno de `.env.example`.

Consideraciones del plan gratuito:

- **Se duerme** tras ~15 min sin tráfico y tarda ~1 min en despertar. **Antes de la defensa, abre `/api/v1/salud`** desde el teléfono.
- **Disco efímero:** `data/db/` se reinicia en cada redeploy → vuelve a la semilla. Aceptable para la demo; si se necesita persistencia real, cambiar el repositorio por MongoDB Atlas (gratuito) sin tocar controladores ni servicios.

Cuando la API esté publicada, el Integrante 1 coloca la URL en `CONFIG.API_BASE_URL` de `client/js/config.js`.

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
| **A0** | Este contrato congelado + `seed/*.json` | Todos | Fase 0 |
| **A1** | Estructura de `server/`, `GET salud/catálogo/técnicos/clientes`, CORS | I1 (caché TTL), I4 (cotizador) | Fin de fase 1 |
| **A2** | `POST /ordenes` idempotente con validaciones RN-01/03/05 | I2 (outbox), I3 (sync) | Inicio de fase 2 |
| **A3** | Despliegue HTTPS público | Pruebas en teléfono | Antes del hito M2 |
| **A4** | `GET /ordenes` (filtros, sin fotos), `GET /ordenes/:folio`, `POST .../movimientos` (RN-06, transiciones), `405` RN-07 | I4 (taller), I3 (sync de movimientos), I1 (Network First) | Inicio de fase 3 |

Ramas de la API: `feat/api-estructura`, `feat/api-catalogos`, `feat/api-ordenes`, `feat/api-movimientos`, `chore/api-deploy` (ver [flujo-de-ramas](../04-proceso/flujo-de-ramas.md)).
