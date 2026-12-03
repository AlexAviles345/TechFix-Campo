'use strict';

function exito(res, data, status) {
  return res.status(status || 200).json({ ok: true, data: data });
}

function error(res, status, codigo, mensaje, detalles) {
  return res.status(status).json({
    ok: false,
    error: {
      codigo: codigo,
      mensaje: mensaje,
      detalles: detalles || []
    }
  });
}

module.exports = {
  exito: exito,
  error: error
};
