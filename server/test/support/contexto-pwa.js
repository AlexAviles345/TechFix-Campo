'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const cliente = path.resolve(__dirname, '../../../client');
const AHORA = 1800000000000;
const BASE_API = 'https://techfix-campo.duckdns.org/api/v1';

function cargar(opciones) {
  const ajustes = opciones || {};
  const respuestas = new Map();
  const historial = new Map();
  const contenedores = new Map([['techfix-datos-v1', respuestas], ['techfix-historial-v1', historial]]);
  const eventos = {};
  const llamadas = [];
  const guardados = [];
  function abrirCache(nombre) {
    if (ajustes.sinCache) return Promise.reject(new Error('Cache Storage no disponible.'));
    if (!contenedores.has(nombre)) contenedores.set(nombre, new Map());
    const datos = contenedores.get(nombre);
    return Promise.resolve({
      match: function (request) {
        const respuesta = datos.get(request.url);
        return Promise.resolve(respuesta && respuesta.clone());
      },
      put: function (request, respuesta) {
        if (ajustes.sinCuota) return Promise.reject(new Error('Cuota agotada.'));
        // Cache.put elimina la entrada previa y agrega la respuesta al final.
        datos.delete(request.url);
        datos.set(request.url, respuesta.clone());
        return Promise.resolve();
      },
      keys: function () { return Promise.resolve(Array.from(datos.keys(), function (url) { return new Request(url); })); },
      delete: function (request) { return Promise.resolve(datos.delete(request.url)); }
    });
  }
  const contexto = {
    URL, URLSearchParams, Request, Response, Headers, Promise,
    Date: { now: function () { return AHORA; } },
    console: { warn: function () {} },
    self: {
      location: { hostname: 'app.example', origin: 'https://app.example' },
      addEventListener: function (tipo, callback) { eventos[tipo] = callback; }
    },
    importScripts: function () {},
    caches: { open: abrirCache },
    fetch: function (request) {
      const url = typeof request === 'string' ? request : request.url;
      llamadas.push(url);
      if (ajustes.sinRed) return Promise.reject(new Error('Sin red.'));
      if (ajustes.responder) return ajustes.responder(url);
      return Promise.resolve(new Response(JSON.stringify({ error: false, data: [] }), {
        headers: { 'Content-Type': 'application/json' }
      }));
    },
    DBHelper: {
      reemplazarTodos: function (store, datos) { guardados.push({ store, datos }); return Promise.resolve(); },
      guardar: function (store, datos) { guardados.push({ store, datos }); return Promise.resolve(); },
      guardarEntregasServidor: function (datos) { guardados.push({ entregas: datos }); return Promise.resolve(); }
    }
  };
  vm.createContext(contexto);
  ['js/config.js', 'js/services/api-client.js', 'sw.js'].forEach(function (archivo) {
    vm.runInContext(fs.readFileSync(path.join(cliente, archivo), 'utf8'), contexto);
  });
  const modulos = vm.runInContext('({ ApiClient, CONFIG })', contexto);
  return { contexto, respuestas, historial, eventos, llamadas, guardados, api: modulos.ApiClient, config: modulos.CONFIG };
}

module.exports = { cargar, AHORA, BASE_API };
