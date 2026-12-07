'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar, vaciar, pendiente } = require('./support/contexto-recepcion');

function equipoPreparado(h, tipo = 'taller') {
  return vaciar()
    .then(() => h.elegir('recepcion-modo-cliente', 'nuevo'))
    .then(() => h.escribir('recepcion-cliente-nombre', 'Cliente nuevo'))
    .then(() => h.escribir('recepcion-cliente-telefono', '7771234567'))
    .then(() => h.escribir('recepcion-cliente-direccion', 'Calle Uno'))
    .then(() => h.escribir('recepcion-tecnico', 'TEC-01', 'change'))
    .then(() => h.elegir('recepcion-tipo', tipo))
    .then(() => h.boton('Siguiente').emitir('click'))
    .then(() => Object.entries({ serie: 'SERIE-A', marca: 'Marca', modelo: 'Modelo', falla: 'No enciende', condicion: 'Sin golpes' })
      .reduce((cadena, [id, valor]) => cadena.then(() => h.escribir('recepcion-' + id, valor)), Promise.resolve()))
    .then(() => h.escribir('recepcion-tipo-equipo', 'computo', 'change'));
}

const servicio = (precio = 350) => ({ codigoServicio: 'SRV-1', descripcion: 'Diagnóstico',
  costoManoObra: precio, costoRefaccionBase: 0, tiempoEstimadoHoras: 1, aplicaGarantia: true });

function cotizacionPreparada(h, precio = 350) {
  h.db.obtenerTodos = store => Promise.resolve(store === 'catalogo_servicios' ? [servicio(precio)] : h.db.clientes);
  return equipoPreparado(h)
    .then(() => h.boton('Siguiente').emitir('click'))
    .then(() => {
      h.componentes.evidencia.alCambiar(['data:image/jpeg;base64,AA==']);
      return h.boton('Siguiente').emitir('click');
    }).then(vaciar).then(() => h.boton('Agregar').emitir('click'));
}

test('Cotización: anticipo obligatorio, mínimo y saldo para total superior al umbral', () => {
  const h = cargar();
  return cotizacionPreparada(h, 1800)
    .then(() => h.boton('Siguiente').emitir('click'))
    .then(() => {
      assert.match(h.clase('recepcion__errores').textContent, /540/);
      return h.escribir('recepcion-anticipo', '400');
    }).then(() => h.boton('Siguiente').emitir('click'))
    .then(() => {
      assert.match(h.clase('recepcion__progreso').textContent, /Cotización/);
      return h.escribir('recepcion-anticipo', '540');
    }).then(() => {
      assert.match(h.clase('recepcion__saldo').textContent, /1260/);
      return h.boton('Siguiente').emitir('click');
    }).then(() => { h.boton('Confirmar recepción'); });
});

test('Confirmación: el resumen y un fallo de validación no generan folio; confirmar genera uno', () => {
  const { webcrypto } = require('node:crypto');
  let llamadas = 0, antesDelResumen;
  const h = cargar({ crypto: { randomUUID: () => { llamadas++; return webcrypto.randomUUID(); } } });
  return cotizacionPreparada(h).then(() => {
    antesDelResumen = llamadas;
    return h.boton('Siguiente').emitir('click');
  }).then(() => {
    assert.equal(llamadas, antesDelResumen);
    h.db.buscarEntregasPorSerie = () => Promise.reject(new Error('Historial inaccesible'));
    return h.boton('Confirmar recepción').emitir('click');
  }).then(() => {
    assert.equal(llamadas, antesDelResumen);
    assert.equal(h.envios.length, 0);
    h.db.buscarEntregasPorSerie = () => Promise.resolve([]);
    // La validación fallida quita el botón; volver a Cotización reconstruye el resumen.
    return h.boton('Atrás').emitir('click');
  }).then(() => h.vista.refrescarClientes())
    .then(() => h.boton('Siguiente').emitir('click'))
    .then(() => h.boton('Confirmar recepción').emitir('click'))
    .then(() => {
      assert.equal(llamadas, antesDelResumen + 1);
      assert.equal(h.envios.length, 1);
      assert.match(h.envios[0].folioOrden, /^TFC-/);
    });
});

