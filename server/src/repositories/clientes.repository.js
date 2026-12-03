'use strict';

const jsonRepository = require('./json.repository');

function obtenerTodos() {
  return jsonRepository.leer('clientes');
}

function upsert(cliente) {
  return jsonRepository.actualizar('clientes', function (clientes) {
    const indice = clientes.findIndex(function (actual) { return actual.idCliente === cliente.idCliente; });
    if (indice === -1) clientes.push(cliente);
    else clientes[indice] = cliente;
    return cliente;
  });
}

module.exports = {
  obtenerTodos: obtenerTodos,
  upsert: upsert
};
