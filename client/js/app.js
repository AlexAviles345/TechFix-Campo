(function () {
  'use strict';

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

  function iniciar() {
    actualizarIndicadorRed();
    window.addEventListener('online', actualizarIndicadorRed);
    window.addEventListener('offline', actualizarIndicadorRed);
    registrarVistasDisponibles();
    Router.iniciar();
    window.addEventListener('load', registrarServiceWorker);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