test('Confirmación: reintentar tras fallo local conserva el folio y la orden originales', () => {
  const h = cargar(), ordenes = [];
  return cotizacionPreparada(h)
    .then(() => h.boton('Siguiente').emitir('click'))
    .then(() => {
      h.outbox.registrarOrden = orden => {
        ordenes.push(JSON.parse(JSON.stringify(orden)));
        return ordenes.length === 1 ? Promise.reject(new Error('Cuota de IndexedDB'))
          : Promise.resolve({ folio: orden.folioOrden, estatusSync: 'sincronizado' });
      };
      return h.boton('Confirmar recepción').emitir('click');
    }).then(() => {
      assert.equal(h.clase('recepcion__formulario').disabled, true);
      h.vista.desmontar(); h.vista.montar(h.raiz);
      return vaciar();
    }).then(() => {
      assert.equal(h.clase('recepcion__formulario').disabled, true);
      return h.clase('recepcion__confirmar').emitir('click');
    }).then(() => {
      assert.equal(ordenes.length, 2);
      assert.equal(ordenes[0].folioOrden, ordenes[1].folioOrden);
      assert.equal(ordenes[0].fechaRecepcion, ordenes[1].fechaRecepcion);
      assert.equal(ordenes[0].equipo.numeroSerie, ordenes[1].equipo.numeroSerie);
      assert.deepEqual(h.rutas, ['#/bandeja']);
    });
});

test('Confirmación: doble toque y Atrás durante el guardado no alteran la recepción', () => {
  const h = cargar(), guardado = pendiente();
  let llamadas = 0, confirmar, envio;
  return cotizacionPreparada(h)
    .then(() => h.boton('Siguiente').emitir('click'))
    .then(() => {
      h.outbox.registrarOrden = () => { llamadas++; return guardado.promesa; };
      confirmar = h.boton('Confirmar recepción');
      envio = confirmar.emitir('click');
      return vaciar();
    }).then(() => confirmar.emitir('click'))
    .then(() => h.boton('Atrás').emitir('click'))
    .then(() => {
      assert.match(h.clase('recepcion__progreso').textContent, /Confirmación/);
      assert.equal(llamadas, 1);
      h.vista.desmontar(); h.vista.montar(h.raiz);
      return vaciar();
    }).then(() => {
      assert.equal(h.clase('recepcion__confirmar').disabled, true);
      guardado.resolver({ folio: 'TFC-PRUEBA', estatusSync: 'pendiente' });
      return envio;
    }).then(() => assert.match(h.clase('recepcion__progreso').textContent, /Cliente y técnico/));
});

test('Confirmación: un fallo en la revisión final de garantía impide enviar la orden', () => {
  const h = cargar();
  return cotizacionPreparada(h)
    .then(() => h.boton('Siguiente').emitir('click'))
    .then(() => {
      h.db.buscarEntregasPorSerie = () => Promise.reject(new Error('Historial inaccesible'));
      return h.boton('Confirmar recepción').emitir('click');
    }).then(() => {
      assert.equal(h.envios.length, 0);
      assert.match(h.raiz.textContent, /garantía/);
    });
});

test('Cotización: refrescar los datos actualiza la tarifa seleccionada y conserva el buscador', () => {
  const h = cargar();
  let buscador;
  return cotizacionPreparada(h).then(() => {
    buscador = h.campo('recepcion-buscar-servicio');
    return h.escribir('recepcion-buscar-servicio', 'diagnostico');
  }).then(() => {
    h.db.obtenerTodos = store => Promise.resolve(store === 'catalogo_servicios' ? [servicio(1800)] : h.db.clientes);
    return h.vista.refrescarClientes();
  }).then(() => {
    assert.equal(h.campo('recepcion-buscar-servicio'), buscador);
    assert.match(h.clase('recepcion__totales').textContent, /1800/);
    return h.boton('Siguiente').emitir('click');
  }).then(() => assert.match(h.clase('recepcion__progreso').textContent, /Cotización/));
});

test('Confirmación: una tarifa actualizada exige revisar el resumen antes de enviar', () => {
  const h = cargar();
  return cotizacionPreparada(h)
    .then(() => h.boton('Siguiente').emitir('click'))
    .then(() => {
      h.db.obtenerTodos = store => Promise.resolve(store === 'catalogo_servicios' ? [servicio(450)] : h.db.clientes);
      return h.boton('Confirmar recepción').emitir('click');
    }).then(() => {
      assert.equal(h.envios.length, 0);
      assert.ok(h.avisos.some(aviso => /cotización se actualizó/.test(aviso)));
      return h.boton('Confirmar recepción').emitir('click');
    }).then(() => assert.equal(h.envios[0].costoTotal, 450));
});

