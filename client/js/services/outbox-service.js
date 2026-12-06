const OutboxService = (function () {
  'use strict';

  function registrarOrden(orden) {
    return Promise.resolve()
      .then(function () {
        return SyncHelper.enviarOrden(orden);
      })
      .then(function () {
        return { estatusSync: 'sincronizado', motivo: null };
      })
      .catch(function (error) {
        if (error.tipo === 'rechazo') {
          return { estatusSync: 'rechazado', motivo: error.message };
        }
        return { estatusSync: 'pendiente', motivo: null };
      })
      .then(function ({ estatusSync, motivo }) {
        orden.estatusSync = estatusSync;
        orden.motivoRechazo = motivo;
        orden.fechaSincronizacion = estatusSync === 'sincronizado' ? Date.now() : null;
        return DBHelper.guardarOrdenNueva(orden);
      })
      .then(function () {
        if (orden.estatusSync === 'pendiente') return SyncCliente.programarSincronizacion();
      })
      .then(function () {
        return { folio: orden.folioOrden, estatusSync: orden.estatusSync };
      });
  }

  return { registrarOrden };
})();
