'use strict';

const ordenesRepository = require('./ordenes.repository');
const catalogoRepository = require('../catalogo/catalogo.repository');
const ErrorHttp = require('../../common/errors/http-error');
const validar = require('../../common/validation/validators');

const ESTATUS = ['recibido', 'diagnostico', 'reparado', 'entregado'];
const LIMITE_PREDETERMINADO = 50;
const LIMITE_MAXIMO = 100;
const ANTICIPO_UMBRAL_CENTAVOS = 150000;
const ANTICIPO_PORCENTAJE = 0.30;

function agregarError(errores, condicion, mensaje) {
  if (!condicion) errores.push(mensaje);
}

function validarCliente(cliente, errores) {
  agregarError(errores, cliente && typeof cliente === 'object', 'cliente debe ser un objeto.');
  if (!cliente || typeof cliente !== 'object') return;
  agregarError(errores, validar.esCadenaNoVacia(cliente.idCliente), 'cliente.idCliente es obligatorio.');
  agregarError(errores, validar.esCadenaNoVacia(cliente.nombreCompleto), 'cliente.nombreCompleto es obligatorio.');
  agregarError(errores, validar.esCadenaNoVacia(cliente.telefono), 'cliente.telefono es obligatorio.');
  agregarError(errores, validar.esCadenaNoVacia(cliente.direccion), 'cliente.direccion es obligatoria.');
  agregarError(errores, typeof cliente.clienteFrecuente === 'boolean', 'cliente.clienteFrecuente debe ser booleano.');
}

function validarEquipo(equipo, errores) {
  agregarError(errores, equipo && typeof equipo === 'object', 'equipo debe ser un objeto.');
  if (!equipo || typeof equipo !== 'object') return;
  agregarError(errores, validar.esCadenaNoVacia(equipo.numeroSerie), 'equipo.numeroSerie es obligatorio.');
  agregarError(errores, ['computo', 'telefonia', 'linea_blanca'].indexOf(equipo.tipoEquipo) !== -1, 'equipo.tipoEquipo no es válido.');
  agregarError(errores, validar.esCadenaNoVacia(equipo.marca), 'equipo.marca es obligatoria.');
  agregarError(errores, validar.esCadenaNoVacia(equipo.modelo), 'equipo.modelo es obligatorio.');
  agregarError(errores, validar.esCadenaNoVacia(equipo.fallaReportada), 'equipo.fallaReportada es obligatoria.');
  agregarError(errores, Array.isArray(equipo.accesoriosRecibidos), 'equipo.accesoriosRecibidos debe ser un arreglo.');
  agregarError(errores, validar.esCadenaNoVacia(equipo.condicionEstetica), 'equipo.condicionEstetica es obligatoria.');
  agregarError(errores, Array.isArray(equipo.fotosEvidenciaBase64), 'equipo.fotosEvidenciaBase64 debe ser un arreglo.');
}

function validarServicios(servicios, errores) {
  agregarError(errores, Array.isArray(servicios) && servicios.length > 0, 'serviciosCotizados debe contener al menos un servicio.');
  if (!Array.isArray(servicios)) return;

  servicios.forEach(function (servicio, indice) {
    const prefijo = 'serviciosCotizados[' + indice + ']';
    agregarError(errores, servicio && typeof servicio === 'object', prefijo + ' debe ser un objeto.');
    if (!servicio || typeof servicio !== 'object') return;
    agregarError(errores, validar.esCadenaNoVacia(servicio.codigoServicio), prefijo + '.codigoServicio es obligatorio.');
    agregarError(errores, validar.esCadenaNoVacia(servicio.descripcion), prefijo + '.descripcion es obligatoria.');
    agregarError(errores, validar.esNumeroFinito(servicio.costoManoObra) && servicio.costoManoObra >= 0, prefijo + '.costoManoObra debe ser un número no negativo.');
    agregarError(errores, validar.esNumeroFinito(servicio.costoRefaccion) && servicio.costoRefaccion >= 0, prefijo + '.costoRefaccion debe ser un número no negativo.');
    agregarError(errores, validar.esNumeroFinito(servicio.tiempoEstimadoHoras) && servicio.tiempoEstimadoHoras >= 0, prefijo + '.tiempoEstimadoHoras debe ser un número no negativo.');
    agregarError(errores, typeof servicio.aplicaGarantia === 'boolean', prefijo + '.aplicaGarantia debe ser booleano.');
  });
}

