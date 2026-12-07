# Auditoría de la PWA — T1.6

Fecha: 6 de diciembre de 2026 (America/Mexico_City). Issue: [#9](https://github.com/AlexAviles345/TechFix-Campo/issues/9).

## Alcance y entorno

Se auditó el App Shell integrado con catálogos TTL, historial FIFO, IndexedDB y los módulos de dominio. Las vistas de recepción, detalle y taller todavía se completan en sus tareas correspondientes; esta auditoría no valida un flujo de reparación completo ni reemplaza las pruebas físicas Android/iOS de T3.7.

La medición local usa el subdirectorio `/TechFix-Campo/`, la API real de Express con repositorios en memoria y los datos semilla. No lee `.env` ni modifica MySQL. Navegador: Edge/Chromium 158.0.4370.61. Lighthouse: 13.7.0, modo móvil, viewport 412 × 823 y DPR 1.75. Código auditado: `3fc8715dc57b13004e8451f67953464056045d7b`.

Los resultados estructurados están en [auditoria-pwa-local.json](./auditoria-pwa-local.json). La validación final de la URL pública se registra en la [issue #9](https://github.com/AlexAviles345/TechFix-Campo/issues/9), separada de esta medición local.

## Hallazgos corregidos

| Hallazgo | Corrección |
|---|---|
| El navegador solicitaba `/favicon.ico` y recibía 404 | `index.html` declara un favicon PNG relativo usando `./icons/icon-192.png`, ya precargado |
| El texto «TF» tenía contraste 4.33:1, inferior a 4.5:1 para su tamaño | Se oscureció su color en `layout.css`; la auditoría de contraste pasa |
| HTML y CSS modificados pertenecen al App Shell | `VERSION` se incrementó de v16 a v17 |

## Lighthouse móvil después de corregir

| Categoría | Resultado |
|---|---:|
| Rendimiento | 98/100 |
| Accesibilidad | 100/100 |
| Buenas prácticas | 100/100 |
| SEO | 100/100 |

FCP: 1.76 s; LCP: 2.19 s; TBT: 0 ms; CLS: 0. No hubo advertencias de ejecución de Lighthouse. Son resultados de una medición local con simulación móvil; no constituyen una garantía de rendimiento en redes o teléfonos reales.

Lighthouse retiró la categoría PWA en la versión 12 ([nota oficial de Chrome](https://developer.chrome.com/blog/new-in-devtools-126/#lighthouse)). Por eso la instalabilidad, el SW y el funcionamiento offline se verifican por separado, y no se informa una puntuación «PWA 100».

Quedan recomendaciones de rendimiento sobre minificación, solicitudes que bloquean el render y dependencias de red. El código conserva los módulos legibles exigidos para la defensa. El diagnóstico local de bfcache está afectado por los flags del navegador automatizado y por `Cache-Control: no-store` del servidor de pruebas; bfcache no es la caché offline del SW.

## Manifest, rutas y almacenamiento

| Comprobación | Resultado local |
|---|---|
| Manifest | Sin errores de interpretación reportados por Chromium |
| Instalabilidad | Sin motivos de no instalabilidad reportados por CDP en un perfil persistente |
| `display` / `start_url` / `scope` | `standalone`, `./index.html`, `./` |
| Iconos PNG | 192 × 192 y 512 × 512, dimensiones comprobadas en los archivos |
| Scope del SW | `/TechFix-Campo/`, estado `activated` |
| Precaché | 26 rutas existentes; los 18 scripts de `index.html` están incluidos |
| Cachés activas | `techfix-shell-v17`, `techfix-datos-v1`, `techfix-historial-v1` |
| Carga con red | Sin respuestas 4xx/5xx ni excepciones JavaScript durante la comprobación |
| Recarga offline | App Shell disponible; catálogo recuperado con 8 servicios desde caché e IndexedDB |

Una consulta de historial no guardada puede responder 503 estando offline. Es la respuesta prevista para una URL sin copia y no implica pérdida de los registros de IndexedDB.

## Repetir la comprobación en Pages

1. Abrir `https://alexaviles345.github.io/TechFix-Campo/` en un perfil normal del navegador, con DevTools abierto.
2. En Application → Manifest, comprobar los campos e iconos; en Service Workers, esperar `activated` y revisar el scope `/TechFix-Campo/`.
3. Revisar que Network no muestre rutas 404, que Console no tenga excepciones y que el catálogo se haya cargado.
4. En Lighthouse, elegir Mobile y ejecutar rendimiento, accesibilidad, buenas prácticas y SEO. Guardar el informe con su fecha y versión; las puntuaciones pueden variar.
5. Activar Offline y recargar. Verificar el shell y los registros en Application → IndexedDB. Desactivar Offline al terminar.
6. Con la versión anterior instalada, abrir la actualización: `techfix-shell-v17` debe reemplazar el shell anterior, conservando los contenedores de datos e historial.

El CLI se puede ejecutar fuera de las dependencias del cliente:

```bash
npx --yes lighthouse@13.7.0 https://alexaviles345.github.io/TechFix-Campo/ --form-factor=mobile --chrome-flags="--headless=new" --only-categories=performance,accessibility,best-practices,seo --output=html --output-path=auditoria-mobile.html
```

Si se usa Edge, indicar su ejecutable mediante `CHROME_PATH`. Las herramientas de auditoría no se incluyen en `client/` ni en el precaché. Para las regresiones del código, ejecutar desde `server/`: `npm test` y `npm run test:pwa`.
