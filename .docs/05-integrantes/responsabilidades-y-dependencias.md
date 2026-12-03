# Integrantes: responsabilidades y dependencias

| Integrante | Frente (según la actividad) | Documento | Revisa los PRs de |
|---|---|---|---|
| **1** | Arquitectura base, Cache API e instalabilidad | [integrante-1-app-shell-y-cache](./integrante-1-app-shell-y-cache.md) | Integrante 4 |
| **2** | Motor de persistencia (IndexedDB + Outbox multi-store) | [integrante-2-persistencia-y-outbox](./integrante-2-persistencia-y-outbox.md) | Integrante 3 |
| **3** | Sincronización en segundo plano y módulos de hardware | [integrante-3-sync-y-hardware](./integrante-3-sync-y-hardware.md) | Integrante 2 |
| **4** | Lógica de negocio, cotizador y panel de taller | [integrante-4-negocio-y-taller](./integrante-4-negocio-y-taller.md) | Integrante 1 |

La API **no** pertenece a ningún integrante: la desarrolla el administrador del repositorio ([arquitectura-servidor](../03-api/arquitectura-servidor.md)). Los integrantes solo consumen su contrato.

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
