const DBHelper = (function () {
  'use strict';

  function abrirDB() {
    return new Promise(function (resolve, reject) {
      const solicitud = indexedDB.open(CONFIG.DB_NAME, CONFIG.DB_VERSION);
      let bloqueada = false;

      solicitud.onupgradeneeded = function (evento) {
        const db = solicitud.result;
        const stores = CONFIG.STORES;

        if (evento.oldVersion < 1) {
          db.createObjectStore(stores.CATALOGO, { keyPath: 'codigoServicio' });

          const clientes = db.createObjectStore(stores.CLIENTES, { keyPath: 'idCliente' });
          clientes.createIndex('por_telefono', 'telefono');

          const ordenes = db.createObjectStore(stores.ORDENES, { keyPath: 'folioOrden' });
          ordenes.createIndex('por_estatusSync', 'estatusSync');
          ordenes.createIndex('por_numeroSerie', 'equipo.numeroSerie');

          const bitacora = db.createObjectStore(stores.BITACORA, { keyPath: 'idMovimiento' });
          bitacora.createIndex('por_folio', 'folioOrden');
          bitacora.createIndex('por_numeroSerie', 'numeroSerie');
          bitacora.createIndex('por_estatusSync', 'estatusSync');
        }
      };

      solicitud.onsuccess = function () {
        const db = solicitud.result;
        if (bloqueada) {
          db.close();
          return;
        }

        db.onversionchange = function () { db.close(); };
        resolve(db);
      };
      solicitud.onerror = function () { reject(solicitud.error); };
      solicitud.onblocked = function () {
        bloqueada = true;
        reject(new Error('Otra conexión está bloqueando la actualización de IndexedDB.'));
      };
    });
  }

  function ejecutar(store, modo, operar) {
    return abrirDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          const tx = db.transaction(store, modo);
          let resultado;
          tx.oncomplete = function () { resolve(resultado); };
          tx.onerror = function (evento) { reject(evento.target.error); };
          tx.onabort = function () {
            reject(tx.error || new DOMException('Se abortó la transacción.', 'AbortError'));
          };

          try {
            resultado = operar(tx.objectStore(store), function (solicitud) {
              solicitud.onsuccess = function () { resultado = solicitud.result; };
              solicitud.onerror = function () { reject(solicitud.error); };
            });
          } catch (error) {
            tx.abort();
            reject(error);
          }
        } finally {
          db.close();
        }
      });
    });
  }

  function guardar(store, objeto) {
    return ejecutar(store, 'readwrite', function (datos, observar) {
      observar(datos.put(objeto));
    });
  }

  function obtener(store, llave) {
    return ejecutar(store, 'readonly', function (datos, observar) {
      observar(datos.get(llave));
    });
  }

  function obtenerTodos(store) {
    return ejecutar(store, 'readonly', function (datos, observar) {
      observar(datos.getAll());
    });
  }

  function obtenerPorIndice(store, indice, valor) {
    return ejecutar(store, 'readonly', function (datos, observar) {
      observar(datos.index(indice).getAll(valor));
    });
  }

  function eliminar(store, llave) {
    return ejecutar(store, 'readwrite', function (datos, observar) {
      observar(datos.delete(llave));
    });
  }

  function reemplazarTodos(store, items) {
    return ejecutar(store, 'readwrite', function (datos) {
      datos.clear();
      for (const item of items) {
        datos.put(item);
      }
      return items.length;
    });
  }

  return { abrirDB, guardar, obtener, obtenerTodos, obtenerPorIndice, eliminar, reemplazarTodos };
})();
