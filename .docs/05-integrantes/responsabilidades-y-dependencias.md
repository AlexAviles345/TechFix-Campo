# Integrantes: responsabilidades y dependencias

El [índice de guías de estudio](./README.md) organiza los archivos que debe consultar cada integrante y enlaza explicaciones del código integrado, ejercicios y preparación para la defensa.

| Integrante | Usuario de GitHub | Frente (según la actividad) | Documento | Revisa los PRs de |
|---|---|---|---|---|
| **1** | [`@AlexAviles345`](https://github.com/AlexAviles345) | Arquitectura base, Cache API e instalabilidad | [integrante-1-app-shell-y-cache](./integrante-1-app-shell-y-cache.md) | Integrante 4 |
| **2** | [`@gust2050308`](https://github.com/gust2050308) | Motor de persistencia (IndexedDB + Outbox multi-store) | [integrante-2-persistencia-y-outbox](./integrante-2-persistencia-y-outbox.md) | Integrante 3 |
| **3** | [`@TomyCodigoInsanoRamirez`](https://github.com/TomyCodigoInsanoRamirez) | Sincronización en segundo plano y módulos de hardware | [integrante-3-sync-y-hardware](./integrante-3-sync-y-hardware.md) | Integrante 2 |
| **4** | [`@MijangosDev`](https://github.com/MijangosDev) | Lógica de negocio, cotizador y panel de taller | [integrante-4-negocio-y-taller](./integrante-4-negocio-y-taller.md) | Integrante 1 |

La API **no** pertenece a ningún integrante: la desarrolla el administrador del repositorio, [`@AlexAviles345`](https://github.com/AlexAviles345) ([arquitectura-servidor](../03-api/arquitectura-servidor.md)). Los integrantes solo consumen su contrato.

## Seguimiento en GitHub

- Existe un Issue por cada tarea identificada en el [plan de trabajo](../04-proceso/plan-de-trabajo.md): `T0.x`, `T1.x`, `T2.x`, `T3.x`, `T4.x` y `A1`–`A4`.
- Los milestones representan entregables, no integrantes: **M1 · Shell instalable**, **M2 · Recepción offline**, **M3 · Taller y métricas** y **Entrega · v1.0.0**.
- Cada Issue se asigna al usuario de la tabla anterior. `T0.1` y la integración final se asignan a los cuatro; las tareas `T0.3/A0` y `A1`–`A4` se asignan al administrador.
- Las relaciones **Blocked by / Blocking** siguen únicamente la columna "Depende de" y las flechas del plan. Una tarea bloqueada no pasa a desarrollo hasta cerrar sus dependencias, salvo los *stubs* locales que el plan autoriza expresamente.
- El flujo de estado es **Por hacer → En curso → En revisión → Hecho**. Un PR incluye `Closes #<issue>` y la tarea solo se considera terminada cuando cumple la definición indicada abajo.
- Las etiquetas de responsable son `integrante-1`, `integrante-2`, `integrante-3`, `integrante-4` y `api`; las de fase son `fase-0` a `fase-4`.

## Quién depende de quién

```text
                 ┌──────────────┐
                 │ I1 Shell/SW  │  CONFIG, UI, Router, ApiClient, sw.js
                 └──────┬───────┘
          usan          │          usan
      ┌─────────────────┼──────────────────┐
      ▼                 ▼                  ▼
┌────────────┐   ┌──────────────┐   ┌──────────────┐
│ I2 DB      │◀─▶│ I3 Sync/HW   │──▶│ I4 Negocio   │
│ DBHelper   │   │ SyncHelper   │   │ Asistente,   │
│ Outbox     │   │ Camera, Geo  │   │ estatus,     │
└─────┬──────┘   └──────────────┘   │ panel        │
      │                             └──────▲───────┘
      └─────────────────────────────────────┘
```

- **I2 ↔ I3** es la pareja más acoplada: el Outbox (I2) llama a `SyncHelper.enviarOrden` (I3) y el motor de sync (I3) lee y marca registros con `DBHelper` (I2). Por eso se revisan mutuamente.
- **I4** es quien integra todo en pantallas: consume a I2 (datos), I3 (pasos de cámara/GPS) e I1 (router, UI, catálogos).

## Definición de "terminado" (aplica a todas las tareas)

Una tarea está terminada cuando:

1. Cumple sus criterios de aceptación (están en el documento de cada integrante).
2. Respeta las restricciones: Vanilla JS, sin `async/await`, rutas `./`.
3. Funciona en DevTools con **Offline** activado (si aplica).
4. Respeta el contrato de [contratos-de-modulos](../02-arquitectura/contratos-de-modulos.md) o lo actualizó siguiendo [guia-de-refactorizacion › Protocolo para cambiar un contrato (tipo B)](../04-proceso/guia-de-refactorizacion.md#protocolo-para-cambiar-un-contrato-tipo-b).
5. Si toca el App Shell: está en `APP_SHELL` y subió `VERSION`.
6. Está fusionada en `develop` mediante PR aprobado.
7. **Su autor puede explicarla en 90 segundos sin leer** (es lo que pide el interrogatorio individual).

## Interrogatorio individual (90 s por integrante)

La actividad dice que cada quien defiende **su** módulo y responde una pregunta de diagnóstico o de **modificación en vivo**. El documento de cada integrante trae una sección "Preparación para la defensa" con preguntas probables y el lugar exacto del código que hay que señalar. Practíquenlas entre ustedes: el revisor de tus PRs es el mejor para hacerte preguntas.
