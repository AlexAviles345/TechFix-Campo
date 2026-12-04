'use strict';

const database = require('../../database/mysql');

function obtenerTodos() {
  return database.consultar(
    `SELECT id_tecnico AS idTecnico, nombre, especialidad, activo
     FROM tecnicos
     ORDER BY id_tecnico`
  ).then(function (filas) {
    return filas.map(function (fila) {
      fila.activo = Boolean(fila.activo);
      return fila;
    });
  });
}

module.exports = { obtenerTodos: obtenerTodos };
