(function () {
  'use strict';

  let eventoInstalacion = null;

  function hidratarCatalogos() {
    return ApiClient.hidratarCatalogosLocales().catch(function (error) {
      console.warn('[TechFix] No se pudieron actualizar los catálogos.', error.message);
      UI.toast('No se pudieron actualizar todos los datos. Usa los datos locales disponibles.', 'aviso');
    }).then(function () {
      if (typeof VistaRecepcion !== 'undefined') return VistaRecepcion.refrescarClientes();
    });
  }

  function actualizarIndicadorRed() {
    const badge = document.getElementById('badge-red');
    if (!badge) return;
    badge.textContent = navigator.onLine ? 'En línea' : 'Sin conexión';
    badge.classList.toggle('badge-red--offline', !navigator.onLine);
  }

  function registrarVistasDisponibles() {
    if (typeof VistaRecepcion !== 'undefined') {
      Router.registrar('#/recepcion', VistaRecepcion);
    }
    if (typeof VistaBandeja !== 'undefined') {
      Router.registrar('#/bandeja', VistaBandeja);
    }
    if (typeof VistaOrden !== 'undefined') {
      Router.registrar('#/orden/:folio', VistaOrden);
    }
    if (typeof VistaTaller !== 'undefined') {
      Router.registrar('#/taller', VistaTaller);
    }
  }

  function registrarServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js')
      .catch(function (error) {
        console.warn('[TechFix] El Service Worker aún no está disponible.', error.message);
      });
  }

  function ocultarBotonInstalar() {
    const boton = document.getElementById('btn-instalar');
    if (boton) boton.hidden = true;
  }

  function prepararInstalacion(evento) {
    const boton = document.getElementById('btn-instalar');
    evento.preventDefault();
    eventoInstalacion = evento;
    if (boton) boton.hidden = false;
  }

  function solicitarInstalacion() {
    if (!eventoInstalacion) return;

    eventoInstalacion.prompt();
    eventoInstalacion.userChoice
      .then(function (eleccion) {
        if (eleccion.outcome === 'accepted') {
          UI.toast('Instalación iniciada.', 'exito');
        }
        eventoInstalacion = null;
        ocultarBotonInstalar();
      })
      .catch(function () {
        UI.toast('No fue posible abrir la instalación.', 'error');
      });
  }

  function mostrarGuiaIOS() {
    const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const coincideStandalone = typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches;
    const esStandalone = navigator.standalone === true || coincideStandalone;
    const instrucciones = document.getElementById('instrucciones-ios');
    if (!esIOS || esStandalone || !instrucciones) return;

    const texto = document.createElement('p');
    texto.textContent = 'Para instalar en iPhone: botón Compartir → Agregar a inicio. Instalar TechFix ayuda a evitar que Safari elimine los datos locales después de 7 días sin uso.';
    instrucciones.replaceChildren(texto);
    instrucciones.hidden = false;
  }

  function configurarInstalacion() {
    const boton = document.getElementById('btn-instalar');
    window.addEventListener('beforeinstallprompt', prepararInstalacion);
    window.addEventListener('appinstalled', function () {
      eventoInstalacion = null;
      ocultarBotonInstalar();
      UI.toast('TechFix se instaló correctamente.', 'exito');
    });
    if (boton) boton.addEventListener('click', solicitarInstalacion);
    mostrarGuiaIOS();
  }

  function iniciar() {
    actualizarIndicadorRed();
    window.addEventListener('online', actualizarIndicadorRed);
    window.addEventListener('offline', actualizarIndicadorRed);
    registrarVistasDisponibles();
    Router.iniciar();
    configurarInstalacion();
    hidratarCatalogos();
    if ('serviceWorker' in navigator) {
      // En la primera visita las consultas iniciales pueden preceder al SW.
      // Repetir tras clients.claim() llena también la Cache API, sin recargar.
      navigator.serviceWorker.addEventListener('controllerchange', hidratarCatalogos, { once: true });
    }
    window.addEventListener('load', registrarServiceWorker);
    if (typeof SyncCliente !== 'undefined') {
      SyncCliente.iniciar({ alSincronizar: function () {
        if (typeof VistaBandeja !== 'undefined') VistaBandeja.refrescar();
        if (typeof VistaOrden !== 'undefined') VistaOrden.refrescar();
        if (typeof VistaTaller !== 'undefined') VistaTaller.refrescar();
      } });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
