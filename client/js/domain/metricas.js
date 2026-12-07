const Metricas = (function () {
  'use strict';

  // Funciones puras del panel de taller: reciben un arreglo de OrdenServicio
  // (historial de la API unido con las órdenes locales) y no tocan DOM ni BD.
  // Las órdenes rechazadas por el servidor no son trabajo real del taller y
  // no cuentan en ninguna métrica.

  const MS_POR_HORA = 3600000;

  function vigentes(ordenes) {
    return (Array.isArray(ordenes) ? ordenes : []).filter(function (orden) {
      return orden && typeof orden === 'object' && orden.estatusSync !== 'rechazado';
    });
  }

  function servicios(orden) {
    return Array.isArray(orden.serviciosCotizados) ? orden.serviciosCotizados.filter(Boolean) : [];
  }

  function aCentavos(pesos) {
    const numero = Number(pesos);
    return Number.isFinite(numero) ? Math.round(numero * 100) : 0;
  }

  // Mayor cantidad primero; empate por texto para que el orden sea estable.
  function ordenarPorCantidad(lista, campoTexto) {
    return lista.sort(function (a, b) {
      return b.cantidad - a.cantidad || String(a[campoTexto]).localeCompare(String(b[campoTexto]), 'es');
    });
  }

  function redondearUnDecimal(numero) {
    return Math.round(numero * 10) / 10;
  }

  // Falla 4 del planteamiento: carga de trabajo entrante por estatus.
  // → { recibido, diagnostico, reparado, entregado, total }
  function cargaPorEstatus(ordenes) {
    const carga = { recibido: 0, diagnostico: 0, reparado: 0, entregado: 0, total: 0 };
    vigentes(ordenes).forEach(function (orden) {
      if (Estatus.LISTA.indexOf(orden.estatusReparacion) === -1) return;
      carga[orden.estatusReparacion]++;
      carga.total++;
    });
    return carga;
  }

  // Servicios con refacción en órdenes aún no entregadas: lo que el taller debe
  // tener a la mano. → [{ codigoServicio, descripcion, cantidad, costoRefaccionTotal }]
  function refaccionesRequeridas(ordenes) {
    const grupos = Object.create(null);
    vigentes(ordenes).forEach(function (orden) {
      if (orden.estatusReparacion === 'entregado') return;
      servicios(orden).forEach(function (servicio) {
        const centavos = aCentavos(servicio.costoRefaccion);
        if (centavos <= 0) return;
        const llave = servicio.codigoServicio || servicio.descripcion;
        if (!grupos[llave]) {
          grupos[llave] = {
            codigoServicio: servicio.codigoServicio || null,
            descripcion: servicio.descripcion || servicio.codigoServicio || 'Servicio sin descripción',
            cantidad: 0,
            centavos: 0
          };
        }
        grupos[llave].cantidad++;
        grupos[llave].centavos += centavos;
      });
    });
    return ordenarPorCantidad(Object.keys(grupos).map(function (llave) {
      const grupo = grupos[llave];
      return {
        codigoServicio: grupo.codigoServicio,
        descripcion: grupo.descripcion,
        cantidad: grupo.cantidad,
        costoRefaccionTotal: grupo.centavos / 100
      };
    }), 'descripcion');
  }

  // Promedio de fechaEntrega - fechaRecepcion de las órdenes entregadas, en horas
  // con un decimal. null cuando no hay entregas con fechas válidas.
  // → { global, porTipoEquipo: { computo: 12.5, ... }, entregadas }
  function tiempoPromedioAtencionHoras(ordenes) {
    const sumas = Object.create(null);
    let sumaGlobal = 0;
    let entregadas = 0;

    vigentes(ordenes).forEach(function (orden) {
      if (orden.estatusReparacion !== 'entregado') return;
      const recepcion = orden.fechaRecepcion;
      const entrega = orden.fechaEntrega;
      if (typeof recepcion !== 'number' || typeof entrega !== 'number' ||
          !Number.isFinite(recepcion) || !Number.isFinite(entrega) ||
          recepcion < 0 || entrega < recepcion) return;

      const duracion = entrega - recepcion;
      const tipo = (orden.equipo && orden.equipo.tipoEquipo) || 'sin_tipo';
      if (!sumas[tipo]) sumas[tipo] = { total: 0, cantidad: 0 };
      sumas[tipo].total += duracion;
      sumas[tipo].cantidad++;
      sumaGlobal += duracion;
      entregadas++;
    });

    const porTipoEquipo = Object.create(null);
    Object.keys(sumas).forEach(function (tipo) {
      porTipoEquipo[tipo] = redondearUnDecimal(sumas[tipo].total / sumas[tipo].cantidad / MS_POR_HORA);
    });

    return {
      global: entregadas === 0 ? null : redondearUnDecimal(sumaGlobal / entregadas / MS_POR_HORA),
      porTipoEquipo: porTipoEquipo,
      entregadas: entregadas
    };
  }

  // Servicios más cotizados y tipos de equipo más frecuentes (los primeros `top`, 5 por defecto).
  // → { servicios: [{ codigoServicio, descripcion, cantidad }], tiposEquipo: [{ tipoEquipo, cantidad }] }
  function fallasRecurrentes(ordenes, top) {
    const limite = Number.isInteger(top) && top > 0 ? top : 5;
    const porServicio = Object.create(null);
    const porTipo = Object.create(null);

    vigentes(ordenes).forEach(function (orden) {
      servicios(orden).forEach(function (servicio) {
        const llave = servicio.codigoServicio || servicio.descripcion;
        if (!llave) return;
        if (!porServicio[llave]) {
          porServicio[llave] = {
            codigoServicio: servicio.codigoServicio || null,
            descripcion: servicio.descripcion || servicio.codigoServicio,
            cantidad: 0
          };
        }
        porServicio[llave].cantidad++;
      });

      const tipo = orden.equipo && orden.equipo.tipoEquipo;
      if (tipo) porTipo[tipo] = (porTipo[tipo] || 0) + 1;
    });

    const listaServicios = Object.keys(porServicio).map(function (llave) { return porServicio[llave]; });
    const listaTipos = Object.keys(porTipo).map(function (tipo) {
      return { tipoEquipo: tipo, cantidad: porTipo[tipo] };
    });

    return {
      servicios: ordenarPorCantidad(listaServicios, 'descripcion').slice(0, limite),
      tiposEquipo: ordenarPorCantidad(listaTipos, 'tipoEquipo').slice(0, limite)
    };
  }

  return {
    cargaPorEstatus: cargaPorEstatus,
    refaccionesRequeridas: refaccionesRequeridas,
    tiempoPromedioAtencionHoras: tiempoPromedioAtencionHoras,
    fallasRecurrentes: fallasRecurrentes
  };
})();
