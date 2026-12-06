# Arquitectura del servidor

> **Responsable:** administrador del repositorio. **No** forma parte de las tareas de los 4 integrantes.
> Los integrantes **consumen** el [contrato-api](./contrato-api.md); si necesitan un cambio, abren un Issue con la etiqueta `api` en lugar de tocar `server/`.

La actividad permite "una API REST simulada o propia" y no impone su motor de persistencia. Se implementa una API **propia con MySQL** para demostrar sincronización real, idempotencia, transacciones y rechazos (`4xx`) que alimentan el estado `rechazado`. Esto no modifica la arquitectura offline-first del cliente ni la persistencia IndexedDB exigida por la actividad.

## Stack

| Elemento | Decisión | Motivo |
|---|---|---|
| Runtime | Node.js 20 LTS | Mismo lenguaje que el cliente; `--watch` y `--env-file` nativos. |
| Framework HTTP | Express 4 + `cors` | Las restricciones de cero frameworks aplican a `client/`; el servidor usa lo mínimo necesario. |
| Documentación | OpenAPI 3.0 + Swagger UI | Contrato navegable en `/api-docs/` y JSON en `/api-docs.json`. |
| Persistencia | MySQL 8.4 LTS + `mysql2` | InnoDB aporta transacciones, bloqueo por fila, índices y un volumen persistente en EC2. |
| Asincronía | **Sin `async/await`**, solo promesas (`.then/.catch`) | Coherencia con la actividad; CI y Jenkins revisan `server/src`. |
| Despliegue | Docker Compose + Jenkins + Nginx/HTTPS en EC2 | Compose administra `techfix-api` y `techfix-mysql`; Jenkins redespliega y Nginx expone sólo la API. |

Dependencias de producción: `express`, `cors`, `swagger-ui-express` y `mysql2`.

## Estructura de `server/`

```text
server/
├── package.json             start · dev · test · test:mysql · check:async
├── package-lock.json        Se versiona; las URLs resueltas usan npmmirror
├── .npmrc                   Mirror para instalaciones locales, Docker y Jenkins
├── Dockerfile               Imagen Node 20 Alpine de la API
├── docker-compose.yml       API + MySQL + red interna + volumen externo
├── Jenkinsfile              Verificar → Parar → Construir → Levantar → Salud
├── deploy/environment/      Nginx + Certbot para ~/environment en EC2
├── .env.example             PORT, CORS y credenciales MySQL
├── src/
│   ├── index.js             Inicializa esquema/semillas y arranca Express
│   ├── app.js               CORS, JSON 5 MB, Swagger, rutas y errores
│   ├── common/              Infraestructura transversal organizada por responsabilidad
│   │   ├── http/            DTO de éxito/error y response-handler
│   │   ├── errors/          HttpError para errores controlados
│   │   └── validation/      Validadores reutilizables
│   ├── database/
│   │   ├── mysql.js         Pool mysql2 y helper de transacciones
│   │   └── schema.js        DDL idempotente + importación inicial de seed/*.json
│   ├── modules/             Módulos verticales por entidad
│   │   ├── catalogo/        routes · controller · service · repository
│   │   ├── clientes/        routes · controller · service · repository
│   │   ├── tecnicos/        routes · controller · service · repository
│   │   ├── ordenes/         routes · controller · service · repository
│   │   └── salud/           routes · controller
│   ├── docs/openapi.js      Contrato de Swagger/OpenAPI
│   └── middlewares/         Errores, 404 y logger
├── data/seed/               JSON de catálogo, técnicos, clientes y órdenes
└── test/                    Pruebas HTTP con repositorios dobles en memoria
```

Cada módulo reúne el flujo vertical de su entidad: `route → controller → service → repository`. Los elementos transversales (`common`, `database`, `middlewares` y `docs`) permanecen fuera de `modules/` para evitar dependencias circulares y duplicación.

`common/http/api-success-response.js` y `common/http/api-error-response.js` implementan en JavaScript Vanilla la envoltura uniforme del contrato; `response-handler.js` es el único adaptador que escribe en Express. Los estados HTTP permanecen reales para que el Outbox distinga rechazos `4xx` de fallos reintentables `5xx`; el error público nunca incluye la traza del servidor.