function validarEstructura(orden) {
  const errores = [];
  agregarError(errores, orden && typeof orden === 'object' && !Array.isArray(orden), 'El cuerpo debe ser un objeto de orden.');
  if (!orden || typeof orden !== 'object' || Array.isArray(orden)) {
    throw new ErrorHttp(400, 'VALIDACION', 'La orden no tiene una estructura válida.', errores);
  }

  agregarError(errores, validar.esCadenaNoVacia(orden.folioOrden), 'folioOrden es obligatorio.');
  agregarError(errores, validar.esCadenaNoVacia(orden.idCliente), 'idCliente es obligatorio.');
  validarCliente(orden.cliente, errores);
  agregarError(errores, !orden.cliente || orden.idCliente === orden.cliente.idCliente, 'idCliente debe coincidir con cliente.idCliente.');
  agregarError(errores, validar.esCadenaNoVacia(orden.idTecnicoAsignado), 'idTecnicoAsignado es obligatorio.');
  agregarError(errores, ['taller', 'domicilio'].indexOf(orden.tipoRecepcion) !== -1, 'tipoRecepcion debe ser taller o domicilio.');
  validarEquipo(orden.equipo, errores);
  agregarError(errores, typeof orden.esGarantia === 'boolean', 'esGarantia debe ser booleano.');
  validarServicios(orden.serviciosCotizados, errores);
  agregarError(errores, validar.esNumeroFinito(orden.costoTotal) && orden.costoTotal >= 0, 'costoTotal debe ser un número no negativo.');
  agregarError(errores, validar.esNumeroFinito(orden.anticipoPagado) && orden.anticipoPagado >= 0, 'anticipoPagado debe ser un número no negativo.');
  agregarError(errores, validar.esNumeroFinito(orden.saldoPendiente) && orden.saldoPendiente >= 0, 'saldoPendiente debe ser un número no negativo.');
  agregarError(errores, ESTATUS.indexOf(orden.estatusReparacion) !== -1, 'estatusReparacion no es válido.');
  agregarError(errores, validar.esNumeroFinito(orden.fechaRecepcion), 'fechaRecepcion debe ser epoch en milisegundos.');

  if (errores.length > 0) {
    throw new ErrorHttp(400, 'VALIDACION', 'La orden contiene campos faltantes o inválidos.', errores);
  }
}

function validarEvidencia(orden) {
  const fotos = orden.equipo.fotosEvidenciaBase64;
  const cantidadValida = fotos.length >= 1 && fotos.length <= 3;
  const formatoValido = fotos.every(function (foto) {
    return typeof foto === 'string' && foto.indexOf('data:image/jpeg;base64,') === 0;
  });

  if (!cantidadValida || !formatoValido) {
    throw new ErrorHttp(422, 'RN-01', 'La orden requiere de una a tres fotografías JPEG capturadas como evidencia.');
  }
}

