# Despliegue de la API en EC2 con Jenkins y Nginx

> **Responsable:** administrador del repositorio. Corresponde a la fase **A3** de [arquitectura-servidor](./arquitectura-servidor.md#fases-de-la-api-alineadas-al-plan-del-equipo). Los 4 integrantes no participan en este despliegue: solo usan la URL final.

Este documento describe cómo publicar la API en una instancia EC2:

- **Docker y Docker Compose** para construir y levantar la API.
- **Jenkins** para el despliegue continuo: pipeline declarativo disparado por un webhook de GitHub, con el `.env` guardado como *Secret file*.
- **Nginx** como proxy inverso con HTTPS: certificado de Let's Encrypt emitido con Certbot para un subdominio de DuckDNS apuntado a una IP elástica.

Los datos operativos viven en MySQL 8.4 LTS dentro de un contenedor privado. Un volumen Docker externo conserva `/var/lib/mysql` entre despliegues. Los JSON de `server/data/seed/` se usan únicamente para poblar tablas vacías en el primer arranque.

## Qué cambia y qué no cambia para la actividad

La actividad exige que **la PWA** esté en GitHub Pages. La API la deja libre ("simulada o propia"). Este despliegue solo afecta a dónde vive la API:

| Requisito de [actividad_Inicial](../actividad_Inicial.md) | Efecto de este despliegue |
|---|---|
| Producción del cliente en GitHub Pages bajo HTTPS con rutas `./` | **Ninguno.** `client/` se sigue publicando con GitHub Actions. Jenkins no toca `client/`. |
| 100 % Vanilla JS, cero `async/await` | **Ninguno** en el cliente. Docker, Jenkins y Nginx son infraestructura del servidor, no librerías de la PWA. El pipeline vuelve a verificar que no haya `async/await` en `server/src`. |
| Funcionar en Android e iOS | El certificado es de Let's Encrypt, en el que confían ambos sistemas. Una API `http://` sería bloqueada por *mixed content*. |
| Offline-first, Outbox y Background Sync | **Ninguno.** Si la instancia está apagada, las órdenes se quedan `pendiente` y se sincronizan cuando la API vuelve. Es el comportamiento que la actividad pide demostrar. |
| Demostración en la defensa | Mejora respecto a un hosting gratuito: EC2 no "se duerme". El riesgo nuevo es olvidar encender la instancia (ver [Checklist](#checklist)). |

Lo único del cliente que depende de esto es **una constante**: `CONFIG.API_BASE_URL` (ver [Conectar la PWA](#d9--conectar-la-pwa)).

## Arquitectura del despliegue

```text
[Equipo local] -- merge del PR de release a main --> [GitHub: <usuario>/TechFix-Campo]
                                                        |                         |
                                          GitHub Actions|                         | webhook (push)
                                                        v                         v
                              +---------------------------+   +--------------------------------------------------+
                              | GitHub Pages              |   | EC2 Ubuntu (IP elástica + DuckDNS)               |
                              | https://<usuario>.github  |   |                                                  |
                              |   .io/TechFix-Campo/      |   |  Jenkins :8080 (systemd)                         |
                              | sirve solo client/        |   |   job techfix-api -> server/Jenkinsfile          |
                              +-------------+-------------+   |   Secret file 'techfix-api-env'                  |
                                            |                 |        | docker compose (proyecto techfix)       |
                                  descarga la PWA             |        v                                         |
                                            v                 |  techfix-api (Node) :3000 -> mysql:3306           |
                              +---------------------------+   |  techfix-mysql (MySQL 8.4, red interna)          |
                              | Teléfono (PWA instalada)  |   |        ^                                         |
                              |  fetch HTTPS a la API     |---|--> nginx :443 /api/ --> host.docker.internal:3000|
                              +---------------------------+   |  volumen externo techfix-mysql-datos             |
                                                              |    nginx :80 -> 301 a HTTPS + desafío ACME       |
                                                              |    certbot (renueva cada 12 h)                   |
                                                              |    (~/environment, montado a mano una vez)       |
                                                              +--------------------------------------------------+
```

| Pieza | Quién la administra | Nota |
|---|---|---|
| `techfix-api` (contenedor Node) | **Jenkins**, con `server/docker-compose.yml` | Se recrea en cada despliegue |
| `techfix-mysql` (MySQL 8.4) | **Jenkins/Compose** | No publica `3306`; sólo la API accede por la red interna |
| Volumen `techfix-mysql-datos` | Manual, se crea una vez (`external: true`) | Conserva `/var/lib/mysql` aunque Compose recree los contenedores |
| `nginx` + `certbot` en `~/environment` | Manual, una vez | Independientes del pipeline |
| Jenkins | Servicio `systemd` de Ubuntu | Arranca solo con la instancia |

## Archivos que se versionan en `server/`

```text
server/
├── Dockerfile                    Imagen de la API
├── .dockerignore
├── docker-compose.yml            Servicios techfix-api + techfix-mysql; lo usa Jenkins
├── Jenkinsfile                   Pipeline; en Jenkins, Script Path = server/Jenkinsfile
├── package-lock.json             Necesario para npm ci
└── deploy/
    └── environment/              Plantillas que se copian UNA vez a ~/environment en EC2 (Jenkins no las usa)
        ├── docker-compose.yml    nginx + certbot
        └── nginx/
            ├── default.http.conf           Arranque por HTTP para emitir el certificado
            └── default.https.conf.example  Configuración final con HTTPS y proxy /api/
```

El `.env` de producción **no** se versiona: vive en Jenkins como credencial ([Variables y el `.env` de producción](#variables-y-el-env-de-producción)).

### `server/Dockerfile`

```dockerfile
# Imagen base ligera con Node 20 LTS
FROM node:20-alpine

WORKDIR /app

# Primero las dependencias y el mirror, para aprovechar la caché de capas
COPY package*.json .npmrc ./
RUN npm ci --omit=dev

# Código y datos semilla (los datos operativos viven en MySQL)
COPY src ./src
COPY data/seed ./data/seed

EXPOSE 3000

# Sin --env-file: en el contenedor las variables llegan desde docker-compose.yml
CMD ["node", "src/index.js"]
```

> `npm start` usa `node --env-file=.env`, y Node termina con error si el archivo no existe. Por eso el contenedor arranca con `node src/index.js` y recibe las variables desde Compose. En local, `npm run dev` sigue usando `server/.env`.

### `server/.dockerignore`

```text
node_modules
.env
test
scripts
Dockerfile
docker-compose.yml
Jenkinsfile
deploy
```

### `server/docker-compose.yml`

```yaml
services:
  mysql:
    image: mysql:8.4
    container_name: techfix-mysql
    restart: unless-stopped
    environment:
      MYSQL_DATABASE: ${DB_NAME}
      MYSQL_USER: ${DB_USER}
      MYSQL_PASSWORD: ${DB_PASSWORD}
      MYSQL_ROOT_PASSWORD: ${DB_PASSWORD}
    command:
      - --character-set-server=utf8mb4
      - --collation-server=utf8mb4_0900_ai_ci
    volumes:
      - techfix-mysql-datos:/var/lib/mysql
    networks:
      - techfix-internal
    healthcheck:
      test: ["CMD-SHELL", "mysqladmin ping -h localhost -u\"$${MYSQL_USER}\" -p\"$${MYSQL_PASSWORD}\" --silent"]
      interval: 10s
      timeout: 5s
      retries: 12
      start_period: 30s

  techfix-api:
    image: techfix-api:v1.0
    build:
      context: .
    container_name: techfix-api
    restart: unless-stopped
    environment:
      PORT: ${PORT}
      CORS_ORIGINS: ${CORS_ORIGINS}
      DB_HOST: mysql
      DB_PORT: 3306
      DB_NAME: ${DB_NAME}
      DB_USER: ${DB_USER}
      DB_PASSWORD: ${DB_PASSWORD}
      DB_CONNECTION_LIMIT: ${DB_CONNECTION_LIMIT:-10}
    ports:
      - "${PORT}:${PORT}"
    networks:
      - techfix-internal
      - techfix-public
    depends_on:
      mysql:
        condition: service_healthy

volumes:
  techfix-mysql-datos:
    external: true

networks:
  techfix-public:
    name: techfix-public
    driver: bridge
  techfix-internal:
    name: techfix-internal
    driver: bridge
    internal: true
```

| Línea | Por qué |
|---|---|
| `context: .` | Compose resuelve las rutas respecto a la carpeta del archivo, así que `.` es `server/` aunque Jenkins lo invoque desde la raíz del repo. |
| `restart: unless-stopped` | Si EC2 se reinicia, MySQL y la API se levantan solos. |
| `ports: "${PORT}:${PORT}"` | Nginx llega al puerto **del host** con `host.docker.internal`. El puerto `3000` **no** se abre en el grupo de seguridad: solo Nginx lo usa. |
| MySQL sin `ports` | `3306` sólo existe dentro de la red de Compose; no se abre en el host ni en el grupo de seguridad. |
| `techfix-internal` | Compose crea una red bridge aislada (`internal: true`) para que sólo la API llegue a MySQL mediante el hostname `mysql`. |
| `techfix-public` | Red bridge adicional de la API que permite publicar `${PORT}` en el host. MySQL permanece únicamente en `techfix-internal`. Conectar la API sólo a una red interna impide publicar el puerto y hace fallar la comprobación de salud desde Jenkins. |
| `depends_on: service_healthy` | La API no arranca hasta que MySQL acepta conexiones. |
| Volumen `external: true` | Compose no lo borra; tablas y órdenes sobreviven a `docker compose down`. |

### `server/Jenkinsfile`

Las 4 etapas centrales (parar, eliminar imágenes, construir y levantar) van rodeadas de dos más: **Verificar** al inicio, para que un `async/await` no tumbe la API en producción, y **Comprobar salud** al final, para que el build solo quede en verde si la API responde.

```groovy
pipeline {
    agent any

    environment {
        COMPOSE_PROJECT_NAME = 'techfix'
        COMPOSE_FILE = 'server/docker-compose.yml'
        ENV_FILE = credentials('techfix-api-env')
    }

    stages {
        stage('Verificar') {
            steps {
                echo 'Verificando restricciones y pruebas de la API...'
                sh '''
                    if grep -rnE "\\basync\\b|\\bawait\\b" server/src --include=*.js; then
                        echo "Se encontró async/await: el despliegue se cancela"
                        exit 1
                    fi
                    docker run --rm \
                        -v "$WORKSPACE/server:/origen:ro" \
                        -w /tmp/api \
                        node:20-alpine \
                        sh -c 'cp -R /origen/. . && npm ci && npm test'
                '''
            }
        }

        stage('Parar servicios') {
            steps {
                echo 'Deteniendo contenedores...'
                sh '''
                    docker compose -p ${COMPOSE_PROJECT_NAME} -f ${COMPOSE_FILE} --env-file ${ENV_FILE} down || true
                '''
            }
        }

        stage('Eliminar imagenes') {
            steps {
                echo 'Eliminando únicamente la imagen anterior de la API'
                sh '''
                    docker rmi techfix-api:v1.0 || true
                '''
            }
        }

        stage('Construir imágenes') {
            steps {
                echo 'Generando nuevas imágenes...'
                sh '''
                    docker compose -p ${COMPOSE_PROJECT_NAME} -f ${COMPOSE_FILE} --env-file ${ENV_FILE} build --no-cache
                '''
            }
        }

        stage('Levantar servicios') {
            steps {
                echo 'Generando contenedores...'
                sh '''
                    docker compose -p ${COMPOSE_PROJECT_NAME} -f ${COMPOSE_FILE} --env-file ${ENV_FILE} up -d --force-recreate
                '''
            }
        }

        stage('Comprobar salud') {
            steps {
                echo 'Esperando a que MySQL y la API respondan...'
                sh '''
                    for i in $(seq 1 20); do
                        MYSQL_STATUS=$(docker inspect --format='{{.State.Health.Status}}' techfix-mysql 2>/dev/null || true)
                        if [ "$MYSQL_STATUS" = "healthy" ] && curl -fsS http://localhost:3000/api/v1/salud; then
                            exit 0
                        fi
                        sleep 3
                    done
                    echo "MySQL o la API no alcanzaron un estado saludable"
                    docker logs --tail 100 techfix-mysql || true
                    docker logs --tail 100 techfix-api || true
                    exit 1
                '''
            }
        }
    }

    post {
        success {
            echo 'Despliegue de la API finalizado'
        }

        failure {
            echo 'Ocurrió un error en el despliegue de la API'
        }
    }
}
```

Notas:

- `\\b` lleva doble barra porque Groovy interpreta `\b` dentro de `'''...'''`. El shell recibe `\b`, que es el límite de palabra de `grep`.
- `down` no borra `techfix-mysql-datos`, así que las tablas sobreviven a cada despliegue.
- La imagen oficial de MySQL no se elimina en cada build; Jenkins reconstruye únicamente `techfix-api:v1.0`.
- La API está caída entre "Parar servicios" y "Levantar servicios" (unos segundos). Las órdenes que lleguen en ese intervalo no se pierden: el cliente las deja `pendiente` y las reintenta.

### `server/deploy/environment/docker-compose.yml`

Nginx y Certbot van en un Compose aparte, que Jenkins no toca:

```yaml
services:
  nginx:
    image: nginx:latest
    container_name: nginx
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/default.conf:/etc/nginx/conf.d/default.conf:ro
      - ./certbot/conf:/etc/letsencrypt:ro
      - ./certbot/www:/var/www/certbot:ro
    extra_hosts:
      - "host.docker.internal:host-gateway"

  certbot:
    image: certbot/certbot:latest
    container_name: certbot
    restart: unless-stopped
    volumes:
      - ./certbot/conf:/etc/letsencrypt
      - ./certbot/www:/var/www/certbot
    entrypoint: /bin/sh
    command: >
      -c 'while :; do
        certbot renew --webroot -w /var/www/certbot;
        sleep 12h;
      done'
```

### `server/deploy/environment/nginx/default.http.conf`

Solo sirve para el primer arranque, antes de tener certificado:

```nginx
server {
    listen 80;
    server_name <subdominio>.duckdns.org;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        default_type text/plain;
        return 200 "Servidor HTTP funcionando";
    }
}
```

### `server/deploy/environment/nginx/default.https.conf.example`

```nginx
server {
    listen 80;
    server_name <subdominio>.duckdns.org;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl;
    server_name <subdominio>.duckdns.org;

    ssl_certificate /etc/letsencrypt/live/<subdominio>.duckdns.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/<subdominio>.duckdns.org/privkey.pem;

    # Igual que express.json({ limit: '5mb' }). El default de Nginx es 1m: con 3 fotos responde 413.
    client_max_body_size 5m;

    location /api/ {
        proxy_pass http://host.docker.internal:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api-docs {
        proxy_pass http://host.docker.internal:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        return 404;
    }
}
```

**Ojo con la barra final de `proxy_pass`:**

- Con barra final (`proxy_pass http://host.docker.internal:3000/;`) Nginx quita el prefijo de la `location` (`/api/v1/salud` → `/v1/salud`) y la API respondería `404`.
- Por eso aquí va **sin** barra final, a propósito. La API ya expone sus rutas bajo `/api/v1`, así que el prefijo debe llegar intacto: `/api/v1/salud` → `http://host.docker.internal:3000/api/v1/salud`.

**CORS lo resuelve solo Express** (`cors()` en `app.js`). Nginx no agrega cabeceras `Access-Control-*`; si las agregara, saldrían duplicadas y el navegador rechazaría la respuesta.

## Variables y el `.env` de producción

El `.env` de producción nunca viaja por Git: Jenkins lo entrega al pipeline como credencial. La credencial se registra en el paso [D7](#d7--crear-el-job-registrar-credenciales-y-el-webhook).

| Dónde | Archivo | ¿Se sube a Git? |
|---|---|---|
| Local (desarrollo) | `server/.env`, copia de `server/.env.example` | No (`.gitignore`) |
| Repositorio | `server/.env.example` | Sí (plantilla) |
| Jenkins | Credencial **Secret file** con ID **`techfix-api-env`** | No |

Contenido del archivo que se sube a Jenkins:

```dotenv
PORT=3000
CORS_ORIGINS=https://<usuario>.github.io
DB_NAME=techfix_campo
DB_USER=techfix
DB_PASSWORD=<contraseña-larga-de-mysql>
DB_CONNECTION_LIMIT=10
```

- `CORS_ORIGINS` en producción lleva **solo** el origen de GitHub Pages: esquema y host, sin `/TechFix-Campo/` ni barra final. `http://localhost:8080` se queda en el `.env` local.
- `DB_HOST` y `DB_PORT` no van en el secreto: Compose los fija como `mysql` y `3306` dentro de la red privada.
- `DB_PASSWORD` es la única contraseña de MySQL: Compose la asigna al usuario de la API y a `root` durante la inicialización. Debe ser larga, exclusiva para esta instancia y nunca versionarse.
- MySQL aplica esa contraseña al crear el volumen por primera vez; cambiar después el Secret file no modifica usuarios dentro de una base ya inicializada.
- Para cambiar un valor que no sea la contraseña, sube el archivo de nuevo en la misma credencial de Jenkins y pulsa **Construir ahora**. No hace falta hacer commit.
- Si `PORT` cambia, también cambia el `proxy_pass` de Nginx y el `curl` de la etapa "Comprobar salud". Lo más simple es dejarlo en `3000`.

## Procedimiento

Usa la columna que te corresponda:

- **A. Instancia nueva:** sigue todos los pasos.
- **B. Reutilizar una instancia existente:** una que ya tenga Jenkins, Docker y `~/environment` con Nginx y certificado. Sáltate los pasos marcados "ya hecho".

| Paso | A. Instancia nueva | B. Reutilizar una existente |
|---|---|---|
| D1 · Instancia EC2 | Hacer | Ya hecho |
| D2 · Git y Docker | Hacer | Ya hecho |
| D3 · Jenkins, `/tmp` y grupo `docker` | Hacer | Ya hecho |
| D4 · IP elástica y DuckDNS | Hacer | Ya hecho. Puedes usar el mismo subdominio |
| D5 · Grupo de seguridad | Hacer | Ya hecho (80, 443 y 8080 abiertos) |
| D6 · Nginx y certificado | Hacer completo | Solo agregar `client_max_body_size` y `location /api/` al bloque `443` existente, y recargar |
| D7 · Job, credenciales y webhook | Hacer | Hacer (es un job nuevo: `techfix-api`) |
| D8 · Volumen y primer despliegue | Hacer | Hacer |
| D9 · Conectar la PWA | Hacer | Hacer |

Con la opción B, el bloque `location /api/` convive con las `location` que ya existan, siempre que ninguna use el prefijo `/api/`.

### D1 · Instancia EC2

En **EC2 → Instancias → Lanzar instancia**:

- Ubuntu Server LTS, `t3.small`, volumen `gp3` de 30 GiB.
- Par de claves RSA `.pem`.
- Grupo de seguridad con SSH (`22`).

Conexión desde CloudShell:

```bash
cd certs/
chmod 400 "<llave>.pem"
ssh -i "<llave>.pem" ubuntu@DNS_PUBLICO_EC2
```

### D2 · Git y Docker

Instala, desde el repositorio oficial de Docker, `git`, `docker-ce`, `docker-ce-cli`, `containerd.io`, `docker-buildx-plugin` y `docker-compose-plugin`. Después ejecuta `sudo usermod -aG docker $USER` y vuelve a entrar por SSH.

### D3 · Jenkins, `/tmp` y grupo `docker`

Instala Jenkins:

- OpenJDK 21 y Jenkins LTS como servicio (`:8080`).
- Desbloqueo con `initialAdminPassword`, plugins sugeridos y usuario administrador.
- Plugin **GitHub Integration**.

Después prepara la instancia para que Jenkins pueda construir con Docker:

```bash
# /tmp a 2 GB: en caliente y de forma permanente con /etc/systemd/system/tmp.mount
sudo mount -o remount,size=2G /tmp
sudo nano /etc/systemd/system/tmp.mount     # contenido: bloque de abajo
sudo systemctl daemon-reload
sudo systemctl enable tmp.mount
df -h /tmp

# Jenkins debe poder usar Docker sin sudo
sudo usermod -aG docker jenkins
sudo systemctl restart jenkins
```

Contenido de `/etc/systemd/system/tmp.mount`:

```ini
[Unit]
Description=Temporary Directory
Before=local-fs.target

[Mount]
What=tmpfs
Where=/tmp
Type=tmpfs
Options=mode=1777,nosuid,nodev,size=2G

[Install]
WantedBy=local-fs.target
```

### D4 · IP elástica y DuckDNS

1. **EC2 → Direcciones IP elásticas → Asignar**. Después, **Acciones → Asociar** a la instancia.
2. **Administrar Jenkins → System → Jenkins Location:** pon `http://<IP_ELASTICA>:8080/`.
3. En [DuckDNS](https://www.duckdns.org/), crea el subdominio y apúntalo a la IP elástica.
4. Comprueba desde otra máquina que el nombre resuelve:

   ```bash
   nslookup <subdominio>.duckdns.org
   ```

**Elige el subdominio en la fase 0**, aunque la infraestructura se monte después. Así el Integrante 1 deja la URL de producción en `config.js` desde el principio (ver [Conectar la PWA](#d9--conectar-la-pwa)).

### D5 · Grupo de seguridad

| Puerto | Uso | Origen |
|---|---|---|
| `22` | SSH | Tu origen administrativo |
| `80` | Redirección a HTTPS y desafío HTTP-01 de Let's Encrypt (también en las renovaciones) | `0.0.0.0/0` |
| `443` | API por HTTPS | `0.0.0.0/0` |
| `8080` | Jenkins y recepción del webhook de GitHub | `0.0.0.0/0` |
| `3000` | **No se abre.** Solo Nginx llega a la API desde dentro de la instancia. | — |
| `3306` | **No se abre ni se publica.** Sólo `techfix-api` llega a MySQL por la red de Compose. | — |

Como Jenkins queda expuesto en `8080`, usa una contraseña de administrador fuerte y no crees usuarios anónimos.

### D6 · Nginx y certificado

Los pasos 1 a 4 son de la opción A. Para la opción B, ve directo al paso 5.

1. **Crear `~/environment`.** Copia ahí la plantilla `server/deploy/environment/docker-compose.yml` y, como `nginx/default.conf`, la plantilla `default.http.conf`. Sustituye `<subdominio>` en ambas.

   ```bash
   mkdir -p ~/environment && cd ~/environment
   mkdir -p nginx certbot/conf certbot/www
   nano docker-compose.yml
   nano nginx/default.conf
   ```

2. **Levantar Nginx por HTTP y comprobarlo** desde otra máquina; debe responder `Servidor HTTP funcionando`:

   ```bash
   docker compose config --quiet
   docker compose up -d nginx
   curl -fsS http://<subdominio>.duckdns.org/
   ```

3. **Emitir el certificado:**

   ```bash
   docker compose run --rm --entrypoint certbot certbot certonly \
     --webroot --webroot-path /var/www/certbot \
     --email <tu-correo> --agree-tos --no-eff-email \
     -d <subdominio>.duckdns.org
   docker compose up -d certbot
   ```

4. **Pasar a HTTPS.** Respalda la configuración HTTP y reemplaza `nginx/default.conf` con el contenido de `default.https.conf.example`. Sustituye las 4 apariciones de `<subdominio>`.

   ```bash
   cp nginx/default.conf "nginx/default.conf.http.$(date +%Y%m%d-%H%M%S).bak"
   nano nginx/default.conf
   ```

5. **Opción B:** en el bloque `server { listen 443 ssl; ... }` que ya existe, agrega `client_max_body_size 5m;` y los bloques `location /api/` y `location /api-docs` de la plantilla.

6. **Validar y recargar:**

   ```bash
   docker compose exec nginx nginx -t && docker compose exec nginx nginx -s reload
   ```

7. **Recarga tras cada renovación.** El contenedor `certbot` renueva el certificado, pero Nginx sigue usando el anterior hasta que se recarga. Programa una recarga diaria en el crontab de root:

   ```bash
   sudo crontab -e
   # agregar la línea:
   0 4 * * * docker exec nginx nginx -s reload
   ```

Hasta el primer despliegue de la API (D8), `https://<subdominio>.duckdns.org/api/v1/salud` responde `502 Bad Gateway`. Es lo esperado: Nginx ya funciona, pero todavía no hay nada en el puerto `3000`.

### D7 · Crear el job, registrar credenciales y el webhook

1. **Token de GitHub.** Solo es obligatorio si el repositorio es privado; con uno público, Jenkins clona sin credencial.
   - Crea un PAT *classic* `JENKINS-TOKEN` (`repo`, `admin:repo_hook`).
   - En Jenkins, regístralo como **Username with password** con el ID `GITHUB_TOKEN`.
2. **Secret file.** En **Administrar Jenkins → Credentials → (global) → Add Credentials → Secret file**, sube el `.env` de producción ([Variables y el `.env` de producción](#variables-y-el-env-de-producción)). El **ID** debe ser **`techfix-api-env`**, letra por letra igual que en el `Jenkinsfile`.
3. **Job.** Crea **Nueva tarea → `techfix-api` → Pipeline** y configúralo así:

   | Campo | Valor |
   |---|---|
   | Triggers | **GitHub hook trigger for GITScm polling** |
   | Definition | Pipeline script from SCM |
   | SCM | Git |
   | Repository URL | `https://github.com/<usuario>/TechFix-Campo.git` |
   | Credentials | `GITHUB_TOKEN` (si aplica) |
   | Branch Specifier | `*/main` |
   | Script Path | **`server/Jenkinsfile`** (no está en la raíz) |

4. **Webhook.** En GitHub, entra a **Settings → Webhooks → Add webhook** del repositorio:

   | Campo | Valor |
   |---|---|
   | Payload URL | `http://<subdominio>.duckdns.org:8080/github-webhook/` (con la barra final) |
   | Content type | `application/json` |
   | Events | Just the push event |

   Comprueba que GitHub muestre **Last delivery was successful**.

**Por qué `*/main`:** `main` es producción en el [flujo-de-ramas](../04-proceso/flujo-de-ramas.md). El webhook avisa de cualquier `push`, también los de `develop`, pero Jenkins solo construye si hay commits nuevos en `main`. Esos commits llegan con el PR de release, que a la vez publica el cliente en Pages. Cliente y API salen juntos en cada versión.

### D8 · Volumen y primer despliegue

En EC2 (una sola vez):

```bash
docker volume create techfix-mysql-datos
```

Para el primer despliegue, pulsa **Construir ahora** en el job `techfix-api`. Las etapas esperadas son *Checkout SCM → Verificar → Parar servicios → Eliminar imagenes → Construir imágenes → Levantar servicios → Comprobar salud*, todas en verde.

Verificación:

```bash
# En EC2
docker ps                                   # nginx, certbot, techfix-mysql y techfix-api en Up
docker inspect --format='{{.State.Health.Status}}' techfix-mysql   # healthy
docker logs techfix-api                     # creó esquema e importó semillas si las tablas estaban vacías
docker exec techfix-mysql sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -e "SHOW TABLES;"'

# Desde fuera
curl -i https://<subdominio>.duckdns.org/api/v1/salud
curl -i http://<subdominio>.duckdns.org/api/v1/salud          # 301 hacia https

# CORS: debe incluir Access-Control-Allow-Origin con tu origen de Pages
curl -i -H "Origin: https://<usuario>.github.io" https://<subdominio>.duckdns.org/api/v1/catalogo-servicios

# Preflight del POST (el navegador lo envía por Content-Type: application/json)
curl -i -X OPTIONS https://<subdominio>.duckdns.org/api/v1/ordenes \
  -H "Origin: https://<usuario>.github.io" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type"
```

> El manejador de `405` (RN-07) para `PUT`/`PATCH`/`DELETE` **no** debe atrapar `OPTIONS`. Si lo hace, el preflight falla y ningún `POST` sale del navegador.

### D9 · Conectar la PWA

URL productiva del proyecto: `https://techfix-campo.duckdns.org/api/v1`.
El origen de la PWA es `https://alexaviles345.github.io`; se recomienda escribirlo así, en minúsculas, en `CORS_ORIGINS`. La API compara los orígenes sin distinguir mayúsculas, conservando la validación del esquema, host y puerto.

La URL de la API queda **escrita en `client/js/config.js`**. GitHub Pages solo sirve archivos estáticos: no hay variables de entorno en tiempo de ejecución. Esto lo implementa el Integrante 1 en T0.2 ([integrante-1-app-shell-y-cache](../05-integrantes/integrante-1-app-shell-y-cache.md)); el administrador solo le comunica el subdominio:

```javascript
// config.js es worker-safe: self existe tanto en la ventana como en el Service Worker
const ES_LOCAL = self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1';

const CONFIG = {
  API_BASE_URL: ES_LOCAL
    ? 'http://localhost:3000/api/v1'
    : 'https://<subdominio>.duckdns.org/api/v1',
  // ...resto de constantes
};
```

- Que la URL sea pública no es un problema de seguridad: cualquiera la ve en DevTools de todas formas. Lo que protege la API es CORS y sus validaciones.
- `config.js` está en `APP_SHELL`. Si la URL cambia, sube `VERSION` en `sw.js`; si no, los teléfonos siguen usando la URL vieja desde la caché.
- La API está en otro origen, pero el enrutador `fetch` del SW ya la distingue del App Shell ([service-worker-y-cache](../02-arquitectura/service-worker-y-cache.md#enrutador-del-evento-fetch)). No hay que cambiar nada.

## Ciclo de despliegue continuo

```text
PR develop → main (Release vX.Y.Z) fusionado
   ├─ GitHub Actions: verificar → publicar client/ en Pages
   └─ Webhook → Jenkins (techfix-api): Verificar → … → Comprobar salud
```

| Situación | Qué hacer |
|---|---|
| Cambio en la API que los integrantes necesitan antes del siguiente hito | Mientras tanto, trabajan contra la API local (`npm run dev`). Si hace falta en el teléfono, haz un release menor (`v0.2.1`). |
| Error urgente en la API en producción | Rama `hotfix/api-...` desde `main` → PR a `main` → Jenkins redespliega solo ([flujo-de-ramas › Hotfix](../04-proceso/flujo-de-ramas.md#hotfix)). |
| Cambiar `CORS_ORIGINS` u otra variable | Actualiza el Secret file `techfix-api-env` y pulsa **Construir ahora**. |
| Un release que solo toca `client/` | Jenkins también redespliega la API: unos segundos sin servicio, sin efecto para el usuario porque el Outbox reintenta. |

## Operación

```bash
# Logs de la API
docker logs -f techfix-api

# Logs de MySQL
docker logs -f techfix-mysql

# Si la instancia se detuvo: Docker levanta nginx, certbot, MySQL y la API
# por restart: unless-stopped, y Jenkins arranca por systemd. Solo hay que comprobar:
docker ps
docker inspect --format='{{.State.Health.Status}}' techfix-mysql
curl -fsS https://<subdominio>.duckdns.org/api/v1/salud
```

### Reiniciar los datos a la semilla (antes de la defensa)

```bash
# Esta operación borra todas las órdenes del servidor. Ejecutarla sólo de forma intencional.
docker compose -p techfix -f server/docker-compose.yml --env-file <ruta-env> down
docker volume rm techfix-mysql-datos
docker volume create techfix-mysql-datos
# Después pulsa "Construir ahora" en Jenkins. MySQL recrea la base y la API importa seed/*.json.
```

## Errores frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| La API responde desde dentro de `techfix-api`, pero Jenkins no conecta a `localhost:3000`; `docker port techfix-api` no muestra nada | La API está conectada únicamente a una red con `internal: true`, sin publicación efectiva del puerto en el host. | Conectar la API también a `techfix-public` como indica el Compose y redesplegar desde Jenkins. Verificar `docker port techfix-api` y `curl -fsS http://localhost:3000/api/v1/salud`. |
| La orden se queda `pendiente` para siempre y la consola dice *CORS* al enviar fotos | Nginx respondió `413` por el límite de 1 MB. Ese `413` sale sin cabeceras CORS, el navegador lo reporta como error de red y el cliente lo trata como "sin red". | `client_max_body_size 5m;` en el bloque `443`, y recargar Nginx. |
| *Blocked: mixed content* en la consola de la PWA | `API_BASE_URL` empieza con `http://` | Usar `https://<subdominio>.duckdns.org/api/v1`. |
| `No 'Access-Control-Allow-Origin' header` | `CORS_ORIGINS` no coincide exactamente con el origen. Errores típicos: incluir `/TechFix-Campo`, poner una barra final o usar `http`. | Corregir el Secret file y redesplegar. |
| `502 Bad Gateway` | `techfix-api` está detenido o caído | `docker ps -a`, `docker logs techfix-api`, relanzar el job. |
| `404` en todo bajo `/api/` | `proxy_pass` con barra final, que quita `/api` | `proxy_pass http://host.docker.internal:3000;` sin barra. |
| `permission denied ... docker.sock` en Jenkins | `jenkins` no pertenece al grupo `docker` | `sudo usermod -aG docker jenkins && sudo systemctl restart jenkins`. |
| Jenkins aborta: no encuentra la credencial `techfix-api-env` | El ID no coincide letra por letra | Revisar el ID en **Credentials**. |
| `volume "techfix-mysql-datos" declared as external, but could not be found` | Falta el paso D8 | `docker volume create techfix-mysql-datos`. |
| `techfix-mysql` está `unhealthy` | Credenciales incompletas, volumen incompatible o MySQL aún inicializando | Revisar `docker logs techfix-mysql`, las variables `DB_*` y el espacio en disco. |
| La API registra `ECONNREFUSED mysql:3306` | MySQL no está saludable o ambos servicios no usan el mismo Compose | Revisar `docker compose ps`; no sustituir `DB_HOST=mysql` dentro del contenedor. |
| `node: .env: not found` al arrancar el contenedor | El `CMD` usa `npm start` (`--env-file`) | `CMD ["node", "src/index.js"]`. |
| `npm ci` falla en "Construir imágenes" | No se subió `package-lock.json` | Versionarlo junto con `package.json`. |
| GitHub muestra la entrega del webhook en verde, pero no hay build | No hubo commits nuevos en `main`, o el job no tiene el trigger activado | Revisar **Branch Specifier** y **GitHub hook trigger for GITScm polling**. |
| El certificado venció aunque `certbot` está corriendo | Nginx no se recargó tras la renovación | Línea de `crontab` del paso D6 (recarga diaria). |
| El nodo de Jenkins aparece desconectado (*Free Temp Space*) | `/tmp` muy pequeño | `/tmp` a 2 GB (paso D3). |

## Checklist

**Infraestructura (una vez):**

- [ ] EC2 con IP elástica y `<subdominio>.duckdns.org` resolviendo a ella.
- [ ] Grupo de seguridad con `22`, `80`, `443` y `8080`, **sin** `3000` ni `3306`.
- [ ] Jenkins en `:8080` con *GitHub Integration*, `jenkins` en el grupo `docker` y `/tmp` de 2 GB.
- [ ] `~/environment` con `nginx` y `certbot` en `Up`; `nginx -t` correcto; recarga en `crontab`.
- [ ] Volumen `techfix-mysql-datos` creado y contenedor `techfix-mysql` en estado `healthy`.
- [ ] Credencial `techfix-api-env` (*Secret file*) y, si el repo es privado, `GITHUB_TOKEN`.
- [ ] Job `techfix-api`: `*/main`, Script Path `server/Jenkinsfile` y trigger de webhook activo.
- [ ] Webhook con **Last delivery was successful**.

**Cada release:**

- [ ] Build de Jenkins en verde, incluida "Comprobar salud".
- [ ] `https://<subdominio>.duckdns.org/api/v1/salud` responde `200` desde el teléfono.
- [ ] Una orden capturada en el teléfono pasa a `sincronizado`, lo que prueba CORS, preflight y tamaño del body.

**Día de la defensa:**

- [ ] Instancia EC2 **encendida** desde antes y `docker ps` con Nginx, Certbot, MySQL y API en `Up`.
- [ ] Datos reiniciados a la semilla si hubo pruebas ([Reiniciar los datos](#reiniciar-los-datos-a-la-semilla-antes-de-la-defensa)).
