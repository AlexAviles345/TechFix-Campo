const SyncHelper = (function () {
  'use strict';

  // Worker-safe: se usa desde sw.js (evento sync) y desde la ventana (fallback online).
  // No tocar window ni document.

  const TIEMPO_MAXIMO_MS = 20000;
  let sincronizacionEnCurso = null;

  function crearError(mensaje, tipo, status) {
    const error = new Error(mensaje);
    error.tipo = tipo;
    if (status !== undefined) error.status = status;
    return error;
  }

  function clasificarStatus(status) {
    if (status >= 500 || status === 408 || status === 429) return 'servidor';
    return 'rechazo';
  }

  function enviar(ruta, cuerpo) {
    const controlador = typeof AbortController === 'function' ? new AbortController() : null;
    const temporizador = controlador
      ? setTimeout(function () { controlador.abort(); }, TIEMPO_MAXIMO_MS)
      : null;

    return fetch(CONFIG.API_BASE_URL + ruta, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: controlador ? controlador.signal : undefined
    })
      .catch(function () {
        throw crearError('Sin conexión con el servidor.', 'red');
      })
      .then(function (respuesta) {
        if (respuesta.ok) {
          return respuesta.json().catch(function () { return {}; });
        }
        return respuesta.json()
          .catch(function () { return {}; })
          .then(function (cuerpoError) {
            throw crearError(
              cuerpoError.message || 'HTTP ' + respuesta.status,
              clasificarStatus(respuesta.status),
              respuesta.status
            );
          });
      })
      .finally(function () {
        if (temporizador) clearTimeout(temporizador);
      });
  }

  // La API exige que una orden nueva llegue en 'recibido'. Si offline ya se
  // avanzó de estatus, registrarMovimiento() cambió la copia local; aquí se manda
  // la orden tal como se recibió y sus movimientos la llevan al estatus actual.
  // Solo se restauran los campos que cambian por movimientos (RN-07).
  function ordenComoSeRecibio(orden) {
    const centavosSaldo = Math.round(orden.costoTotal * 100) - Math.round(orden.anticipoPagado * 100);
    return Object.assign({}, orden, {
      estatusReparacion: 'recibido',
      saldoPendiente: centavosSaldo / 100,
      pruebaFuncional: null,
      fechaEntrega: null
    });
  }

  function enviarOrden(orden) {
    return enviar('/ordenes', ordenComoSeRecibio(orden));
  }

  function enviarMovimiento(movimiento) {
    return enviar('/ordenes/' + encodeURIComponent(movimiento.folioOrden) + '/movimientos', movimiento);
  }

  // Resuelve con 'sincronizado' | 'rechazado' | 'pendiente'. Nunca rechaza:
  // un registro que falla no debe detener a los demás.
  function procesar(envio, marcar) {
    return envio
      .then(function () {
        return marcar('sincronizado').then(function () { return 'sincronizado'; });
      }, function (error) {
        if (error.tipo === 'rechazo') {
          return marcar('rechazado', error.message).then(function () { return 'rechazado'; });
        }
        return 'pendiente';
      })
      .catch(function () {
        // Falló IndexedDB al marcar: se queda pendiente y la idempotencia
        // de la API evita duplicados en el siguiente intento.
        return 'pendiente';
      });
  }

  function sincronizarOrden(orden) {
    return procesar(enviarOrden(orden), function (estatus, motivo) {
      return DBHelper.marcarOrden(orden.folioOrden, estatus, motivo);
    });
  }

  function sincronizarMovimiento(movimiento) {
    return procesar(enviarMovimiento(movimiento), function (estatus, motivo) {
      return DBHelper.marcarMovimiento(movimiento.idMovimiento, estatus, motivo);
    });
  }

  function agruparPorFolio(movimientos) {
    const grupos = new Map();
    movimientos.forEach(function (movimiento) {
      if (!grupos.has(movimiento.folioOrden)) grupos.set(movimiento.folioOrden, []);
      grupos.get(movimiento.folioOrden).push(movimiento);
    });
    return Array.from(grupos.values());
  }

  // Dentro de un folio van en secuencia: 'reparado' no puede llegar antes que
  // 'diagnostico'. Si uno queda pendiente, los siguientes esperan al próximo intento.
  function sincronizarGrupo(movimientos) {
    const resultados = [];
    return movimientos.reduce(function (cadena, movimiento) {
      return cadena.then(function (detenido) {
        if (detenido) {
          resultados.push('pendiente');
          return true;
        }
        return sincronizarMovimiento(movimiento).then(function (estatus) {
          resultados.push(estatus);
          return estatus === 'pendiente';
        });
      });
    }, Promise.resolve(false)).then(function () { return resultados; });
  }

  function contar(resultados, estatus) {
    return resultados.filter(function (resultado) { return resultado === estatus; }).length;
  }

  function ejecutarSincronizacion() {
    return DBHelper.obtenerPendientes().then(function (pendientes) {
      return Promise.all(pendientes.ordenes.map(sincronizarOrden))
        .then(function (resultadosOrdenes) {
          // Un movimiento no se envía si su orden sigue pendiente: la API aún no la conoce.
          const foliosPendientes = new Set();
          pendientes.ordenes.forEach(function (orden, indice) {
            if (resultadosOrdenes[indice] === 'pendiente') foliosPendientes.add(orden.folioOrden);
          });

          const enviables = [];
          let esperando = 0;
          pendientes.movimientos.forEach(function (movimiento) {
            if (foliosPendientes.has(movimiento.folioOrden)) esperando++;
            else enviables.push(movimiento);
          });

          return Promise.all(agruparPorFolio(enviables).map(sincronizarGrupo))
            .then(function (gruposResultados) {
              const resultadosMovimientos = [].concat.apply([], gruposResultados);
              return {
                ordenesSincronizadas: contar(resultadosOrdenes, 'sincronizado'),
                ordenesRechazadas: contar(resultadosOrdenes, 'rechazado'),
                movimientosSincronizados: contar(resultadosMovimientos, 'sincronizado'),
                movimientosRechazados: contar(resultadosMovimientos, 'rechazado'),
                pendientes: contar(resultadosOrdenes, 'pendiente') +
                  contar(resultadosMovimientos, 'pendiente') + esperando
              };
            });
        });
    }).then(function (resumen) {
      if (resumen.pendientes > 0) {
        // Rechazar hace que el navegador reprograme el evento sync.
        const error = new Error('Quedaron ' + resumen.pendientes + ' registros pendientes de sincronizar.');
        error.resumen = resumen;
        throw error;
      }
      return resumen;
    });
  }

  function sincronizarOutbox() {
    // Candado: si ya hay una sincronización en este contexto, se comparte su resultado.
    if (sincronizacionEnCurso) return sincronizacionEnCurso;

    sincronizacionEnCurso = ejecutarSincronizacion().finally(function () {
      sincronizacionEnCurso = null;
    });
    return sincronizacionEnCurso;
  }

  return { enviarOrden, enviarMovimiento, sincronizarOutbox };
})();
