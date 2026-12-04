'use strict';

const crearApp = require('./app');
const schema = require('./database/schema');
const database = require('./database/mysql');

const puerto = Number(process.env.PORT || 3000);

schema.inicializarBaseDatos()
  .then(function () {
    const app = crearApp();
    app.listen(puerto, function () {
      console.log('TechFix Campo API disponible en el puerto ' + puerto + '.');
      console.log('Swagger UI: http://localhost:' + puerto + '/api-docs');
    });
  })
  .catch(function (error) {
    console.error('No fue posible iniciar la API:', error);
    return database.cerrar().finally(function () { process.exitCode = 1; });
  });

function cerrarServidor(senal) {
  console.log('Cerrando conexiones por ' + senal + '.');
  return database.cerrar().finally(function () { process.exit(0); });
}

process.on('SIGTERM', function () { cerrarServidor('SIGTERM'); });
process.on('SIGINT', function () { cerrarServidor('SIGINT'); });
