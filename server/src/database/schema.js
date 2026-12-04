'use strict';

const fs = require('fs');
const path = require('path');
const database = require('./mysql');

const SENTENCIAS_ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS catalogo_servicios (
    codigo_servicio VARCHAR(40) PRIMARY KEY,
    descripcion VARCHAR(255) NOT NULL,
    costo_mano_obra DECIMAL(12,2) NOT NULL,
    costo_refaccion_base DECIMAL(12,2) NOT NULL,
    tiempo_estimado_horas DECIMAL(8,2) NOT NULL,
    aplica_garantia BOOLEAN NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
  `CREATE TABLE IF NOT EXISTS tecnicos (
    id_tecnico VARCHAR(40) PRIMARY KEY,
    nombre VARCHAR(160) NOT NULL,
    especialidad VARCHAR(30) NOT NULL,
    activo BOOLEAN NOT NULL,
    INDEX idx_tecnicos_activo (activo)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
  `CREATE TABLE IF NOT EXISTS clientes (
    id_cliente VARCHAR(50) PRIMARY KEY,
    nombre_completo VARCHAR(180) NOT NULL,
    telefono VARCHAR(30) NOT NULL,
    direccion VARCHAR(300) NOT NULL,
    latitud_domicilio DECIMAL(10,7) NULL,
    longitud_domicilio DECIMAL(10,7) NULL,
    cliente_frecuente BOOLEAN NOT NULL,
    INDEX idx_clientes_telefono (telefono),
    INDEX idx_clientes_frecuente (cliente_frecuente)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
  `CREATE TABLE IF NOT EXISTS ordenes (
    folio_orden VARCHAR(60) PRIMARY KEY,
    id_cliente VARCHAR(50) NOT NULL,
    cliente_json JSON NOT NULL,
    id_tecnico_asignado VARCHAR(40) NOT NULL,
    tipo_recepcion VARCHAR(20) NOT NULL,
    numero_serie VARCHAR(120) NOT NULL,
    equipo_json JSON NOT NULL,
    es_garantia BOOLEAN NOT NULL,
    folio_garantia_origen VARCHAR(60) NULL,
    servicios_cotizados_json JSON NOT NULL,
    costo_total DECIMAL(12,2) NOT NULL,
    anticipo_pagado DECIMAL(12,2) NOT NULL,
    saldo_pendiente DECIMAL(12,2) NOT NULL,
    estatus_reparacion VARCHAR(20) NOT NULL,
    geolocalizacion_json JSON NULL,
    prueba_funcional_json JSON NULL,
    fecha_recepcion BIGINT NOT NULL,
    fecha_entrega BIGINT NULL,
    fecha_registro_servidor BIGINT NOT NULL,
    INDEX idx_ordenes_estatus (estatus_reparacion),
    INDEX idx_ordenes_numero_serie (numero_serie),
    INDEX idx_ordenes_tecnico (id_tecnico_asignado),
    INDEX idx_ordenes_fecha_recepcion (fecha_recepcion),
    INDEX idx_ordenes_fecha_entrega (fecha_entrega)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
  `CREATE TABLE IF NOT EXISTS movimientos (
    id_movimiento VARCHAR(80) PRIMARY KEY,
    folio_orden VARCHAR(60) NOT NULL,
    numero_serie VARCHAR(120) NOT NULL,
    estatus_anterior VARCHAR(20) NOT NULL,
    estatus_nuevo VARCHAR(20) NOT NULL,
    fecha BIGINT NOT NULL,
    id_tecnico VARCHAR(40) NOT NULL,
    pago_recibido DECIMAL(12,2) NOT NULL,
    prueba_funcional_json JSON NULL,
    nota TEXT NOT NULL,
    origen VARCHAR(20) NOT NULL,
    CONSTRAINT fk_movimientos_orden
      FOREIGN KEY (folio_orden) REFERENCES ordenes(folio_orden)
      ON DELETE CASCADE,
    INDEX idx_movimientos_folio (folio_orden),
    INDEX idx_movimientos_numero_serie (numero_serie),
    INDEX idx_movimientos_fecha (fecha)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
];

function ejecutarSecuencia(elementos, accion) {
  return elementos.reduce(function (cadena, elemento) {
    return cadena.then(function () { return accion(elemento); });
  }, Promise.resolve());
}

function leerSemilla(nombre) {
  const ruta = path.resolve(__dirname, '../../data/seed', nombre + '.json');
  return fs.promises.readFile(ruta, 'utf8').then(JSON.parse);
}

function contar(conexion, tabla) {
  return conexion.execute('SELECT COUNT(*) AS total FROM ' + tabla).then(function (resultado) {
    return Number(resultado[0][0].total);
  });
}

function insertarCatalogo(conexion) {
  return contar(conexion, 'catalogo_servicios').then(function (total) {
    if (total > 0) return undefined;
    return leerSemilla('catalogo-servicios').then(function (servicios) {
      return ejecutarSecuencia(servicios, function (servicio) {
        return conexion.execute(
          `INSERT INTO catalogo_servicios
           (codigo_servicio, descripcion, costo_mano_obra, costo_refaccion_base, tiempo_estimado_horas, aplica_garantia)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [servicio.codigoServicio, servicio.descripcion, servicio.costoManoObra,
            servicio.costoRefaccionBase, servicio.tiempoEstimadoHoras, servicio.aplicaGarantia ? 1 : 0]
        );
      });
    });
  });
}

function insertarTecnicos(conexion) {
  return contar(conexion, 'tecnicos').then(function (total) {
    if (total > 0) return undefined;
    return leerSemilla('tecnicos').then(function (tecnicos) {
      return ejecutarSecuencia(tecnicos, function (tecnico) {
        return conexion.execute(
          `INSERT INTO tecnicos (id_tecnico, nombre, especialidad, activo)
           VALUES (?, ?, ?, ?)`,
          [tecnico.idTecnico, tecnico.nombre, tecnico.especialidad, tecnico.activo ? 1 : 0]
        );
      });
    });
  });
}

function insertarCliente(conexion, cliente) {
  return conexion.execute(
    `INSERT INTO clientes
     (id_cliente, nombre_completo, telefono, direccion, latitud_domicilio, longitud_domicilio, cliente_frecuente)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [cliente.idCliente, cliente.nombreCompleto, cliente.telefono, cliente.direccion,
      cliente.latitudDomicilio, cliente.longitudDomicilio, cliente.clienteFrecuente ? 1 : 0]
  );
}

function insertarClientes(conexion) {
  return contar(conexion, 'clientes').then(function (total) {
    if (total > 0) return undefined;
    return leerSemilla('clientes').then(function (clientes) {
      return ejecutarSecuencia(clientes, function (cliente) { return insertarCliente(conexion, cliente); });
    });
  });
}

function insertarOrden(conexion, orden) {
  return conexion.execute(
    `INSERT INTO ordenes
     (folio_orden, id_cliente, cliente_json, id_tecnico_asignado, tipo_recepcion, numero_serie,
      equipo_json, es_garantia, folio_garantia_origen, servicios_cotizados_json, costo_total,
      anticipo_pagado, saldo_pendiente, estatus_reparacion, geolocalizacion_json,
      prueba_funcional_json, fecha_recepcion, fecha_entrega, fecha_registro_servidor)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [orden.folioOrden, orden.idCliente, JSON.stringify(orden.cliente), orden.idTecnicoAsignado,
      orden.tipoRecepcion, orden.equipo.numeroSerie, JSON.stringify(orden.equipo), orden.esGarantia ? 1 : 0,
      orden.folioGarantiaOrigen, JSON.stringify(orden.serviciosCotizados), orden.costoTotal,
      orden.anticipoPagado, orden.saldoPendiente, orden.estatusReparacion,
      orden.geolocalizacionRecepcion ? JSON.stringify(orden.geolocalizacionRecepcion) : null,
      orden.pruebaFuncional ? JSON.stringify(orden.pruebaFuncional) : null, orden.fechaRecepcion,
      orden.fechaEntrega, orden.fechaRegistroServidor]
  );
}

function insertarMovimiento(conexion, movimiento) {
  return conexion.execute(
    `INSERT INTO movimientos
     (id_movimiento, folio_orden, numero_serie, estatus_anterior, estatus_nuevo, fecha,
      id_tecnico, pago_recibido, prueba_funcional_json, nota, origen)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [movimiento.idMovimiento, movimiento.folioOrden, movimiento.numeroSerie,
      movimiento.estatusAnterior, movimiento.estatusNuevo, movimiento.fecha, movimiento.idTecnico,
      movimiento.pagoRecibido, movimiento.pruebaFuncional ? JSON.stringify(movimiento.pruebaFuncional) : null,
      movimiento.nota || '', movimiento.origen || 'servidor']
  );
}

function insertarOrdenes(conexion) {
  return contar(conexion, 'ordenes').then(function (total) {
    if (total > 0) return undefined;
    return leerSemilla('ordenes').then(function (ordenes) {
      return ejecutarSecuencia(ordenes, function (orden) {
        return insertarOrden(conexion, orden).then(function () {
          return ejecutarSecuencia(orden.movimientos || [], function (movimiento) {
            return insertarMovimiento(conexion, movimiento);
          });
        });
      });
    });
  });
}

function sembrarDatos() {
  return database.conTransaccion(function (conexion) {
    return insertarCatalogo(conexion)
      .then(function () { return insertarTecnicos(conexion); })
      .then(function () { return insertarClientes(conexion); })
      .then(function () { return insertarOrdenes(conexion); });
  });
}

function inicializarBaseDatos() {
  const pool = database.obtenerPool();
  return pool.query('SELECT 1')
    .then(function () {
      return ejecutarSecuencia(SENTENCIAS_ESQUEMA, function (sql) { return pool.query(sql); });
    })
    .then(sembrarDatos);
}

module.exports = {
  inicializarBaseDatos: inicializarBaseDatos
};