function validarUbicacion(orden) {
  if (orden.tipoRecepcion !== 'domicilio') return;
  const geo = orden.geolocalizacionRecepcion;

  if (!geo || typeof geo !== 'object') {
    throw new ErrorHttp(422, 'RN-03', 'Una recepción a domicilio requiere geolocalización o referencia manual.');
  }

  if (geo.alerta === 'ubicacion_discrepante' && !validar.esCadenaNoVacia(geo.notaAclaratoria)) {
    throw new ErrorHttp(422, 'RN-03', 'La ubicación discrepante requiere una nota aclaratoria.');
  }

  if (geo.metodo === 'manual') {
    const referencia = geo.referenciaManual;
    if (!referencia || !validar.esCadenaNoVacia(referencia.calle) || !validar.esCadenaNoVacia(referencia.colonia)) {
      throw new ErrorHttp(422, 'RN-03', 'El Plan B manual requiere calle y colonia.');
    }
    return;
  }

  if (geo.metodo !== 'gps' || !validar.esNumeroFinito(geo.latitud) || !validar.esNumeroFinito(geo.longitud) || !validar.esNumeroFinito(geo.precisionMetros)) {
    throw new ErrorHttp(422, 'RN-03', 'La geolocalización GPS no tiene datos válidos.');
  }
}

function validarCotizacion(orden, catalogo) {
  const codigos = new Set(catalogo.map(function (servicio) { return servicio.codigoServicio; }));
  const codigoInexistente = orden.serviciosCotizados.find(function (servicio) {
    return !codigos.has(servicio.codigoServicio);
  });

  if (codigoInexistente) {
    throw new ErrorHttp(422, 'RN-05', 'El servicio ' + codigoInexistente.codigoServicio + ' no existe en el catálogo.');
  }

  if (orden.esGarantia && orden.serviciosCotizados.some(function (servicio) { return validar.aCentavos(servicio.costoManoObra) !== 0; })) {
    throw new ErrorHttp(422, 'RN-05', 'La mano de obra debe ser $0.00 cuando la orden es garantía.');
  }

  const totalCalculado = orden.serviciosCotizados.reduce(function (total, servicio) {
    return total + validar.aCentavos(servicio.costoManoObra) + validar.aCentavos(servicio.costoRefaccion);
  }, 0);
  const totalEnviado = validar.aCentavos(orden.costoTotal);
  const anticipo = validar.aCentavos(orden.anticipoPagado);
  const saldo = validar.aCentavos(orden.saldoPendiente);

  if (totalCalculado !== totalEnviado) {
    throw new ErrorHttp(422, 'RN-05', 'El costo total no coincide con la suma de mano de obra y refacciones.');
  }
  if (anticipo > totalEnviado || saldo !== totalEnviado - anticipo) {
    throw new ErrorHttp(422, 'RN-05', 'El saldo pendiente no coincide con el total menos el anticipo.');
  }
  if (!orden.esGarantia && totalEnviado > ANTICIPO_UMBRAL_CENTAVOS && anticipo < Math.ceil(totalEnviado * ANTICIPO_PORCENTAJE)) {
    throw new ErrorHttp(422, 'RN-05', 'La orden requiere un anticipo mínimo del 30 %.');
  }
}

function prepararOrden(entrada) {
  const orden = JSON.parse(JSON.stringify(entrada));
  delete orden.estatusSync;
  delete orden.motivoRechazo;
  delete orden.fechaSincronizacion;
  orden.fechaRegistroServidor = Date.now();
  orden.movimientos = [];
  return orden;
}

function esMismaRecepcion(existente, recibida) {
  return existente.equipo.numeroSerie === recibida.equipo.numeroSerie &&
    existente.fechaRecepcion === recibida.fechaRecepcion;
}

function crear(entrada) {
  validarEstructura(entrada);
  const orden = prepararOrden(entrada);
  let catalogo;

  return catalogoRepository.obtenerTodos()
    .then(function (items) {
      catalogo = items;
      return ordenesRepository.registrar(orden, function () {
        validarEvidencia(orden);
        validarUbicacion(orden);
        validarCotizacion(orden, catalogo);
        if (orden.estatusReparacion !== 'recibido') {
          throw new ErrorHttp(422, 'VALIDACION', 'Una orden nueva debe iniciar con estatus recibido.');
        }
      });
    })
    .then(function (resultado) {
      if (!resultado.creada && !esMismaRecepcion(resultado.orden, orden)) {
        throw new ErrorHttp(409, 'FOLIO_CONFLICTO', 'El folio ya está asociado a otra recepción.');
      }
      return resultado;
    });
}

