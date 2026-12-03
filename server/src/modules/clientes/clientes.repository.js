'use strict';

const database = require('../../database/mysql');

function obtenerTodos() {
  return database.consultar(
    `SELECT id_cliente AS idCliente,
            nombre_completo AS nombreCompleto,
            telefono,
            direccion,
            latitud_domicilio AS latitudDomicilio,
            longitud_domicilio AS longitudDomicilio,
            cliente_frecuente AS clienteFrecuente
     FROM clientes
     ORDER BY id_cliente`
  ).then(function (filas) {
    return filas.map(function (fila) {
      fila.clienteFrecuente = Boolean(fila.clienteFrecuente);
      return fila;
    });
  });
}

function upsert(cliente, conexion) {
  const ejecutor = conexion || database.obtenerPool();
  return ejecutor.execute(
    `INSERT INTO clientes
     (id_cliente, nombre_completo, telefono, direccion, latitud_domicilio, longitud_domicilio, cliente_frecuente)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       nombre_completo = VALUES(nombre_completo),
       telefono = VALUES(telefono),
       direccion = VALUES(direccion),
       latitud_domicilio = VALUES(latitud_domicilio),
       longitud_domicilio = VALUES(longitud_domicilio),
       cliente_frecuente = VALUES(cliente_frecuente)`,
    [cliente.idCliente, cliente.nombreCompleto, cliente.telefono, cliente.direccion,
      cliente.latitudDomicilio == null ? null : cliente.latitudDomicilio,
      cliente.longitudDomicilio == null ? null : cliente.longitudDomicilio,
      cliente.clienteFrecuente ? 1 : 0]
  ).then(function () { return cliente; });
}

module.exports = {
  obtenerTodos: obtenerTodos,
  upsert: upsert
};
