const SyncCliente = (function () {
  'use strict';

  // Solo ventana: puente entre la pantalla y la sincronización.
  // Con SyncManager (Chrome/Android) sincroniza el evento 'sync' del SW.
  // Sin él (Safari/iOS, Firefox) sincroniza el evento 'online' y la apertura de la app.
  // Nunca se usan los dos a la vez: eso enviaría cada orden dos veces.

  const ESPERA_SW_MS = 3000;
  let iniciado = false;
  let alSincronizar = function () {};

  function soportaBackgroundSync() {
    return 'serviceWorker' in navigator && 'SyncManager' in window;
  }

  function vencerPlazo() {
    return new Promise(function (resolve) {
      setTimeout(function () { resolve(false); }, ESPERA_SW_MS);
    });
  }

  // Nunca rechaza: un fallo al registrar el sync no significa que la orden
  // no se guardó, y no debe hacerle creer eso al técnico.
  //
  // El registro del sync espera a navigator.serviceWorker.ready todo lo que haga
  // falta y ocurre una sola vez. El plazo solo limita cuánto espera quien llama:
  // si el SW tarda (o no se registró nunca), se responde false a los 3 s para
  // que registrarOrden() no se quede colgada, y el registro sigue en curso.
  function programarSincronizacion() {
    if (!soportaBackgroundSync()) return Promise.resolve(false);

    const registro = navigator.serviceWorker.ready
      .then(function (reg) {
        return reg.sync.register(CONFIG.SYNC_TAG);
      })
      .then(function () { return true; })
      .catch(function (error) {
        console.warn('SyncCliente: no se pudo registrar el sync.', error);
        return false;
      });

    return Promise.race([registro, vencerPlazo()]);
  }

  function plural(cantidad, singular, varios) {
    return cantidad + ' ' + (cantidad === 1 ? singular : varios);
  }

  function huboCambios(resumen) {
    return resumen && (resumen.ordenesSincronizadas + resumen.ordenesRechazadas +
      resumen.movimientosSincronizados + resumen.movimientosRechazados) > 0;
  }

  function notificarResumen(resumen) {
    if (!huboCambios(resumen)) return;

    if (resumen.ordenesSincronizadas > 0) {
      UI.toast(plural(resumen.ordenesSincronizadas, 'orden sincronizada', 'órdenes sincronizadas') + '.', 'exito');
    }
    if (resumen.ordenesRechazadas > 0) {
      UI.toast(plural(resumen.ordenesRechazadas, 'orden fue rechazada', 'órdenes fueron rechazadas') +
        ': revisa la bandeja.', 'error');
    }
    alSincronizar(resumen);
  }

  function avisarPendientes(datos) {
    const pendientes = datos && datos.resumen ? datos.resumen.pendientes : 0;
    UI.toast(pendientes > 0
      ? 'Quedan ' + plural(pendientes, 'registro pendiente', 'registros pendientes') + '. Se reintentará automáticamente.'
      : 'No se pudo sincronizar. Se reintentará automáticamente.', 'aviso');
  }

  function alRecibirMensaje(evento) {
    const mensaje = evento.data || {};
    if (mensaje.tipo === CONFIG.MENSAJES_SW.SYNC_COMPLETADO) {
      notificarResumen(mensaje.datos);
    } else if (mensaje.tipo === CONFIG.MENSAJES_SW.SYNC_FALLIDO) {
      // Un intento fallido pudo sincronizar una parte: se informa y se refresca.
      if (mensaje.datos && mensaje.datos.resumen) notificarResumen(mensaje.datos.resumen);
      avisarPendientes(mensaje.datos);
    }
  }

  // Degradación elegante para navegadores sin Background Sync.
  function sincronizarSinBackgroundSync() {
    return SyncHelper.sincronizarOutbox()
      .then(notificarResumen)
      .catch(function (error) {
        if (error.resumen) {
          notificarResumen(error.resumen);   // pudo sincronizar una parte
        } else {
          console.warn('SyncCliente: no se pudo sincronizar.', error);
        }
      });
  }

  function reprogramarSiHayPendientes() {
    // Chrome deja de reintentar después de varios fallos: al abrir la app se vuelve a registrar.
    return DBHelper.obtenerPendientes()
      .then(function (pendientes) {
        if (pendientes.ordenes.length + pendientes.movimientos.length > 0) {
          return programarSincronizacion();
        }
      })
      .catch(function (error) {
        console.warn('SyncCliente: no se pudieron leer los pendientes.', error);
      });
  }

  function iniciar(opciones) {
    if (iniciado) return;
    iniciado = true;
    if (opciones && typeof opciones.alSincronizar === 'function') {
      alSincronizar = opciones.alSincronizar;
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', alRecibirMensaje);
    }

    if (soportaBackgroundSync()) {
      reprogramarSiHayPendientes();
    } else {
      window.addEventListener('online', sincronizarSinBackgroundSync);
      if (navigator.onLine) sincronizarSinBackgroundSync();
    }
  }

  return { programarSincronizacion, iniciar };
})();
