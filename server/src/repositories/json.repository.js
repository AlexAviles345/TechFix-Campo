'use strict';

const fs = require('fs');
const path = require('path');

const COLECCIONES = ['catalogo-servicios', 'tecnicos', 'clientes', 'ordenes'];
let colaEscritura = Promise.resolve();

function directorioDatos() {
  return path.resolve(process.cwd(), process.env.DATA_DIR || './data/db');
}

function directorioSemillas() {
  return path.resolve(__dirname, '../../data/seed');
}

function rutaColeccion(nombre) {
  return path.join(directorioDatos(), nombre + '.json');
}

function validarNombreColeccion(nombre) {
  if (COLECCIONES.indexOf(nombre) === -1) {
    throw new Error('Colección no permitida: ' + nombre);
  }
}

function copiarSemillaSiFalta(nombre) {
  validarNombreColeccion(nombre);
  const destino = rutaColeccion(nombre);
  const origen = path.join(directorioSemillas(), nombre + '.json');

  return fs.promises.access(destino, fs.constants.F_OK)
    .catch(function (error) {
      if (error.code !== 'ENOENT') throw error;
      return fs.promises.copyFile(origen, destino);
    });
}

function inicializarDatos() {
  return fs.promises.mkdir(directorioDatos(), { recursive: true })
    .then(function () {
      return Promise.all(COLECCIONES.map(copiarSemillaSiFalta));
    });
}

function leer(nombre) {
  validarNombreColeccion(nombre);
  return fs.promises.readFile(rutaColeccion(nombre), 'utf8')
    .then(function (contenido) {
      const datos = JSON.parse(contenido);
      if (!Array.isArray(datos)) throw new Error('La colección ' + nombre + ' debe contener un arreglo JSON.');
      return datos;
    });
}

function escribir(nombre, elementos) {
  validarNombreColeccion(nombre);
  const destino = rutaColeccion(nombre);
  const temporal = destino + '.' + process.pid + '.' + Date.now() + '.tmp';
  const contenido = JSON.stringify(elementos, null, 2) + '\n';

  return fs.promises.writeFile(temporal, contenido, 'utf8')
    .then(function () { return fs.promises.rename(temporal, destino); })
    .catch(function (error) {
      return fs.promises.rm(temporal, { force: true })
        .catch(function () { return undefined; })
        .then(function () { throw error; });
    });
}

function actualizar(nombre, transformador) {
  const trabajo = colaEscritura
    .then(function () { return leer(nombre); })
    .then(function (elementos) {
      return Promise.resolve(transformador(elementos))
        .then(function (resultado) {
          return escribir(nombre, elementos).then(function () { return resultado; });
        });
    });

  colaEscritura = trabajo.catch(function () { return undefined; });
  return trabajo;
}

module.exports = {
  inicializarDatos: inicializarDatos,
  leer: leer,
  actualizar: actualizar
};
