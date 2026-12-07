'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar, vaciar, pendiente } = require('./support/contexto-recepcion');

async function equipoPreparado(h, tipo = 'taller') {
  await vaciar();
  await h.elegir('recepcion-modo-cliente', 'nuevo');
  await h.escribir('recepcion-cliente-nombre', 'Cliente nuevo');
  await h.escribir('recepcion-cliente-telefono', '7771234567');
  await h.escribir('recepcion-cliente-direccion', 'Calle Uno');
  await h.escribir('recepcion-tecnico', 'TEC-01', 'change');
  await h.elegir('recepcion-tipo', tipo);
  await h.boton('Siguiente').emitir('click');
  for (const [id, valor] of Object.entries({ serie: 'SERIE-A', marca: 'Marca', modelo: 'Modelo', falla: 'No enciende', condicion: 'Sin golpes' })) {
    await h.escribir('recepcion-' + id, valor);
  }
  await h.escribir('recepcion-tipo-equipo', 'computo', 'change');
}

const servicio = (precio = 350) => ({ codigoServicio: 'SRV-1', descripcion: 'Diagnóstico',
  costoManoObra: precio, costoRefaccionBase: 0, tiempoEstimadoHoras: 1, aplicaGarantia: true });

async function cotizacionPreparada(h, precio = 350) {
  h.db.obtenerTodos = store => Promise.resolve(store === 'catalogo_servicios' ? [servicio(precio)] : h.db.clientes);
  await equipoPreparado(h);
  await h.boton('Siguiente').emitir('click');
  h.componentes.evidencia.alCambiar(['data:image/jpeg;base64,AA==']);
  await h.boton('Siguiente').emitir('click'); await vaciar();
  await h.boton('Agregar').emitir('click');
}

test('Cotización: anticipo obligatorio, mínimo y saldo para total superior al umbral', async () => {
  const h = cargar(); await cotizacionPreparada(h, 1800);
  await h.boton('Siguiente').emitir('click');
  assert.match(h.clase('recepcion__errores').textContent, /540/);
  await h.escribir('recepcion-anticipo', '400');
  await h.boton('Siguiente').emitir('click');
  assert.match(h.clase('recepcion__progreso').textContent, /Cotización/);
  await h.escribir('recepcion-anticipo', '540');
  assert.match(h.clase('recepcion__saldo').textContent, /1260/);
  await h.boton('Siguiente').emitir('click');
  h.boton('Confirmar recepción');
});

test('Confirmación: reintentar tras fallo local conserva el folio y la orden originales', async () => {
  const h = cargar(); await cotizacionPreparada(h); await h.boton('Siguiente').emitir('click');
  const ordenes = [];
  h.outbox.registrarOrden = orden => {
    ordenes.push(JSON.parse(JSON.stringify(orden)));
    return ordenes.length === 1 ? Promise.reject(new Error('Cuota de IndexedDB'))
      : Promise.resolve({ folio: orden.folioOrden, estatusSync: 'sincronizado' });
  };
  await h.boton('Confirmar recepción').emitir('click');
  assert.equal(h.clase('recepcion__formulario').disabled, true);
  h.vista.desmontar(); h.vista.montar(h.raiz); await vaciar();
  assert.equal(h.clase('recepcion__formulario').disabled, true);
  await h.clase('recepcion__confirmar').emitir('click');
  assert.equal(ordenes.length, 2);
  assert.equal(ordenes[0].folioOrden, ordenes[1].folioOrden);
  assert.equal(ordenes[0].fechaRecepcion, ordenes[1].fechaRecepcion);
  assert.equal(ordenes[0].equipo.numeroSerie, ordenes[1].equipo.numeroSerie);
  assert.deepEqual(h.rutas, ['#/bandeja']);
});

test('Confirmación: doble toque y Atrás durante el guardado no alteran la recepción', async () => {
  const h = cargar(); await cotizacionPreparada(h); await h.boton('Siguiente').emitir('click');
  const guardado = pendiente(); let llamadas = 0;
  h.outbox.registrarOrden = () => { llamadas++; return guardado.promesa; };
  const confirmar = h.boton('Confirmar recepción');
  const envio = confirmar.emitir('click'); await vaciar();
  await confirmar.emitir('click'); await h.boton('Atrás').emitir('click');
  assert.match(h.clase('recepcion__progreso').textContent, /Confirmación/);
  assert.equal(llamadas, 1);
  h.vista.desmontar(); h.vista.montar(h.raiz); await vaciar();
  assert.equal(h.clase('recepcion__confirmar').disabled, true);
  guardado.resolver({ folio: 'TFC-PRUEBA', estatusSync: 'pendiente' }); await envio;
  assert.match(h.clase('recepcion__progreso').textContent, /Cliente y técnico/);
});

