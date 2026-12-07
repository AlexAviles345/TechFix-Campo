# I1 · Del HTML a una PWA navegable

[Ruta de estudio](./README.md) · Siguiente: [caché y API](./02-service-worker-cache-y-api.md)

## 1. Qué es el App Shell en este repo

Abre [index.html](../../../client/index.html). Es la estructura que permanece mientras cambian las pantallas: cabecera, indicador de red, botón de instalación, navegación, contenedor `#vista`, indicador de carga y zona de toasts.

El contenido de recepción o taller se monta dentro de `#vista`. Cambiar de pantalla no vuelve a descargar otro HTML. Los scripts clásicos exponen objetos como `Router`, `UI` o `ApiClient`; `app.js` se carga al final para coordinar los módulos disponibles.

Al leer el HTML identifica:

- `href="./manifest.json"`, estilos, iconos y scripts relativos: Pages publica el proyecto bajo `/TechFix-Campo/`.
- `apple-touch-icon`: el icono declarado para acceso desde dispositivos Apple.
- `role="status"` y `aria-live`: permiten comunicar cambios de red y mensajes a tecnologías de asistencia.
- El enlace para saltar al contenido y `tabindex` del contenedor principal.

Los tres CSS tienen funciones distintas: [base.css](../../../client/css/base.css) establece bases y variables; [layout.css](../../../client/css/layout.css), la distribución general; [componentes.css](../../../client/css/componentes.css), los controles y las vistas integradas. Para explicar un estilo, busca su clase en HTML/JS y después en CSS; no memorices todas las declaraciones.

## 2. Cómo arranca `app.js`

En [app.js](../../../client/js/app.js), la última condición espera `DOMContentLoaded` si hace falta y llama `iniciar()`.

| Paso | Función o llamada | Resultado |
|---|---|---|
| Indicador | `actualizarIndicadorRed()` y listeners `online`/`offline` | Texto y clase del badge según `navigator.onLine` |
| Vistas | `registrarVistasDisponibles()` | Asocia rutas con los objetos de cada vista |
| Navegación | `Router.iniciar()` | Pinta la ruta actual o recepción por defecto |
| Instalación | `configurarInstalacion()` | Prepara eventos y guía manual |
| Datos | `hidratarCatalogos()` | Actualiza copias locales sin impedir que aparezca la interfaz |
| Control del SW | Listener `controllerchange` con `once: true` | Repite la hidratación cuando la primera página empieza a estar controlada |
| Registro | Listener `load` → `registrarServiceWorker()` | Registra `./sw.js` |
| Sincronización | `SyncCliente.iniciar({ alSincronizar })` | Conecta mensajes/resultados con el refresco de bandeja, detalle y taller |

El badge indica la conectividad que informa el navegador. No es una consulta de salud de la API: puede decir «En línea» y existir un fallo del servidor. Las operaciones manejan sus errores por separado.

`hidratarCatalogos()` captura el error, muestra un aviso y permite usar datos locales. Después intenta refrescar clientes de recepción. La repetición tras `controllerchange` resuelve un problema de primera visita: las consultas iniciales pudieron ocurrir antes de que el SW controlara la página.

## 3. Qué declara el manifest y qué hace JavaScript

Abre [manifest.json](../../../client/manifest.json). El manifest describe la aplicación; el código de `app.js` gestiona la interacción de instalación.

| Dato | Propósito |
|---|---|
| `name` y `short_name` | Identidad y nombre abreviado |
| `start_url: "./index.html"` | Documento inicial al abrir desde el icono |
| `scope: "./"` | Alcance de navegación de la aplicación instalada |
| `display: "standalone"` | Modo de presentación solicitado |
| Iconos PNG 192/512 | Recursos con dimensiones declaradas y reales coincidentes |
| Colores, idioma y orientación | Presentación general |

`prepararInstalacion(evento)` intercepta `beforeinstallprompt`, guarda el evento y muestra el botón. `solicitarInstalacion()` llama `prompt()` y consume `userChoice` con una promesa. `appinstalled` limpia el evento y oculta el botón.

`mostrarGuiaIOS()` revisa el identificador del dispositivo y si la aplicación ya está en modo standalone. Según esas condiciones muestra la guía manual existente. Es una rama de la implementación, no una prueba de que la instalación física ya se haya realizado. No confundas el `scope` del manifest con el alcance del registro del Service Worker: son mecanismos distintos aunque ambos estén configurados para este subdirectorio.

## 4. Cómo resuelve rutas el router

En [router.js](../../../client/js/ui/router.js), sigue este recorrido:

```text
hashchange → renderizar → buscar → coincidir
  → desmontar vista anterior
  → actualizar navegación
  → montar vista nueva con contenedor y parámetros
```

`segmentos()` normaliza las partes de una ruta. `coincidir()` compara el patrón y extrae segmentos que empiezan con `:`, decodificándolos. Por ejemplo, `#/orden/:folio` permite abrir una orden concreta sin pedir a Pages un archivo `/orden/...`.

`registrar()` añade o reemplaza una ruta. `ir()` cambia el hash. `iniciar()` se protege para no añadir listeners dos veces. Si no encuentra una vista disponible, `mostrarPendiente()` dibuja un aviso; es una salida de protección que también quedó de la integración inicial.

Desmontar es importante: las vistas pueden tener consultas pendientes, listeners o una cámara encendida. Cada una se responsabiliza de liberar sus recursos.

## 5. Configuración y utilidades compartidas

[config.js](../../../client/js/config.js) usa `self.location.hostname`, disponible en ventana y worker. Selecciona API local para `localhost`/`127.0.0.1` y la API HTTPS para otros hosts. Contiene TTL, nombres de stores, mensajes y constantes de reglas. Los consumidores toman esos valores sin duplicarlos en cada vista.

[ui-helpers.js](../../../client/js/ui/ui-helpers.js) centraliza mensajes temporales, carga y formato. Ubica `toast`, `cargando`, `listo`, `moneda` y `fecha`. Las vistas le entregan texto y datos; la utilidad resuelve su presentación. Introducir texto del usuario con `textContent` evita tratarlo como HTML.

## 6. Cómo se publica y se verifica

[deploy-pages.yml](../../../.github/workflows/deploy-pages.yml) se ejecuta con cambios en `main` o manualmente, verifica su ámbito de código y publica **solo `client/`**. No despliega MySQL ni la API.

[verificar-pr.yml](../../../.github/workflows/verificar-pr.yml) ejecuta el [verificador de asincronía](../../../server/scripts/verificar-asincronia.js) para PRs hacia `develop` y `main`. Ese script incluye cliente, API, pruebas y scripts, con extensiones JS/CJS/MJS. El workflow de Pages conserva su comprobación propia más limitada; no son actualmente dos archivos idénticos.

Un commit local en `develop` no publica la PWA por sí solo. El despliegue se relaciona con la rama y los eventos definidos en el workflow.
