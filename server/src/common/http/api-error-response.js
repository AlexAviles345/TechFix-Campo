'use strict';

function obtenerRuta(req) {
  const ruta = req && req.originalUrl ? req.originalUrl : '';
  return ruta.split('?')[0];
}

function agruparErrores(detalles) {
  return detalles.reduce(function (errores, detalle) {
    const mensaje = String(detalle);
    const coincidencia = /^([a-z][a-zA-Z0-9_.\[\]-]*)\s/.exec(mensaje);
    const campo = coincidencia ? coincidencia[1] : 'general';
    if (!errores[campo]) errores[campo] = [];
    errores[campo].push(mensaje);
    return errores;
  }, {});
}

class ApiErrorResponse {
  constructor(req, statusCode, message, errorCode, details, specialAlert) {
    const detalles = Array.isArray(details) ? details : [];
    this.error = true;
    this.statusCode = statusCode;
    this.timestamp = Date.now();
    this.path = obtenerRuta(req);
    this.method = req && req.method ? req.method : '';
    this.message = message;
    this.errorCode = errorCode;
    this.details = detalles;

    if (errorCode === 'VALIDACION') {
      this.errors = agruparErrores(detalles.length > 0 ? detalles : [message]);
    }
    if (specialAlert === true) this.specialAlert = true;
  }
}

module.exports = ApiErrorResponse;