test('Confirmación: un fallo en la revisión final de garantía impide enviar la orden', async () => {
  const h = cargar(); await cotizacionPreparada(h); await h.boton('Siguiente').emitir('click');
  h.db.buscarEntregasPorSerie = () => Promise.reject(new Error('Historial inaccesible'));
  await h.boton('Confirmar recepción').emitir('click');
  assert.equal(h.envios.length, 0);
  assert.match(h.raiz.textContent, /garantía/);
});

test('Cotización: refrescar los datos actualiza la tarifa seleccionada y conserva el buscador', async () => {
  const h = cargar(); await cotizacionPreparada(h);
  const buscador = h.campo('recepcion-buscar-servicio');
  await h.escribir('recepcion-buscar-servicio', 'diagnostico');
  h.db.obtenerTodos = store => Promise.resolve(store === 'catalogo_servicios' ? [servicio(1800)] : h.db.clientes);
  await h.vista.refrescarClientes();
  assert.equal(h.campo('recepcion-buscar-servicio'), buscador);
  assert.match(h.clase('recepcion__totales').textContent, /1800/);
  await h.boton('Siguiente').emitir('click');
  assert.match(h.clase('recepcion__progreso').textContent, /Cotización/);
});

test('Confirmación: una tarifa actualizada exige revisar el resumen antes de enviar', async () => {
  const h = cargar(); await cotizacionPreparada(h); await h.boton('Siguiente').emitir('click');
  h.db.obtenerTodos = store => Promise.resolve(store === 'catalogo_servicios' ? [servicio(450)] : h.db.clientes);
  await h.boton('Confirmar recepción').emitir('click');
  assert.equal(h.envios.length, 0);
  assert.ok(h.avisos.some(aviso => /cotización se actualizó/.test(aviso)));
  await h.boton('Confirmar recepción').emitir('click');
  assert.equal(h.envios[0].costoTotal, 450);
});

test('Cotización: 1500 exactos no requieren anticipo y la garantía elimina mano de obra', async () => {
  const h = cargar(); await cotizacionPreparada(h, 1500);
  const anticipo = h.campo('recepcion-anticipo');
  assert.equal(anticipo.required, false);
  h.db.buscarEntregasPorSerie = () => Promise.resolve([{ fecha: Date.now(), folioOrden: 'TFC-GARANTIA' }]);
  await h.vista.refrescarClientes();
  assert.match(h.clase('recepcion__totales').textContent, /Total\$0.00/);
  await h.boton('Siguiente').emitir('click');
  await h.boton('Confirmar recepción').emitir('click');
  assert.equal(h.envios[0].esGarantia, true);
  assert.equal(h.envios[0].costoTotal, 0);
  assert.equal(h.envios[0].anticipoPagado, 0);
});

test('Recepción: el fallo del historial bloquea el avance y permite reintentar RN-04', async () => {
  const h = cargar(); await equipoPreparado(h);
  h.db.buscarEntregasPorSerie = () => Promise.reject(new Error('IndexedDB inaccesible'));
  await h.boton('Siguiente').emitir('click');
  assert.match(h.clase('recepcion__progreso').textContent, /Equipo/);
  assert.match(h.clase('recepcion__errores').textContent, /reintentar/);
  h.db.buscarEntregasPorSerie = () => Promise.resolve([{ fecha: Date.now() - 86400000, folioOrden: 'TFC-GARANTIA' }]);
  await h.boton('Siguiente').emitir('click');
  assert.match(h.clase('recepcion__progreso').textContent, /Evidencia/);
  assert.match(h.clase('recepcion__garantia').textContent, /TFC-GARANTIA/);
});

test('Recepción: cambiar la serie durante Siguiente espera el historial de la nueva serie', async () => {
  const h = cargar(); await equipoPreparado(h);
  const a = pendiente(), b = pendiente(), consultas = [];
  h.db.buscarEntregasPorSerie = serie => { consultas.push(serie); return serie === 'SERIE-A' ? a.promesa : b.promesa; };
  const avance = h.boton('Siguiente').emitir('click'); await vaciar();
  await h.escribir('recepcion-serie', 'SERIE-B');
  a.resolver([]); await vaciar();
  assert.match(h.clase('recepcion__progreso').textContent, /Equipo/);
  assert.deepEqual(consultas, ['SERIE-A', 'SERIE-B']);
  b.resolver([{ fecha: Date.now(), folioOrden: 'TFC-SERIE-B' }]); await avance;
  assert.match(h.clase('recepcion__progreso').textContent, /Evidencia/);
  assert.match(h.clase('recepcion__garantia').textContent, /TFC-SERIE-B/);
});

