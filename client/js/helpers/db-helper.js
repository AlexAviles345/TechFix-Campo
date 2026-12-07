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

  function ejecutar(stores, modo, operar) {
    return abrirDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        try {
          const tx = db.transaction(stores, modo);
          let resultado;
          tx.oncomplete = function () { resolve(resultado); };
          tx.onerror = function (evento) { reject(evento.target.error); };
          tx.onabort = function () {
            reject(tx.error || new DOMException('Se abortó la transacción.', 'AbortError'));
          };

          function abortar(error) {
            tx.abort();
            reject(error);
          }

          function observar(solicitud, alLeer = function (valor) { resultado = valor; }) {
            solicitud.onsuccess = function () {
              try {
                alLeer(solicitud.result);
              } catch (error) {
                abortar(error);
              }
            };
            solicitud.onerror = function () { reject(solicitud.error); };
          }

          try {
            resultado = operar(tx, observar);
          } catch (error) {
            abortar(error);
          }
        } finally {
          db.close();
        }
      });
    });
  }

  function guardar(store, objeto) {
    return ejecutar(store, 'readwrite', function (tx, observar) {
      observar(tx.objectStore(store).put(objeto));
    });
  }

  function obtener(store, llave) {
    return ejecutar(store, 'readonly', function (tx, observar) {
      observar(tx.objectStore(store).get(llave));
    });
  }

  function obtenerTodos(store) {
    return ejecutar(store, 'readonly', function (tx, observar) {
      observar(tx.objectStore(store).getAll());
    });
  }

  function obtenerPorIndice(store, indice, valor) {
    return ejecutar(store, 'readonly', function (tx, observar) {
      observar(tx.objectStore(store).index(indice).getAll(valor));
    });
  }

  function eliminar(store, llave) {
    return ejecutar(store, 'readwrite', function (tx, observar) {
      observar(tx.objectStore(store).delete(llave));
    });
  }

  function reemplazarTodos(store, items) {
    return ejecutar(store, 'readwrite', function (tx) {
      const datos = tx.objectStore(store);
      datos.clear();
      for (const item of items) {
        datos.put(item);
      }
      return items.length;
    });
  }

  function guardarOrdenNueva(orden) {
    const { ORDENES, CLIENTES } = CONFIG.STORES;
    return ejecutar([ORDENES, CLIENTES], 'readwrite', function (tx) {
      tx.objectStore(ORDENES).put(orden);
      tx.objectStore(CLIENTES).put(orden.cliente);
      return orden.folioOrden;
    });
  }

  function registrarMovimiento(movimiento) {
    const { BITACORA, ORDENES } = CONFIG.STORES;
    return ejecutar([BITACORA, ORDENES], 'readwrite', function (tx, observar) {
      const ordenes = tx.objectStore(ORDENES);
      tx.objectStore(BITACORA).add(movimiento);
      observar(ordenes.get(movimiento.folioOrden), function (orden) {
        if (!orden) throw new Error('No existe la orden ' + movimiento.folioOrden);

        orden.estatusReparacion = movimiento.estatusNuevo;
        orden.saldoPendiente = (Math.round(orden.saldoPendiente * 100) -
          Math.round((movimiento.pagoRecibido ?? 0) * 100)) / 100;
        if (movimiento.pruebaFuncional != null) orden.pruebaFuncional = movimiento.pruebaFuncional;
        if (movimiento.estatusNuevo === 'entregado') orden.fechaEntrega = movimiento.fecha;
        ordenes.put(orden);
      });
      return movimiento.idMovimiento;
    });
  }

  // Una consulta remota nunca reemplaza una recepción o movimientos locales
  // que aparecieron mientras se descargaba. La decisión es transaccional.
  function incorporarOrdenServidor(orden) {
    let resultado;
    return ejecutar(CONFIG.STORES.ORDENES, 'readwrite', function (tx, observar) {
      const store = tx.objectStore(CONFIG.STORES.ORDENES);
      observar(store.get(orden.folioOrden), function (local) {
        resultado = local || orden;
        if (!local) store.add(orden);
      });
    }).then(function () { return resultado; });
  }

  function modificarRegistro(store, llave, modificar) {
    return ejecutar(store, 'readwrite', function (tx, observar) {
      const datos = tx.objectStore(store);
      observar(datos.get(llave), function (registro) {
        if (!registro) throw new Error('No existe el registro ' + llave + ' en ' + store);

        modificar(registro);
        datos.put(registro);
      });
    });
  }

  function actualizarOrden(folio, cambios) {
    let ordenActualizada;
    return modificarRegistro(CONFIG.STORES.ORDENES, folio, function (orden) {
      if (orden.estatusSync === 'sincronizado' && Object.keys(cambios).length > 0) {
        const error = new Error('La recepción de una orden sincronizada es de solo lectura.');
        error.codigo = 'RN-07';
        throw error;
      }
      if (Object.hasOwn(cambios, 'folioOrden') && cambios.folioOrden !== folio) {
        throw new Error('El folio de una orden no se puede cambiar.');
      }
      Object.assign(orden, cambios);
      ordenActualizada = orden;
    }).then(function () { return ordenActualizada; });
  }

  function marcarRegistro(store, llave, estatusSync, motivo) {
    return modificarRegistro(store, llave, function (registro) {
      registro.estatusSync = estatusSync;
      registro.motivoRechazo = estatusSync === 'rechazado' ? (motivo ?? null) : null;
      registro.fechaSincronizacion = estatusSync === 'sincronizado' ? Date.now() : null;
    });
  }

  function marcarOrden(folio, estatusSync, motivo) {
    return marcarRegistro(CONFIG.STORES.ORDENES, folio, estatusSync, motivo);
  }

  function marcarMovimiento(id, estatusSync, motivo) {
    return marcarRegistro(CONFIG.STORES.BITACORA, id, estatusSync, motivo);
  }

  function obtenerPendientes() {
    const { ORDENES, BITACORA } = CONFIG.STORES;
    return Promise.all([
      obtenerPorIndice(ORDENES, 'por_estatusSync', 'pendiente'),
      obtenerPorIndice(BITACORA, 'por_estatusSync', 'pendiente')
    ]).then(function ([ordenes, movimientos]) {
      movimientos.sort(function (a, b) { return a.fecha - b.fecha; });
      return { ordenes, movimientos };
    });
  }

  function buscarEntregasPorSerie(numeroSerie) {
    return obtenerPorIndice(CONFIG.STORES.BITACORA, 'por_numeroSerie', numeroSerie)
      .then(function (movimientos) {
        return movimientos.filter(function (movimiento) {
          return movimiento.estatusNuevo === 'entregado' && movimiento.estatusSync !== 'rechazado';
        });
      });
  }

  function guardarEntregasServidor(ordenes) {
    const store = CONFIG.STORES.BITACORA;
    return ejecutar(store, 'readwrite', function (tx) {
      const bitacora = tx.objectStore(store);
      let cantidad = 0;
      for (const orden of ordenes) {
        if (orden.estatusReparacion !== 'entregado') continue;
        bitacora.put({
          idMovimiento: 'SRV-' + orden.folioOrden,
          folioOrden: orden.folioOrden,
          numeroSerie: orden.equipo.numeroSerie,
          estatusAnterior: 'reparado',
          estatusNuevo: 'entregado',
          fecha: orden.fechaEntrega,
          idTecnico: orden.idTecnicoAsignado,
          pruebaFuncional: orden.pruebaFuncional,
          origen: 'servidor',
          estatusSync: 'sincronizado',
          motivoRechazo: null,
          fechaSincronizacion: orden.fechaEntrega
        });
        cantidad++;
      }
      return cantidad;
    });
  }

  return {
    abrirDB, guardar, obtener, obtenerTodos, obtenerPorIndice, eliminar, reemplazarTodos,
    guardarOrdenNueva, registrarMovimiento, incorporarOrdenServidor, actualizarOrden, marcarOrden, marcarMovimiento,
    obtenerPendientes, buscarEntregasPorSerie, guardarEntregasServidor
  };
})();
