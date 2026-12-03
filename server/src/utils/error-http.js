'use strict';

class ErrorHttp extends Error {
  constructor(status, codigo, mensaje, detalles) {
    super(mensaje);
    this.name = 'ErrorHttp';
    this.status = status;
    this.codigo = codigo;
    this.detalles = detalles || [];
  }
}

module.exports = ErrorHttp;