test('Recepción: change y Siguiente comparten la consulta pendiente de la misma serie', async () => {
  const h = cargar(); await equipoPreparado(h);
  const consulta = pendiente(); let llamadas = 0;
  h.db.buscarEntregasPorSerie = () => { llamadas++; return consulta.promesa; };
  const cambio = h.campo('recepcion-serie').emitir('change');
  const avance = h.boton('Siguiente').emitir('click'); await vaciar();
  assert.equal(llamadas, 1); consulta.resolver([]); await Promise.all([cambio, avance]);
  assert.match(h.clase('recepcion__progreso').textContent, /Evidencia/);
});

test('Recepción: las consultas de una recepción descartada no alteran una nueva', async () => {
  const h = cargar(); await equipoPreparado(h);
  const antigua = pendiente(); h.db.buscarEntregasPorSerie = () => antigua.promesa;
  const avance = h.boton('Siguiente').emitir('click'); await vaciar();
  h.vista.reiniciar(); await equipoPreparado(h);
  const nueva = pendiente(); h.db.buscarEntregasPorSerie = () => nueva.promesa;
  const actual = h.boton('Siguiente').emitir('click'); await vaciar();
  antigua.resolver([{ fecha: Date.now(), folioOrden: 'TFC-ANTIGUA' }]); await avance;
  assert.equal(h.boton('Siguiente').disabled, true);
  assert.equal(h.clase('recepcion__garantia').hidden, true);
  nueva.resolver([]); await actual;
  assert.equal(h.boton('Siguiente').disabled, false);
  assert.match(h.clase('recepcion__progreso').textContent, /Evidencia/);
});

test('Recepción: la hidratación inicial actualiza los resultados sin recrear el buscador', async () => {
  const h = cargar(); await vaciar();
  const buscador = h.campo('recepcion-buscar-cliente');
  await h.escribir('recepcion-buscar-cliente', 'maria');
  assert.match(h.clase('recepcion__resultados').textContent, /No hay clientes/);
  const hidratacion = pendiente(); h.api.hidratarCatalogosLocales = () => hidratacion.promesa;
  h.cargarApp();
  h.db.clientes = [{ idCliente: 'CLI-MARIA', nombreCompleto: 'María López', telefono: '7771234567', clienteFrecuente: true }];
  hidratacion.resolver(); await vaciar();
  assert.match(h.clase('recepcion__resultados').textContent, /María López/);
  assert.equal(h.campo('recepcion-buscar-cliente'), buscador);
  assert.equal(buscador.value, 'maria');
  await h.elegir('recepcion-modo-cliente', 'nuevo');
  await h.escribir('recepcion-cliente-nombre', 'En captura');
  const nombre = h.campo('recepcion-cliente-nombre');
  await h.vista.refrescarClientes();
  assert.equal(h.campo('recepcion-cliente-nombre'), nombre);
  assert.equal(nombre.value, 'En captura');
});

test('Recepción: conserva fotos y ubicación al volver de otra vista y valida el resumen', async () => {
  const h = cargar(); await equipoPreparado(h, 'domicilio');
  await h.boton('Siguiente').emitir('click');
  h.componentes.evidencia.alCambiar(['data:image/jpeg;base64,AA==']);
  await h.boton('Siguiente').emitir('click');
  h.componentes.ubicacion.alCambiar({ metodo: 'manual', referenciaManual: { calle: 'Uno', colonia: 'Centro' } });
  h.vista.desmontar(); h.vista.montar(h.raiz); await vaciar();
  assert.match(h.raiz.textContent, /Ubicación registrada: Dirección manual: Uno, Centro/);
  // T4.4: el paso 5 exige al menos un servicio del catálogo antes del resumen.
  h.db.obtenerTodos = store => Promise.resolve(store === 'catalogo_servicios'
    ? [{ codigoServicio: 'SRV-1', descripcion: 'Diagnóstico', costoManoObra: 350, costoRefaccionBase: 0, tiempoEstimadoHoras: 1, aplicaGarantia: true }]
    : h.db.clientes);
  await h.boton('Siguiente').emitir('click'); await vaciar();
  await h.boton('Siguiente').emitir('click');
  assert.match(h.raiz.textContent, /Agrega al menos un servicio/);
  await h.boton('Agregar').emitir('click');
  await h.boton('Siguiente').emitir('click');
  assert.match(h.raiz.textContent, /Resumen de la recepción/);
  assert.match(h.raiz.textContent, /La orden está completa/);
  h.boton('Confirmar recepción');
  await h.boton('Atrás').emitir('click'); await h.boton('Atrás').emitir('click'); await h.boton('Atrás').emitir('click');
  assert.match(h.clase('recepcion__progreso').textContent, /Evidencia/);
  assert.equal(h.componentes.evidencia.fotos.length, 1);
  assert.ok(h.componentes.camaraApagada > 0);
});
