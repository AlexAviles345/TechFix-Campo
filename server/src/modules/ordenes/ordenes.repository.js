'use strict';

const database = require('../../database/mysql');
const clientesRepository = require('../clientes/clientes.repository');

const SELECT_ORDEN = `SELECT folio_orden, id_cliente, cliente_json, id_tecnico_asignado,
  tipo_recepcion, numero_serie, equipo_json, es_garantia, folio_garantia_origen,
  servicios_cotizados_json, costo_total, anticipo_pagado, saldo_pendiente,
  estatus_reparacion, geolocalizacion_json, prueba_funcional_json,
  fecha_recepcion, fecha_entrega, fecha_registro_servidor
  FROM ordenes`;

function parsearJson(valor) {
  if (valor === null || valor === undefined) return null;
  return typeof valor === 'string' ? JSON.parse(valor) : valor;
}

function mapearOrden(fila) {
  return {
    folioOrden: fila.folio_orden,
    idCliente: fila.id_cliente,
    cliente: parsearJson(fila.cliente_json),
    idTecnicoAsignado: fila.id_tecnico_asignado,
    tipoRecepcion: fila.tipo_recepcion,
    equipo: parsearJson(fila.equipo_json),
    esGarantia: Boolean(fila.es_garantia),
    folioGarantiaOrigen: fila.folio_garantia_origen,
    serviciosCotizados: parsearJson(fila.servicios_cotizados_json),
    costoTotal: Number(fila.costo_total),
    anticipoPagado: Number(fila.anticipo_pagado),
    saldoPendiente: Number(fila.saldo_pendiente),
    estatusReparacion: fila.estatus_reparacion,
    geolocalizacionRecepcion: parsearJson(fila.geolocalizacion_json),
    pruebaFuncional: parsearJson(fila.prueba_funcional_json),
    fechaRecepcion: Number(fila.fecha_recepcion),
    fechaEntrega: fila.fecha_entrega === null ? null : Number(fila.fecha_entrega),
    fechaRegistroServidor: Number(fila.fecha_registro_servidor),
    movimientos: []
  };
}

function mapearMovimiento(fila) {
  return {
    idMovimiento: fila.id_movimiento,
    folioOrden: fila.folio_orden,
    numeroSerie: fila.numero_serie,
    estatusAnterior: fila.estatus_anterior,
    estatusNuevo: fila.estatus_nuevo,
    fecha: Number(fila.fecha),
    idTecnico: fila.id_tecnico,
    pagoRecibido: Number(fila.pago_recibido),
    pruebaFuncional: parsearJson(fila.prueba_funcional_json),
    nota: fila.nota,
    origen: fila.origen
  };
}

function obtenerTodos() {
  return database.consultar(SELECT_ORDEN + ' ORDER BY fecha_recepcion DESC')
    .then(function (filas) { return filas.map(mapearOrden); });
}

