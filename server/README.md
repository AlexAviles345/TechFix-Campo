# API de TechFix Campo

API REST propia para recibir las órdenes offline de la PWA, consultar la carga del taller y registrar cambios de estatus. La implementación sigue el contrato de [`.docs/03-api/contrato-api.md`](../.docs/03-api/contrato-api.md).

## Restricciones respetadas

- Node.js 20 y Express 4.
- Promesas con `.then()` y `.catch()`; no se usa `async`/`await`.
- Fechas como epoch en milisegundos.
- Importes calculados y comparados en centavos enteros.
- MySQL 8.4 LTS con tablas InnoDB, consultas parametrizadas y transacciones.
- Sin autenticación, porque está fuera del alcance de la actividad.

## Ejecución local

Requisitos: Node.js 20 o superior, npm y Docker para levantar MySQL localmente.

El repositorio incluye `.npmrc` con `https://registry.npmmirror.com/` como mirror. La opción `replace-registry-host=always` también redirige las URLs resueltas que ya estén guardadas en `package-lock.json`, por lo que `npm install`, `npm ci`, Docker y Jenkins no necesitan acceder a `registry.npmjs.org`.

```bash
cd server
cp .env.example .env
npm install
docker volume create techfix-mysql-datos
docker compose --env-file .env up -d mysql
npm run dev
```

La API queda disponible en `http://localhost:3000/api/v1`.

Variables de `server/.env`:

| Variable | Ejemplo | Uso |
|---|---|---|
| `PORT` | `3000` | Puerto HTTP. |
| `CORS_ORIGINS` | `http://localhost:8080` | Orígenes permitidos, separados por comas. Deben coincidir exactamente. |
| `DB_HOST` | `127.0.0.1` | Host local; dentro de Compose se reemplaza por `mysql`. |
| `DB_PORT` | `3306` | Puerto interno de MySQL. |
| `DB_NAME` | `techfix_campo` | Base creada por el contenedor. |
| `DB_USER` | `techfix` | Usuario de la aplicación. |
| `DB_PASSWORD` | `techfix_local` | Única contraseña de MySQL; usar un secreto fuerte en producción. |
| `DB_CONNECTION_LIMIT` | `10` | Máximo de conexiones del pool. |

Al primer arranque, la API crea cinco tablas (`catalogo_servicios`, `tecnicos`, `clientes`, `ordenes`, `movimientos`) e importa `data/seed/*.json` únicamente cuando las tablas están vacías. La operación posterior ocurre exclusivamente en MySQL.

## Organización por módulos

El código de cada entidad está agrupado verticalmente en `src/modules/`:

```text
src/modules/
├── catalogo/   catalogo.routes.js · catalogo.controller.js · catalogo.service.js · catalogo.repository.js
├── clientes/   clientes.routes.js · clientes.controller.js · clientes.service.js · clientes.repository.js
├── tecnicos/   tecnicos.routes.js · tecnicos.controller.js · tecnicos.service.js · tecnicos.repository.js
├── ordenes/    ordenes.routes.js · ordenes.controller.js · ordenes.service.js · ordenes.repository.js
└── salud/      salud.routes.js · salud.controller.js
```

Dentro de un módulo, la dirección es `routes → controller → service → repository`. La infraestructura compartida permanece fuera de los módulos en `common/`, `database/`, `middlewares/` y `docs/`.

`common/` separa responsabilidades transversales: `http/` contiene los DTO y el manejador de respuestas, `errors/` el error HTTP controlado y `validation/` los validadores reutilizables.

## Swagger y OpenAPI

- Interfaz Swagger UI: `http://localhost:3000/api-docs/`
- Contrato OpenAPI JSON: `http://localhost:3000/api-docs.json`
- Fuente versionada: `src/docs/openapi.js`

Swagger describe parámetros, cuerpos, esquemas, ejemplos, códigos HTTP y reglas de error de todos los endpoints. El botón **Try it out** utiliza el mismo servidor que publica la documentación.