function validarFiltros(filtros) {
  if (filtros.estatus !== undefined && ESTATUS.indexOf(filtros.estatus) === -1) {
    throw new ErrorHttp(400, 'VALIDACION', 'El filtro estatus no es válido.');
  }
  if (filtros.desde !== undefined && (!/^\d+$/.test(filtros.desde) || Number(filtros.desde) < 0)) {
    throw new ErrorHttp(400, 'VALIDACION', 'El filtro desde debe ser epoch en milisegundos.');
  }
  if (filtros.limite !== undefined && (!/^\d+$/.test(filtros.limite) || Number(filtros.limite) < 1 || Number(filtros.limite) > LIMITE_MAXIMO)) {
    throw new ErrorHttp(400, 'VALIDACION', 'El límite debe ser un entero entre 1 y 100.');
  }
}

function resumirOrden(orden) {
  const resumen = JSON.parse(JSON.stringify(orden));
  const fotos = resumen.equipo && Array.isArray(resumen.equipo.fotosEvidenciaBase64)
    ? resumen.equipo.fotosEvidenciaBase64
    : [];
  resumen.equipo.totalFotos = fotos.length;
  delete resumen.equipo.fotosEvidenciaBase64;
  delete resumen.movimientos;
  return resumen;
}

function listar(filtros) {
  validarFiltros(filtros);
  const desde = filtros.desde === undefined ? undefined : Number(filtros.desde);
  const limite = filtros.limite === undefined ? LIMITE_PREDETERMINADO : Number(filtros.limite);

  return ordenesRepository.obtenerTodos().then(function (ordenes) {
    return ordenes
      .filter(function (orden) { return !filtros.estatus || orden.estatusReparacion === filtros.estatus; })
      .filter(function (orden) { return !filtros.numeroSerie || orden.equipo.numeroSerie === filtros.numeroSerie; })
      .filter(function (orden) { return !filtros.idTecnico || orden.idTecnicoAsignado === filtros.idTecnico; })
      .filter(function (orden) {
        if (desde === undefined) return true;
        const fecha = orden.estatusReparacion === 'entregado' ? orden.fechaEntrega : orden.fechaRecepcion;
        return validar.esNumeroFinito(fecha) && fecha >= desde;
      })
      .sort(function (a, b) {
        const fechaA = a.fechaEntrega || a.fechaRecepcion;
        const fechaB = b.fechaEntrega || b.fechaRecepcion;
        return fechaB - fechaA;
      })
      .slice(0, limite)
      .map(resumirOrden);
  });
}

function obtener(folio) {
  return ordenesRepository.buscarPorFolio(folio).then(function (orden) {
    if (!orden) throw new ErrorHttp(404, 'NO_ENCONTRADO', 'La orden solicitada no existe.');
    return orden;
  });
}