test('Cotización: 1500 exactos no requieren anticipo y la garantía elimina mano de obra', () => {
  const h = cargar();
  return cotizacionPreparada(h, 1500).then(() => {
    assert.equal(h.campo('recepcion-anticipo').required, false);
    h.db.buscarEntregasPorSerie = () => Promise.resolve([{ fecha: Date.now(), folioOrden: 'TFC-GARANTIA' }]);
    return h.vista.refrescarClientes();
  }).then(() => {
    assert.match(h.clase('recepcion__totales').textContent, /Total\$0.00/);
    return h.boton('Siguiente').emitir('click');
  }).then(() => h.boton('Confirmar recepción').emitir('click'))
    .then(() => {
      assert.equal(h.envios[0].esGarantia, true);
      assert.equal(h.envios[0].costoTotal, 0);
      assert.equal(h.envios[0].anticipoPagado, 0);
    });
});

test('Recepción: el fallo del historial bloquea el avance y permite reintentar RN-04', () => {
  const h = cargar();
  return equipoPreparado(h).then(() => {
    h.db.buscarEntregasPorSerie = () => Promise.reject(new Error('IndexedDB inaccesible'));
    return h.boton('Siguiente').emitir('click');
  }).then(() => {
    assert.match(h.clase('recepcion__progreso').textContent, /Equipo/);
    assert.match(h.clase('recepcion__errores').textContent, /reintentar/);
    h.db.buscarEntregasPorSerie = () => Promise.resolve([{ fecha: Date.now() - 86400000, folioOrden: 'TFC-GARANTIA' }]);
    return h.boton('Siguiente').emitir('click');
  }).then(() => {
    assert.match(h.clase('recepcion__progreso').textContent, /Evidencia/);
    assert.match(h.clase('recepcion__garantia').textContent, /TFC-GARANTIA/);
  });
});

test('Recepción: cambiar la serie durante Siguiente espera el historial de la nueva serie', () => {
  const h = cargar(), a = pendiente(), b = pendiente(), consultas = [];
  let avance;
  return equipoPreparado(h).then(() => {
    h.db.buscarEntregasPorSerie = serie => { consultas.push(serie); return serie === 'SERIE-A' ? a.promesa : b.promesa; };
    avance = h.boton('Siguiente').emitir('click');
    return vaciar();
  }).then(() => h.escribir('recepcion-serie', 'SERIE-B'))
    .then(() => { a.resolver([]); return vaciar(); })
    .then(() => {
      assert.match(h.clase('recepcion__progreso').textContent, /Equipo/);
      assert.deepEqual(consultas, ['SERIE-A', 'SERIE-B']);
      b.resolver([{ fecha: Date.now(), folioOrden: 'TFC-SERIE-B' }]);
      return avance;
    }).then(() => {
      assert.match(h.clase('recepcion__progreso').textContent, /Evidencia/);
      assert.match(h.clase('recepcion__garantia').textContent, /TFC-SERIE-B/);
    });
});

test('Recepción: change y Siguiente comparten la consulta pendiente de la misma serie', () => {
  const h = cargar(), consulta = pendiente();
  let llamadas = 0, cambio, avance;
  return equipoPreparado(h).then(() => {
    h.db.buscarEntregasPorSerie = () => { llamadas++; return consulta.promesa; };
    cambio = h.campo('recepcion-serie').emitir('change');
    avance = h.boton('Siguiente').emitir('click');
    return vaciar();
  }).then(() => {
    assert.equal(llamadas, 1); consulta.resolver([]);
    return Promise.all([cambio, avance]);
  }).then(() => assert.match(h.clase('recepcion__progreso').textContent, /Evidencia/));
});

