const SyncCliente = (function () {
  'use strict';

  // Solo ventana: puente entre la pantalla y la sincronización.
  // Con SyncManager (Chrome/Android) sincroniza el evento 'sync' del SW.
  // Sin él (Safari/iOS, Firefox) sincroniza el evento 'online' y la apertura de la app.
  // Nunca se usan los dos a la vez: eso enviaría cada orden dos veces.

  const ESPERA_SW_MS = 3000;
  const ORIGEN = { SW: 'sw', FALLBACK: 'fallback' };   // quién sincronizó: define si hay reintento automático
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

  // "1 orden", "2 órdenes y 1 cambio de estatus"... (solo las partes con cantidad > 0).
  function enumerar(ordenes, movimientos) {
    const partes = [];
    if (ordenes > 0) partes.push(plural(ordenes, 'orden', 'órdenes'));
    if (movimientos > 0) partes.push(plural(movimientos, 'cambio de estatus', 'cambios de estatus'));
    return partes.join(' y ');
  }

  // Concordancia: "Se sincronizó 1 orden" / "Se sincronizaron 2 órdenes y 1 cambio de estatus".
  function esSingular(ordenes, movimientos) {
    return ordenes + movimientos === 1;
  }

  function fraseSincronizados(resumen) {
    const o = resumen.ordenesSincronizadas;
    const m = resumen.movimientosSincronizados;
    if (o + m === 0) return '';
    return (esSingular(o, m) ? 'Se sincronizó ' : 'Se sincronizaron ') + enumerar(o, m) + '.';
  }

  function fraseRechazados(resumen) {
    const o = resumen.ordenesRechazadas;
    const m = resumen.movimientosRechazados;
    if (o + m === 0) return '';
    const femenino = m === 0;   // solo órdenes → "rechazada(s)"; si hay cambios de estatus, masculino
    const participio = 'rechazad' + (femenino ? 'a' : 'o') + (esSingular(o, m) ? '' : 's');
    return enumerar(o, m) + (esSingular(o, m) ? ' fue ' : ' fueron ') + participio + ': revisa la bandeja.';
  }

  // Solo el SW tiene reintento automático (el navegador reprograma el evento sync).
  // Sin Background Sync nada programa otro intento: se reintenta con el evento
  // 'online' o al reabrir la app, y el aviso no debe prometer más que eso.
  function frasePendientes(pendientes, origen) {
    if (!(pendientes > 0)) return '';
    const varios = pendientes !== 1;
    const cuando = origen === ORIGEN.SW
      ? 'Se reintentará automáticamente.'
      : (varios ? 'Se volverán' : 'Se volverá') + ' a intentar al reabrir la app o cuando se recupere la conexión.';
    return (varios ? 'Quedan ' : 'Queda ') +
      plural(pendientes, 'registro pendiente', 'registros pendientes') + '. ' + cuando;
  }

  // Un solo toast en lenguaje claro con el resumen completo, p. ej.:
  // "Se sincronizaron 2 órdenes y 1 cambio de estatus. 1 orden fue rechazada: revisa la bandeja."
  // Devuelve null si no hay nada que contar.
  function describirResumen(resumen, origen) {
    if (!resumen) return null;
    const frases = [fraseSincronizados(resumen), fraseRechazados(resumen), frasePendientes(resumen.pendientes, origen)]
      .filter(Boolean);
    if (frases.length === 0) return null;

    let tipo = 'exito';
    if (resumen.pendientes > 0) tipo = 'aviso';
    if (resumen.ordenesRechazadas + resumen.movimientosRechazados > 0) tipo = 'error';
    return { mensaje: frases.join(' '), tipo: tipo };
  }

  function huboCambios(resumen) {
    return Boolean(resumen) && (resumen.ordenesSincronizadas + resumen.ordenesRechazadas +
      resumen.movimientosSincronizados + resumen.movimientosRechazados) > 0;
  }

  // Termina un intento de sincronización (completo o parcial): un toast y, si algo
  // cambió de estado, se refresca la pantalla (la bandeja muestra los rechazos).
  function informar(resumen, origen) {
    const aviso = describirResumen(resumen, origen);
    if (aviso) UI.toast(aviso.mensaje, aviso.tipo);
    if (huboCambios(resumen)) alSincronizar(resumen);
  }

  function alRecibirMensaje(evento) {
    const mensaje = evento.data || {};
    if (mensaje.tipo === CONFIG.MENSAJES_SW.SYNC_COMPLETADO) {
      informar(mensaje.datos, ORIGEN.SW);
    } else if (mensaje.tipo === CONFIG.MENSAJES_SW.SYNC_FALLIDO) {
      // Un intento fallido pudo sincronizar una parte: el resumen trae lo hecho y lo pendiente.
      const datos = mensaje.datos || {};
      if (datos.resumen) {
        informar(datos.resumen, ORIGEN.SW);
      } else {
        UI.toast('No se pudo sincronizar. Se reintentará automáticamente.', 'aviso');
      }
    }
  }

  // Degradación elegante para navegadores sin Background Sync.
  function sincronizarSinBackgroundSync() {
    return SyncHelper.sincronizarOutbox()
      .then(function (resumen) { informar(resumen, ORIGEN.FALLBACK); })
      .catch(function (error) {
        if (error && error.resumen) {
          informar(error.resumen, ORIGEN.FALLBACK);   // pudo sincronizar una parte; el resto espera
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
