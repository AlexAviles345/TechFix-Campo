# Guion de la defensa

Para preparar el interrogatorio individual, seguir las [guías de estudio por integrante](../05-integrantes/README.md): cada carpeta tiene un mapa de código, explicaciones de los flujos y una guía de pruebas y defensa. Este guion coordina la demostración conjunta.

## Guion de la demostración (5 minutos)

Recomendación: hacer la demo en **Android**, porque la actividad pide demostrar Background Sync con la PWA cerrada y Safari no tiene `SyncManager`. Si solo hay iPhone, se explica y muestra el fallback al reabrir.

| Tiempo | Quién habla | Qué se hace | Regla / requisito que se demuestra |
|---|---|---|---|
| 0:00–0:40 | Integrante 1 | Abrir la URL en el teléfono, instalar, abrir desde el icono (sin barra). Activar **Modo Avión físico** y recargar: la app sigue viva. | Instalabilidad, App Shell Cache First |
| 0:40–1:20 | Integrante 4 | Nueva recepción a domicilio: elegir cliente frecuente y técnico (salen de caché/IndexedDB sin red). Teclear la serie del equipo con entrega reciente → aviso de garantía. *(O una serie nueva para mostrar el anticipo.)* | TTL de catálogos, RN-04 |
| 1:20–2:20 | Integrante 3 | Tarjeta de pre-permiso → cámara → 2 fotos (se apaga el sensor tras cada una). Pre-permiso de GPS → lectura con precisión y distancia, o Plan B manual si no hay señal. | RN-01, RN-02, RN-03, pre-permiso ético |
| 2:20–3:00 | Integrante 4 | Cotizar servicios: total automático y anticipo del 30 % si pasa de $1,500. Confirmar → folio. | RN-05 |
| 3:00–3:40 | Integrante 2 | Bandeja: la orden aparece `pendiente`. En la laptop (`chrome://inspect`), mostrar el registro en `outbox_ordenes`. | Patrón Outbox, IndexedDB |
| 3:40–4:30 | Integrante 3 | **Cerrar por completo** la PWA (deslizar en multitarea). Quitar Modo Avión. Esperar unos segundos. Reabrir: la orden está `sincronizado` y aparece el toast. | Background Sync, `postMessage` |
| 4:30–5:00 | Integrante 4 | En la laptop, panel de taller: la orden llegó y cambió la carga de trabajo. | Network First, métricas |

### Checklist del día de la defensa

- [ ] La instancia EC2 está **encendida** (los contenedores se levantan solos) y `https://<subdominio>.duckdns.org/api/v1/salud` responde desde el teléfono.
- [ ] Datos del servidor reiniciados a la semilla si hubo pruebas ([despliegue-ec2-jenkins-nginx › Reiniciar los datos](../03-api/despliegue-ec2-jenkins-nginx.md#reiniciar-los-datos-a-la-semilla-antes-de-la-defensa)).
- [ ] El teléfono abrió la app **con red** al menos una vez ese día (catálogos y entregas recientes hidratados).
- [ ] Datos semilla con: cliente con coordenadas cerca del salón, serie con entrega < 30 días, servicios que sumen > $1,500.
- [ ] Bandeja limpia de pruebas anteriores (Clear site data y reabrir con red, o reinstalar).
- [ ] Batería y brillo del teléfono altos; cable USB para `chrome://inspect`.
- [ ] Permisos de cámara/ubicación en estado "preguntar" para que se vea el pre-permiso.
- [ ] Plan B ensayado: si el GPS no fija bajo techo, usar captura manual (también es parte de la regla).
- [ ] Cada integrante ensayó sus preguntas de 90 s (sección "Preparación para la defensa" de su documento en `05-integrantes/`).

## Interrogatorio individual: preguntas que la actividad menciona explícitamente

| Pregunta de la actividad | Quién responde | Dónde está la respuesta |
|---|---|---|
| Explicar la compresión con `<canvas>` | Integrante 3 | [integrante-3-sync-y-hardware › T3.1 · camera-helper.js — feat/camara-helper](../05-integrantes/integrante-3-sync-y-hardware.md#t31--camera-helperjs--featcamara-helper) |
| El manejo de `tx.oncomplete` en transacciones múltiples | Integrante 2 | [integrante-2-persistencia-y-outbox › T2.2 · Operaciones de negocio y guardia RN-07 — feat/db-helper-operaciones](../05-integrantes/integrante-2-persistencia-y-outbox.md#t22--operaciones-de-negocio-y-guardia-rn-07--featdb-helper-operaciones) |
| La prevención de condiciones de carrera entre `sync` y `online` | Integrante 3 | [integrante-3-sync-y-hardware › T3.4 · Background Sync, postMessage y fallback — feat/sync-background](../05-integrantes/integrante-3-sync-y-hardware.md#t34--background-sync-postmessage-y-fallback--featsync-background) |
| El funcionamiento de `playsinline` en iOS | Integrante 3 (y I1 por la compatibilidad iOS) | [integrante-3-sync-y-hardware › T3.5 · Pasos de evidencia y ubicación — feat/recepcion-pasos-hardware](../05-integrantes/integrante-3-sync-y-hardware.md#t35--pasos-de-evidencia-y-ubicación--featrecepcion-pasos-hardware) |

Como dos de las cuatro preguntas de ejemplo caen en el módulo del Integrante 3, **todos** deberían poder explicar al menos el puente `sync` ↔ `postMessage` y la condición `!('SyncManager' in window)`.