## Endpoints

| Método | Ruta | Descripción | Estrategia del cliente |
|---|---|---|---|
| `GET` | `/api/v1/salud` | Salud usada por Jenkins y por la revisión previa a la defensa. | Network Only |
| `GET` | `/api/v1/catalogo-servicios` | Tarifas y tiempos de servicio. | Cache First, TTL 12 h |
| `GET` | `/api/v1/tecnicos?activo=true` | Técnicos, con filtro opcional. | Cache First, TTL 24 h |
| `GET` | `/api/v1/clientes?frecuente=true` | Clientes, con filtro opcional. | Cache First, TTL 24 h |
| `GET` | `/api/v1/ordenes` | Historial filtrable, sin fotografías base64. | Network First, FIFO 25 |
| `GET` | `/api/v1/ordenes/:folio` | Orden completa con fotografías y movimientos. | Network First, FIFO 25 |
| `POST` | `/api/v1/ordenes` | Alta idempotente por `folioOrden`. | Outbox / Background Sync |
| `POST` | `/api/v1/ordenes/:folio/movimientos` | Cambio de estatus idempotente por `idMovimiento`. | Outbox / Background Sync |
| `PUT`, `PATCH`, `DELETE` | `/api/v1/ordenes/:folio` | Bloqueados por RN-07. | Respuesta `405` |

Los filtros de `GET /ordenes` son `estatus`, `numeroSerie`, `desde`, `idTecnico` y `limite` (máximo 100).

## Respuestas y errores

Éxito:

```json
{
  "error": false,
  "statusCode": 200,
  "message": "Operación exitosa.",
  "data": {}
}
```

Error:

```json
{
  "error": true,
  "statusCode": 422,
  "timestamp": 1764772320000,
  "path": "/api/v1/ordenes",
  "method": "POST",
  "message": "La orden requiere un anticipo mínimo del 30 %.",
  "errorCode": "RN-05",
  "details": []
}
```

Los errores de validación pueden incluir `errors`, agrupado por campo. La API conserva el código HTTP real para que el Outbox distinga rechazos `4xx` de fallos temporales `5xx`; nunca devuelve `stack` al cliente.

| HTTP | Uso principal | Tratamiento del cliente |
|---|---|---|
| `200` | GET correcto o POST idempotente repetido | Sincronizado |
| `201` | Orden o movimiento creado | Sincronizado |
| `400` | Estructura, JSON o filtros inválidos | Rechazado |
| `404` | Orden inexistente | Rechazado |
| `405` | Edición bloqueada por RN-07 | Rechazado |
| `409` | Folio en conflicto o transición inválida | Rechazado |
| `413` | Cuerpo mayor a 5 MB | Rechazado |
| `422` | Violación de RN-01, RN-03, RN-05 o RN-06 | Rechazado |
| `5xx` | Error temporal del servidor | Pendiente para reintento |

## Verificación

```bash
npm run check:async
npm test
npm run test:mysql
```

`npm test` usa dobles de repositorio en memoria y cubre el contrato HTTP sin requerir infraestructura. `npm run test:mysql` usa las variables de `.env` para comprobar conexión, esquema, semillas y mapeos contra el contenedor real.

## Despliegue

- `Dockerfile`: imagen de producción Node 20 Alpine.
- `docker-compose.yml`: API y MySQL unidos por la red privada `techfix-internal`, más el volumen externo `techfix-mysql-datos`. La API también usa la red bridge `techfix-public` para publicar su puerto en el host; MySQL permanece sólo en la red interna.
- `Jenkinsfile`: verificación, pruebas, reconstrucción y comprobación de salud.
- `deploy/environment/`: plantillas de Nginx y Certbot para EC2.

El procedimiento de infraestructura completo está en [despliegue-ec2-jenkins-nginx.md](../.docs/03-api/despliegue-ec2-jenkins-nginx.md).
