const OutboxService = (function () {
  'use strict';

  function intentarEnvio(enviar) {
    return Promise.resolve()
      .then(enviar)
      .then(function () {
        return { estatusSync: 'sincronizado', motivo: null };
      })
      .catch(function (error) {
        if (error.tipo === 'rechazo') {
          return { estatusSync: 'rechazado', motivo: error.message };
        }
        return { estatusSync: 'pendiente', motivo: null };
      });
  }

  function aplicarResultado(registro, { estatusSync, motivo }) {
    registro.estatusSync = estatusSync;
    registro.motivoRechazo = motivo;
    registro.fechaSincronizacion = estatusSync === 'sincronizado' ? Date.now() : null;
  }

  function registrarOrden(orden) {
    return intentarEnvio(function () { return SyncHelper.enviarOrden(orden); })
      .then(function (resultado) {
        aplicarResultado(orden, resultado);
        return DBHelper.guardarOrdenNueva(orden);
      })
      .then(function () {
        if (orden.estatusSync === 'pendiente') return SyncCliente.programarSincronizacion();
      })
      .then(function () {
        return { folio: orden.folioOrden, estatusSync: orden.estatusSync };
      });
  }

  function registrarCambioEstatus(movimiento) {
    return DBHelper.obtener(CONFIG.STORES.ORDENES, movimiento.folioOrden)
      .then(function (orden) {
        if (!orden) throw new Error('No existe la orden ' + movimiento.folioOrden);
        if (orden.estatusSync === 'pendiente' || typeof SyncHelper === 'undefined') {
          return { estatusSync: 'pendiente', motivo: null };
        }
        return intentarEnvio(function () { return SyncHelper.enviarMovimiento(movimiento); });
      })
      .then(function (resultado) {
        aplicarResultado(movimiento, resultado);
        return DBHelper.registrarMovimiento(movimiento);
      })
      .then(function (idMovimiento) {
        const { estatusSync } = movimiento;
        const resultado = { idMovimiento, estatusSync };
        if (estatusSync === 'pendiente' && typeof SyncCliente !== 'undefined') {
          return Promise.resolve(SyncCliente.programarSincronizacion())
            .then(function () { return resultado; });
        }
        return resultado;
      });
  }

  function obtenerBandeja() {
    const { ORDENES, BITACORA } = CONFIG.STORES;
    return Promise.all([
      DBHelper.obtenerTodos(ORDENES),
      DBHelper.obtenerPorIndice(BITACORA, 'por_estatusSync', 'pendiente'),
      DBHelper.obtenerPorIndice(BITACORA, 'por_estatusSync', 'rechazado')
    ]).then(function ([ordenes, pendientes, rechazados]) {
      const movimientos = pendientes.concat(rechazados).sort(function (a, b) { return a.fecha - b.fecha; });
      return { ordenes, movimientos };
    });
  }

  return { registrarOrden, registrarCambioEstatus, obtenerBandeja };
})();