test('Recepción: las consultas de una recepción descartada no alteran una nueva', () => {
  const h = cargar(), antigua = pendiente(), nueva = pendiente();
  let avance, actual;
  return equipoPreparado(h).then(() => {
    h.db.buscarEntregasPorSerie = () => antigua.promesa;
    avance = h.boton('Siguiente').emitir('click');
    return vaciar();
  }).then(() => {
    h.vista.reiniciar();
    return equipoPreparado(h);
  }).then(() => {
    h.db.buscarEntregasPorSerie = () => nueva.promesa;
    actual = h.boton('Siguiente').emitir('click');
    return vaciar();
  }).then(() => {
    antigua.resolver([{ fecha: Date.now(), folioOrden: 'TFC-ANTIGUA' }]);
    return avance;
  }).then(() => {
    assert.equal(h.boton('Siguiente').disabled, true);
    assert.equal(h.clase('recepcion__garantia').hidden, true);
    nueva.resolver([]);
    return actual;
  }).then(() => {
    assert.equal(h.boton('Siguiente').disabled, false);
    assert.match(h.clase('recepcion__progreso').textContent, /Evidencia/);
  });
});

test('Recepción: la hidratación inicial actualiza los resultados sin recrear el buscador', () => {
  const h = cargar(), hidratacion = pendiente();
  let buscador, nombre;
  return vaciar().then(() => {
    buscador = h.campo('recepcion-buscar-cliente');
    return h.escribir('recepcion-buscar-cliente', 'maria');
  }).then(() => {
    assert.match(h.clase('recepcion__resultados').textContent, /No hay clientes/);
    h.api.hidratarCatalogosLocales = () => hidratacion.promesa;
    h.cargarApp();
    h.db.clientes = [{ idCliente: 'CLI-MARIA', nombreCompleto: 'María López', telefono: '7771234567', clienteFrecuente: true }];
    hidratacion.resolver();
    return vaciar();
  }).then(() => {
    assert.match(h.clase('recepcion__resultados').textContent, /María López/);
    assert.equal(h.campo('recepcion-buscar-cliente'), buscador);
    assert.equal(buscador.value, 'maria');
    return h.elegir('recepcion-modo-cliente', 'nuevo');
  }).then(() => h.escribir('recepcion-cliente-nombre', 'En captura'))
    .then(() => {
      nombre = h.campo('recepcion-cliente-nombre');
      return h.vista.refrescarClientes();
    }).then(() => {
      assert.equal(h.campo('recepcion-cliente-nombre'), nombre);
      assert.equal(nombre.value, 'En captura');
    });
});

test('Recepción: conserva fotos y ubicación al volver de otra vista y valida el resumen', () => {
  const h = cargar();
  return equipoPreparado(h, 'domicilio')
    .then(() => h.boton('Siguiente').emitir('click'))
    .then(() => {
      h.componentes.evidencia.alCambiar(['data:image/jpeg;base64,AA==']);
      return h.boton('Siguiente').emitir('click');
    }).then(() => {
      h.componentes.ubicacion.alCambiar({ metodo: 'manual', referenciaManual: { calle: 'Uno', colonia: 'Centro' } });
      h.vista.desmontar(); h.vista.montar(h.raiz);
      return vaciar();
    }).then(() => {
      assert.match(h.raiz.textContent, /Ubicación registrada: Dirección manual: Uno, Centro/);
      // T4.4: el paso 5 exige al menos un servicio del catálogo antes del resumen.
      h.db.obtenerTodos = store => Promise.resolve(store === 'catalogo_servicios' ? [servicio()] : h.db.clientes);
      return h.boton('Siguiente').emitir('click');
    }).then(vaciar).then(() => h.boton('Siguiente').emitir('click'))
    .then(() => {
      assert.match(h.raiz.textContent, /Agrega al menos un servicio/);
      return h.boton('Agregar').emitir('click');
    }).then(() => h.boton('Siguiente').emitir('click'))
    .then(() => {
      assert.match(h.raiz.textContent, /Resumen de la recepción/);
      assert.match(h.raiz.textContent, /La orden está completa/);
      h.boton('Confirmar recepción');
      return h.boton('Atrás').emitir('click');
    }).then(() => h.boton('Atrás').emitir('click'))
    .then(() => h.boton('Atrás').emitir('click'))
    .then(() => {
      assert.match(h.clase('recepcion__progreso').textContent, /Evidencia/);
      assert.equal(h.componentes.evidencia.fotos.length, 1);
      assert.ok(h.componentes.camaraApagada > 0);
    });
});
