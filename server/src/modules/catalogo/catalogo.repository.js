'use strict';

const database = require('../../database/mysql');

function obtenerTodos() {
  return database.consultar(
    `SELECT codigo_servicio AS codigoServicio,
            descripcion,
            costo_mano_obra AS costoManoObra,
            costo_refaccion_base AS costoRefaccionBase,
            tiempo_estimado_horas AS tiempoEstimadoHoras,
            aplica_garantia AS aplicaGarantia
     FROM catalogo_servicios
     ORDER BY codigo_servicio`
  ).then(function (filas) {
    return filas.map(function (fila) {
      fila.aplicaGarantia = Boolean(fila.aplicaGarantia);
      return fila;
    });
  });
}

module.exports = { obtenerTodos: obtenerTodos };
