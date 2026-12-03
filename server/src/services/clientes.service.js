'use strict';

const clientesRepository = require('../repositories/clientes.repository');

function listar(filtroFrecuente) {
  return clientesRepository.obtenerTodos().then(function (clientes) {
    if (typeof filtroFrecuente !== 'boolean') return clientes;
    return clientes.filter(function (cliente) { return cliente.clienteFrecuente === filtroFrecuente; });
  });
}

module.exports = { listar: listar };
