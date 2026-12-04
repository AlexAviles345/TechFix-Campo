'use strict';

const mysql = require('mysql2/promise');

let pool;

function crearPool() {
  return mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    database: process.env.DB_NAME || 'techfix_campo',
    user: process.env.DB_USER || 'techfix',
    password: process.env.DB_PASSWORD || 'techfix_local',
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
    queueLimit: 0,
    decimalNumbers: true,
    supportBigNumbers: true,
    bigNumberStrings: false,
    charset: 'utf8mb4'
  });
}

function obtenerPool() {
  if (!pool) pool = crearPool();
  return pool;
}

function consultar(sql, parametros) {
  return obtenerPool().execute(sql, parametros || []).then(function (resultado) {
    return resultado[0];
  });
}

function conTransaccion(trabajo) {
  let conexion;
  return obtenerPool().getConnection()
    .then(function (obtenida) {
      conexion = obtenida;
      return conexion.beginTransaction();
    })
    .then(function () { return trabajo(conexion); })
    .then(function (resultado) {
      return conexion.commit().then(function () {
        conexion.release();
        return resultado;
      });
    })
    .catch(function (error) {
      if (!conexion) throw error;
      return conexion.rollback()
        .catch(function () { return undefined; })
        .then(function () {
          conexion.release();
          throw error;
        });
    });
}

function cerrar() {
  if (!pool) return Promise.resolve();
  const actual = pool;
  pool = undefined;
  return actual.end();
}

module.exports = {
  obtenerPool: obtenerPool,
  consultar: consultar,
  conTransaccion: conTransaccion,
  cerrar: cerrar
};