Las dependencias entre módulos se mantienen explícitas. Por ejemplo, `ordenes.service.js` consume el repositorio del catálogo para validar cotizaciones y `ordenes.repository.js` consume el repositorio de clientes para ejecutar el upsert dentro de la misma transacción. Ningún módulo importa controladores o rutas de otro módulo.

## Modelo relacional del servidor

| Tabla | Llave | Contenido e índices principales |
|---|---|---|
| `catalogo_servicios` | `codigo_servicio` | Tarifas, tiempo y garantía. |
| `tecnicos` | `id_tecnico` | Especialidad y `activo`. |
| `clientes` | `id_cliente` | Índices por teléfono y cliente frecuente. |
| `ordenes` | `folio_orden` | Datos consultables en columnas; equipo, cliente, servicios, GPS y prueba funcional preservados en columnas JSON. Índices por estatus, serie, técnico y fechas. |
| `movimientos` | `id_movimiento` | FK a `ordenes`, transición, pago y evidencia de salida; índices por folio, serie y fecha. |

`POST /ordenes` ejecuta el upsert del cliente y el insert de la orden en **una transacción**. `POST .../movimientos` bloquea la orden con `SELECT ... FOR UPDATE` y actualiza saldo/estatus junto con el movimiento en otra transacción. La llave primaria proporciona la segunda barrera de idempotencia ante solicitudes concurrentes.

Al primer arranque, `schema.js` crea las tablas con `CREATE TABLE IF NOT EXISTS`. Sólo si una tabla está vacía importa su colección desde `server/data/seed/`; los reinicios posteriores conservan los datos del volumen MySQL.

## Despliegue

La PWA vive en HTTPS, así que la API también debe tener HTTPS para evitar *mixed content*. El procedimiento completo está en [despliegue-ec2-jenkins-nginx](./despliegue-ec2-jenkins-nginx.md).

| Pieza | Decisión |
|---|---|
| API | Contenedor `techfix-api`, construido desde `server/Dockerfile`. |
| Base de datos | Contenedor oficial `mysql:8.4`, accesible sólo mediante `techfix-internal`. |
| Red privada | Red bridge `techfix-internal` con `internal: true`, creada automáticamente por Compose. |
| Publicación de la API | La API también se conecta a la red bridge `techfix-public` para publicar el puerto 3000 en el host. MySQL sólo pertenece a `techfix-internal`. |
| Datos | Volumen externo `techfix-mysql-datos` montado en `/var/lib/mysql`. |
| Arranque | La API espera el healthcheck de MySQL antes de iniciar. |
| CI/CD | Jenkins sobre `main`, usando `server/Jenkinsfile` y el Secret file `techfix-api-env`. |
| HTTPS | Nginx + Let's Encrypt; `/api/` se dirige al puerto 3000 del host. |
| URL | `https://<subdominio>.duckdns.org/api/v1`. |

MySQL no publica el puerto `3306` en EC2 y no debe abrirse en el grupo de seguridad. Sólo `techfix-api`, conectado a `techfix-internal`, llega mediante el hostname `mysql`.

## Datos semilla

`server/data/seed/` conserva los datos auditables de la demostración:

| Archivo | Contenido |
|---|---|
| `catalogo-servicios.json` | ≥ 8 servicios de cómputo, telefonía y línea blanca. |
| `tecnicos.json` | 3–4 técnicos, uno inactivo. |
| `clientes.json` | Clientes frecuentes con coordenadas. |
| `ordenes.json` | Entregas menor y mayor a 30 días para RN-04. |

Los archivos son sólo la fuente inicial; la operación normal lee y escribe MySQL.

## Fases de la API

| Fase | Entregable |
|---|---|
| **A0** | Contrato, semillas y URL productiva definida. |
| **A1** | Estructura, MySQL, Swagger, salud y catálogos. |
| **A2** | `POST /ordenes` idempotente con RN-01/03/05. |
| **A3** | Docker Compose con API + MySQL, Jenkins, Nginx y Certbot. |
| **A4** | Historial, detalle, movimientos, RN-06 y RN-07. |

La migración de archivos JSON operativos a MySQL y la organización por módulos no cambian endpoints, nombres de campos ni responsabilidades de los integrantes; únicamente ordenan y encapsulan la implementación interna del servidor.