function validarEstructuraMovimiento(movimiento, folio) {
  const errores = [];
  agregarError(errores, movimiento && typeof movimiento === 'object' && !Array.isArray(movimiento), 'El cuerpo debe ser un movimiento.');
  if (!movimiento || typeof movimiento !== 'object' || Array.isArray(movimiento)) {
    throw new ErrorHttp(400, 'VALIDACION', 'El movimiento no tiene una estructura válida.', errores);
  }

  agregarError(errores, validar.esCadenaNoVacia(movimiento.idMovimiento), 'idMovimiento es obligatorio.');
  agregarError(errores, movimiento.folioOrden === folio, 'folioOrden debe coincidir con el folio de la ruta.');
  agregarError(errores, validar.esCadenaNoVacia(movimiento.numeroSerie), 'numeroSerie es obligatorio.');
  agregarError(errores, ESTATUS.indexOf(movimiento.estatusAnterior) !== -1, 'estatusAnterior no es válido.');
  agregarError(errores, ESTATUS.indexOf(movimiento.estatusNuevo) !== -1, 'estatusNuevo no es válido.');
  agregarError(errores, validar.esNumeroFinito(movimiento.fecha), 'fecha debe ser epoch en milisegundos.');
  agregarError(errores, validar.esCadenaNoVacia(movimiento.idTecnico), 'idTecnico es obligatorio.');
  agregarError(errores, validar.esNumeroFinito(movimiento.pagoRecibido) && movimiento.pagoRecibido >= 0, 'pagoRecibido debe ser un número no negativo.');

  if (errores.length > 0) {
    throw new ErrorHttp(400, 'VALIDACION', 'El movimiento contiene campos faltantes o inválidos.', errores);
  }
}

function prepararMovimiento(entrada) {
  const movimiento = JSON.parse(JSON.stringify(entrada));
  delete movimiento.estatusSync;
  delete movimiento.motivoRechazo;
  delete movimiento.fechaSincronizacion;
  movimiento.origen = 'local';
  return movimiento;
}

function validarYAplicarMovimiento(orden, movimiento) {
  const indiceActual = ESTATUS.indexOf(orden.estatusReparacion);
  const siguiente = ESTATUS[indiceActual + 1];

  if (movimiento.numeroSerie !== orden.equipo.numeroSerie) {
    throw new ErrorHttp(409, 'TRANSICION_INVALIDA', 'El número de serie no corresponde a la orden.');
  }
  if (movimiento.estatusAnterior !== orden.estatusReparacion || movimiento.estatusNuevo !== siguiente) {
    throw new ErrorHttp(409, 'TRANSICION_INVALIDA', 'El movimiento no corresponde a la siguiente transición de la orden.');
  }

  const saldo = validar.aCentavos(orden.saldoPendiente);
  const pago = validar.aCentavos(movimiento.pagoRecibido);
  if (pago > saldo) {
    throw new ErrorHttp(422, 'RN-06', 'El pago recibido no puede superar el saldo pendiente.');
  }
  if (movimiento.estatusNuevo === 'entregado') {
    if (saldo - pago !== 0) {
      throw new ErrorHttp(422, 'RN-06', 'No se puede entregar un equipo con saldo pendiente.');
    }
    if (!movimiento.pruebaFuncional || movimiento.pruebaFuncional.confirmada !== true) {
      throw new ErrorHttp(422, 'RN-06', 'La entrega requiere confirmar la prueba funcional del equipo.');
    }
  }

  orden.estatusReparacion = movimiento.estatusNuevo;
  orden.saldoPendiente = (saldo - pago) / 100;
  if (movimiento.pruebaFuncional) orden.pruebaFuncional = movimiento.pruebaFuncional;
  if (movimiento.estatusNuevo === 'entregado') orden.fechaEntrega = movimiento.fecha;
}

function crearMovimiento(folio, entrada) {
  validarEstructuraMovimiento(entrada, folio);
  const movimiento = prepararMovimiento(entrada);

  return ordenesRepository.registrarMovimiento(folio, movimiento, function (orden) {
    validarYAplicarMovimiento(orden, movimiento);
  }).then(function (resultado) {
    if (resultado.tipo === 'no_encontrada') {
      throw new ErrorHttp(404, 'NO_ENCONTRADO', 'La orden solicitada no existe.');
    }
    if (resultado.tipo === 'conflicto_movimiento') {
      throw new ErrorHttp(409, 'MOVIMIENTO_CONFLICTO', 'El identificador del movimiento pertenece a otra orden.');
    }
    return resultado;
  });
}

module.exports = {
  crear: crear,
  listar: listar,
  obtener: obtener,
  crearMovimiento: crearMovimiento
};
