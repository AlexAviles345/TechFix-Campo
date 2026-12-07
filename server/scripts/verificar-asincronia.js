'use strict';

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '../..');
const DIRECTORIOS = ['client', 'server/src', 'server/test', 'server/scripts'];
// Se construye por partes para que el propio verificador pase la comprobación.
const PATRON_PROHIBIDO = new RegExp('\\b(?:as' + 'ync|aw' + 'ait)\\b');

function buscarArchivosJavaScript(directorio) {
  return fs.readdirSync(directorio, { withFileTypes: true }).reduce(function (archivos, entrada) {
    const ruta = path.join(directorio, entrada.name);
    if (entrada.isDirectory()) return archivos.concat(buscarArchivosJavaScript(ruta));
    if (entrada.isFile() && /\.(?:js|cjs|mjs)$/.test(entrada.name)) archivos.push(ruta);
    return archivos;
  }, []);
}

const coincidencias = [];

DIRECTORIOS.flatMap(function (directorio) {
  return buscarArchivosJavaScript(path.join(RAIZ, directorio));
}).forEach(function (archivo) {
  fs.readFileSync(archivo, 'utf8').split(/\r?\n/).forEach(function (linea, indice) {
    if (PATRON_PROHIBIDO.test(linea)) {
      coincidencias.push(path.relative(RAIZ, archivo) + ':' + (indice + 1) + ' ' + linea.trim());
    }
  });
});

if (coincidencias.length > 0) {
  console.error('Se encontraron palabras reservadas de asincronía no permitidas:');
  coincidencias.forEach(function (coincidencia) { console.error(coincidencia); });
  process.exitCode = 1;
} else {
  console.log('Verificación correcta: cliente, API, pruebas y scripts usan únicamente promesas explícitas.');
}
