# Flujo de ramas y releases

Uno de los entregables es un **historial de commits que refleje la contribución real de los 4 integrantes**. Este flujo está pensado para que eso quede evidente y para que nadie rompa el trabajo de otro.

## Ramas permanentes

| Rama | Para qué | Quién escribe | Protección |
|---|---|---|---|
| `main` | Producción. Cada `push` despliega `client/` a GitHub Pages. | Solo vía PR desde `develop` (release) o `hotfix/*`. | PR obligatorio + 1 aprobación + sin `push --force`. |
| `develop` | Integración. Aquí se juntan las ramas de trabajo. | Solo vía PR desde ramas de trabajo. | PR obligatorio + 1 aprobación. |

Configúralo en GitHub → Settings → Branches → *Add branch protection rule* (o *Rulesets*).

## Ramas de trabajo

Formato: `tipo/area-descripcion-corta` (minúsculas, guiones, sin acentos).

| Tipo | Uso | Sale de | Regresa a |
|---|---|---|---|
| `feat/` | Funcionalidad nueva | `develop` | `develop` |
| `fix/` | Corrección de algo ya integrado en `develop` | `develop` | `develop` |
| `refactor/` | Mejorar código existente sin cambiar su comportamiento (ver [guia-de-refactorizacion](./guia-de-refactorizacion.md)) | `develop` | `develop` |
| `docs/` | Solo documentación | `develop` | `develop` |
| `chore/` | Configuración, workflow, iconos, semillas | `develop` | `develop` |
| `hotfix/` | Error urgente en producción | `main` | `main` **y luego** `develop` |
| `release/` | (opcional) Congelar una versión para probarla en teléfonos | `develop` | `main` |

**Áreas válidas:** `shell`, `manifest`, `pwa`, `sw`, `cache`, `db`, `outbox`, `bandeja`, `sync`, `camara`, `geo`, `recepcion`, `cotizador`, `reglas`, `estatus`, `taller`, `api`, `deploy`.

Ejemplos: `feat/pwa-manifest-instalacion`, `feat/db-helper-stores`, `feat/sync-background`, `fix/camara-ios-playsinline`, `refactor/cotizador-centavos`, `chore/deploy-pages-workflow`.

### Ramas planeadas por integrante

| Integrante 1 | Integrante 2 | Integrante 3 | Integrante 4 | API (administrador) |
|---|---|---|---|---|
| T0.2 `chore/deploy-pages-workflow` | T2.1 `feat/db-helper-stores` | T3.1 `feat/camara-helper` | T4.1 `feat/domain-cotizador` | A0 `feat/api-estructura` |
| T1.1 `feat/shell-layout-router` | T2.2 `feat/db-helper-operaciones` | T3.2 `feat/geo-helper` | T4.2 `feat/domain-reglas-estatus` | A1 `feat/api-catalogos` |
| T1.2 `feat/pwa-manifest-instalacion` | T2.3 `feat/outbox-ordenes` | T3.3 `feat/sync-motor` | T4.3 `feat/recepcion-asistente` | A2 `feat/api-ordenes` |
| T1.3 `feat/sw-app-shell` | T2.4 `feat/bandeja-vista` | T3.4 `feat/sync-background` | T4.4 `feat/recepcion-cotizacion` | A3 `chore/api-deploy` |
| T1.4 `feat/cache-ttl-catalogos` | T2.5 `feat/outbox-movimientos` | T3.5 `feat/recepcion-pasos-hardware` | T4.5 `feat/estatus-detalle-orden` | A4 `feat/api-movimientos` |
| T1.5 `feat/cache-historial-fifo` | T2.6 `docs/readme-object-stores` | T3.6 `feat/sync-movimientos` | T4.6 `feat/taller-panel` | |
| T1.6 `docs/readme-estrategias-cache` | | T3.7 `fix/*` según pruebas en dispositivos | T4.7 `fix/*` según la matriz de pruebas | |

Las tareas de prueba (T3.7, T4.7) solo generan ramas si encuentran algo que corregir.

El detalle (qué hace cada rama y en qué orden) está en el documento de cada integrante dentro de [05-integrantes](../05-integrantes/responsabilidades-y-dependencias.md).

## Ciclo de trabajo diario

```bash
# 1. Partir SIEMPRE de develop actualizado
git checkout develop
git pull origin develop
git checkout -b feat/geo-helper

# 2. Trabajar en commits pequeños
git add client/js/helpers/geo-helper.js
git commit -m "[ADD] Promisificación de getCurrentPosition en geo-helper con traducción de errores"

# 3. Traer cambios de los demás seguido (al menos una vez al día)
git fetch origin
git merge origin/develop          # resolver conflictos aquí, en TU rama

# 4. Publicar y abrir PR hacia develop
git push -u origin feat/geo-helper
```

Reglas:

- Una rama = una tarea del plan (un ID `T#.#`). Si una rama dura más de 3–4 días, probablemente es demasiado grande: divídela.
- **Nunca** `git push --force` a `develop` ni a `main`. En tu propia rama solo si nadie más la usa.
- Borra la rama remota después de que el PR se fusione (GitHub ofrece el botón).

## Releases a producción

Al cerrar cada hito del plan ([plan-de-trabajo](./plan-de-trabajo.md)):

1. PR `develop → main` con título `Release vX.Y.Z — <hito>` (sin etiqueta: no es un cambio, es la publicación de los ya revisados).
2. Antes de aprobar: prueba en un teléfono Android y uno iOS con la URL de GitHub Pages ([pruebas-en-dispositivos](../06-calidad/pruebas-en-dispositivos.md)).
3. Al fusionar, el workflow de GitHub Actions publica `client/` en Pages y el webhook dispara a Jenkins, que redespliega la API en EC2 ([despliegue-ec2-jenkins-nginx](../03-api/despliegue-ec2-jenkins-nginx.md#ciclo-de-despliegue-continuo)). Revisa que ambos terminen en verde.
4. Etiqueta la versión:

```bash
git checkout main && git pull
git tag -a v0.2.0 -m "M2: recepción offline + background sync"
git push origin v0.2.0
```

| Tag | Hito |
|---|---|
| `v0.1.0` | M1 — Shell instalable en GitHub Pages |
| `v0.2.0` | M2 — Recepción completa offline con sincronización |
| `v0.3.0` | M3 — Taller: estatus y métricas |
| `v1.0.0` | Entrega final |

Las etiquetas sirven como **puntos de regreso**: si una refactorización rompe algo, se compara contra la última etiqueta estable (`git diff v0.2.0 -- client/js/helpers/db-helper.js`).

## Hotfix

```bash
git checkout main && git pull
git checkout -b hotfix/sw-ruta-icono
# corregir + subir VERSION en sw.js (si es del cliente); si es de la API, Jenkins redespliega al fusionar
git push -u origin hotfix/sw-ruta-icono
# PR → main. Al fusionar:
git checkout develop && git pull && git merge origin/main && git push
```