function insertarOrden(conexion, orden) {
  return conexion.execute(
    `INSERT INTO ordenes
     (folio_orden, id_cliente, cliente_json, id_tecnico_asignado, tipo_recepcion,
      numero_serie, equipo_json, es_garantia, folio_garantia_origen,
      servicios_cotizados_json, costo_total, anticipo_pagado, saldo_pendiente,
      estatus_reparacion, geolocalizacion_json, prueba_funcional_json,
      fecha_recepcion, fecha_entrega, fecha_registro_servidor)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [orden.folioOrden, orden.idCliente, JSON.stringify(orden.cliente), orden.idTecnicoAsignado,
      orden.tipoRecepcion, orden.equipo.numeroSerie, JSON.stringify(orden.equipo),
      orden.esGarantia ? 1 : 0, orden.folioGarantiaOrigen || null, JSON.stringify(orden.serviciosCotizados),
      orden.costoTotal, orden.anticipoPagado, orden.saldoPendiente, orden.estatusReparacion,
      orden.geolocalizacionRecepcion ? JSON.stringify(orden.geolocalizacionRecepcion) : null,
      orden.pruebaFuncional ? JSON.stringify(orden.pruebaFuncional) : null,
      orden.fechaRecepcion, orden.fechaEntrega == null ? null : orden.fechaEntrega, orden.fechaRegistroServidor]
  );
}

function registrar(orden, validarNuevaOrden) {
  return database.conTransaccion(function (conexion) {
    return conexion.execute(SELECT_ORDEN + ' WHERE folio_orden = ? FOR UPDATE', [orden.folioOrden])
      .then(function (resultado) {
        if (resultado[0].length > 0) {
          return { creada: false, orden: mapearOrden(resultado[0][0]) };
        }
        validarNuevaOrden();
        return clientesRepository.upsert(orden.cliente, conexion)
          .then(function () { return insertarOrden(conexion, orden); })
          .then(function () { return { creada: true, orden: orden }; });
      });
  }).catch(function (error) {
    if (error.code !== 'ER_DUP_ENTRY') throw error;
    return buscarPorFolio(orden.folioOrden).then(function (existente) {
      return { creada: false, orden: existente };
    });
  });
}

function buscarPorFolio(folio) {
  return Promise.all([
    database.consultar(SELECT_ORDEN + ' WHERE folio_orden = ?', [folio]),
    database.consultar(
      `SELECT id_movimiento, folio_orden, numero_serie, estatus_anterior, estatus_nuevo,
              fecha, id_tecnico, pago_recibido, prueba_funcional_json, nota, origen
       FROM movimientos WHERE folio_orden = ? ORDER BY fecha`,
      [folio]
    )
  ]).then(function (resultados) {
    if (resultados[0].length === 0) return undefined;
    const orden = mapearOrden(resultados[0][0]);
    orden.movimientos = resultados[1].map(mapearMovimiento);
    return orden;
  });
}

function actualizarOrdenPorMovimiento(conexion, orden) {
  return conexion.execute(
    `UPDATE ordenes
     SET saldo_pendiente = ?, estatus_reparacion = ?, prueba_funcional_json = ?, fecha_entrega = ?
     WHERE folio_orden = ?`,
    [orden.saldoPendiente, orden.estatusReparacion,
      orden.pruebaFuncional ? JSON.stringify(orden.pruebaFuncional) : null,
      orden.fechaEntrega, orden.folioOrden]
  );
}

function insertarMovimiento(conexion, movimiento) {
  return conexion.execute(
    `INSERT INTO movimientos
     (id_movimiento, folio_orden, numero_serie, estatus_anterior, estatus_nuevo,
      fecha, id_tecnico, pago_recibido, prueba_funcional_json, nota, origen)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [movimiento.idMovimiento, movimiento.folioOrden, movimiento.numeroSerie,
      movimiento.estatusAnterior, movimiento.estatusNuevo, movimiento.fecha,
      movimiento.idTecnico, movimiento.pagoRecibido,
      movimiento.pruebaFuncional ? JSON.stringify(movimiento.pruebaFuncional) : null,
      movimiento.nota || '', movimiento.origen]
  );
}

function registrarMovimiento(folio, movimiento, validarYAplicar) {
  return database.conTransaccion(function (conexion) {
    let orden;
    return conexion.execute(SELECT_ORDEN + ' WHERE folio_orden = ? FOR UPDATE', [folio])
      .then(function (resultadoOrden) {
        if (resultadoOrden[0].length === 0) return { tipo: 'no_encontrada' };
        orden = mapearOrden(resultadoOrden[0][0]);
        return conexion.execute(
          `SELECT id_movimiento, folio_orden, numero_serie, estatus_anterior, estatus_nuevo,
                  fecha, id_tecnico, pago_recibido, prueba_funcional_json, nota, origen
           FROM movimientos WHERE id_movimiento = ?`,
          [movimiento.idMovimiento]
        ).then(function (resultadoMovimiento) {
          if (resultadoMovimiento[0].length > 0) {
            const existente = mapearMovimiento(resultadoMovimiento[0][0]);
            return {
              tipo: existente.folioOrden === folio ? 'existente' : 'conflicto_movimiento',
              orden: orden,
              movimiento: existente
            };
          }

          validarYAplicar(orden);
          return actualizarOrdenPorMovimiento(conexion, orden)
            .then(function () { return insertarMovimiento(conexion, movimiento); })
            .then(function () { return { tipo: 'creado', orden: orden, movimiento: movimiento }; });
        });
      });
  });
}

module.exports = {
  obtenerTodos: obtenerTodos,
  registrar: registrar,
  buscarPorFolio: buscarPorFolio,
  registrarMovimiento: registrarMovimiento
};
