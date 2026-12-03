'use strict';

const assert = require('node:assert/strict');
const schema = require('../src/database/schema');
const database = require('../src/database/mysql');
const catalogoRepository = require('../src/repositories/catalogo.repository');
const tecnicosRepository = require('../src/repositories/tecnicos.repository');
const clientesRepository = require('../src/repositories/clientes.repository');
const ordenesRepository = require('../src/repositories/ordenes.repository');

schema.inicializarBaseDatos()
  .then(function () {
    return Promise.all([
      catalogoRepository.obtenerTodos(),
      tecnicosRepository.obtenerTodos(),
      clientesRepository.obtenerTodos(),
      ordenesRepository.obtenerTodos(),
      ordenesRepository.buscarPorFolio('TFC-261120-1530-SEED')
    ]);
  })
  .then(function (resultados) {
    assert.ok(resultados[0].length >= 8, 'El catálogo semilla no fue importado.');
    assert.ok(resultados[1].length >= 4, 'Los técnicos semilla no fueron importados.');
    assert.ok(resultados[2].length >= 3, 'Los clientes semilla no fueron importados.');
    assert.ok(resultados[3].length >= 2, 'Las órdenes semilla no fueron importadas.');
    assert.ok(resultados[4], 'No se encontró la orden de garantía semilla.');
    assert.equal(resultados[4].movimientos.length, 3, 'No se importaron los movimientos semilla.');
    console.log('Integración MySQL correcta: esquema, semillas y repositorios disponibles.');
  })
  .then(function () { return database.cerrar(); })
  .catch(function (error) {
    console.error('Falló la integración MySQL:', error);
    return database.cerrar().finally(function () { process.exitCode = 1; });
  });
