'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar, ordenBase, vaciar, pendiente } = require('./support/contexto-orden');

test('Detalle: una orden remota se presenta sincronizada y bloqueada por RN-07', () => {
  const h = cargar();
  h.api.obtenerOrden = () => { const orden = ordenBase(); delete orden.estatusSync; return Promise.resolve(orden); };
  return h.montar().then(() => {
    assert.match(h.raiz.textContent, /Sincronizada/);
    assert.match(h.raiz.textContent, /Datos de recepción bloqueados/);
  });
});

test('Detalle: entrega exige saldo liquidado y prueba funcional y no crea movimientos inválidos', () => {
  const h = cargar({ orden: ordenBase({ estatusReparacion: 'reparado' }) });
  return h.montar()
    .then(() => h.boton('Avanzar a "Entregado"').emitir('click'))
    .then(() => {
      h.campo('orden-pago').value = '90';
      return h.boton('Confirmar cambio').emitir('click');
    }).then(() => {
      assert.equal(h.envios.length, 0); assert.match(h.raiz.textContent, /Falta liquidar/);
      h.campo('orden-pago').value = '100';
      return h.boton('Confirmar cambio').emitir('click');
    }).then(() => {
      assert.equal(h.envios.length, 0); assert.match(h.raiz.textContent, /prueba funcional/);
      h.campo('orden-prueba-funcional').checked = true;
      return h.boton('Confirmar cambio').emitir('click');
    }).then(() => {
      assert.equal(h.envios.length, 1); assert.equal(h.envios[0].estatusNuevo, 'entregado');
    });
});

test('Detalle: completar un guardado después de salir no genera un falso error ni afecta otro folio', () => {
  const h = cargar({ orden: ordenBase() }), pendienteRegistro = pendiente();
  let envio;
  return h.montar()
    .then(() => h.boton('Avanzar a "En diagnóstico"').emitir('click'))
    .then(() => {
      h.outbox.registrarCambioEstatus = () => pendienteRegistro.promesa;
      envio = h.boton('Confirmar cambio').emitir('click');
      return vaciar();
    }).then(() => {
      h.vista.desmontar();
      return h.montar('TFC-B');
    }).then(() => {
      pendienteRegistro.resolver({ idMovimiento: 'ID-A', estatusSync: 'sincronizado' });
      return envio;
    }).then(vaciar).then(() => {
      assert.ok(!h.avisos.some(texto => /No se pudo guardar/.test(texto)));
      assert.ok(h.avisos.some(texto => /TFC-A/.test(texto)));
      assert.match(h.raiz.textContent, /Orden TFC-B/);
      assert.equal(h.guardadas.get('TFC-A').estatusReparacion, 'recibido');
    });
});

test('Detalle: un reintento tras fallo local conserva idMovimiento y sus datos', () => {
  const h = cargar({ orden: ordenBase() }), intentos = [];
  return h.montar()
    .then(() => h.boton('Avanzar a "En diagnóstico"').emitir('click'))
    .then(() => {
      h.campo('orden-nota').value = 'Nota original';
      h.outbox.registrarCambioEstatus = movimiento => {
        intentos.push(JSON.parse(JSON.stringify(movimiento)));
        return intentos.length === 1 ? Promise.reject(new Error('Cuota de IndexedDB'))
          : Promise.resolve({ idMovimiento: movimiento.idMovimiento, estatusSync: 'sincronizado' });
      };
      return h.boton('Confirmar cambio').emitir('click');
    }).then(vaciar).then(() => {
      h.vista.desmontar();
      return h.montar();
    }).then(() => {
      const reintento = h.botones().find(b => /Reintentar cambio/.test(b.textContent));
      if (reintento) return reintento.emitir('click');
      return h.boton('Avanzar a "En diagnóstico"').emitir('click')
        .then(() => h.boton('Confirmar cambio').emitir('click'));
    }).then(() => {
      assert.equal(intentos.length, 2); assert.deepEqual(intentos[0], intentos[1]);
    });
});

test('Detalle: actualizar técnicos o sincronizar conserva los datos de un formulario abierto', () => {
  const h = cargar({ orden: ordenBase({ estatusReparacion: 'reparado' }) });
  return h.montar()
    .then(() => h.boton('Avanzar a "Entregado"').emitir('click'))
    .then(() => {
      h.campo('orden-pago').value = '25'; h.campo('orden-nota').value = 'No perder';
      h.campo('orden-prueba-funcional').checked = true;
      return h.vista.refrescar();
    }).then(() => {
      assert.equal(h.campo('orden-pago').value, '25');
      assert.equal(h.campo('orden-nota').value, 'No perder');
      assert.equal(h.campo('orden-prueba-funcional').checked, true);
    });
});

test('Detalle: importar una orden remota no reemplaza un cambio local concurrente', () => {
  const h = cargar();
  return h.montar().then(() => {
    h.guardadas.set('TFC-A', ordenBase({ estatusReparacion: 'diagnostico', saldoPendiente: 25 }));
    return h.boton('Avanzar a "En diagnóstico"').emitir('click');
  }).then(() => h.boton('Confirmar cambio').emitir('click'))
    .then(() => {
      assert.equal(h.envios.length, 0);
      assert.equal(h.guardadas.get('TFC-A').estatusReparacion, 'diagnostico');
      assert.equal(h.guardadas.get('TFC-A').saldoPendiente, 25);
      assert.ok(h.avisos.some(aviso => /orden cambió/.test(aviso)));
      h.boton('Avanzar a "Reparado"');
    });
});
