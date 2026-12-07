const VistaRecepcion = (function () {
  'use strict';

  // Asistente de recepción (#/recepcion). Pasos 1, 2, 5 y 6 son de esta vista;
  // 3 y 4 montan PasoEvidencia y PasoUbicacion (I3).
  //
  // - El estado vive en memoria (nunca localStorage) y sobrevive a cambiar de
  //   pestaña; solo se descarta con "Descartar recepción".
  // - Los pasos se construyen una vez y se ocultan: "Atrás" no pierde datos.
  // - La cámara se apaga al salir del paso 3 y en desmontar().
  // - Las reglas viven en domain/: aquí solo se capturan datos y se muestran resultados.
  // - Texto del usuario siempre con textContent / value (nunca innerHTML).

  const TITULOS = {
    1: 'Cliente y técnico',
    2: 'Equipo',
    3: 'Evidencia',
    4: 'Ubicación',
    5: 'Cotización',
    6: 'Confirmación'
  };
  const TIPOS_EQUIPO = [
    { valor: 'computo', texto: 'Cómputo' },
    { valor: 'telefonia', texto: 'Telefonía' },
    { valor: 'linea_blanca', texto: 'Línea blanca' }
  ];
  const TIPOS_RECEPCION = [
    { valor: 'taller', texto: 'En taller' },
    { valor: 'domicilio', texto: 'A domicilio' }
  ];
  const ACCESORIOS = ['cargador', 'cable', 'funda', 'batería', 'chip SIM', 'tarjeta de memoria'];
  const MAX_RESULTADOS_CLIENTE = 8;

  let estado = estadoInicial();
  let vista = null;
  let generacion = 0;          // invalida promesas que terminan después de desmontar
  let clientes = [];
  let clientesCargados = false;
  let tecnicos = [];
  let errorTecnicos = '';
  let ubicacionMontadaPara = null;   // idCliente con el que está montado PasoUbicacion
  let procesando = false;
  let consultaGarantia = null;
  let catalogo = [];
  let catalogoCargado = false;
  let errorCatalogo = '';
  // Candado de "Confirmar": no se reinicia al desmontar, para que volver a la
  // pestaña mientras se guarda no permita enviar la misma recepción dos veces.
  let guardando = false;
  // Un reintento conserva la misma orden: la API pudo aceptarla antes de que
  // fallara IndexedDB. Cambiar el folio en ese caso duplicaría la recepción.
  let ordenEnCurso = null;

  function estadoInicial() {
    return {
      paso: 1,
      modoCliente: 'frecuente',      // 'frecuente' | 'nuevo'
      busquedaCliente: '',
      clienteFrecuente: null,
      clienteNuevo: { idCliente: null, nombreCompleto: '', telefono: '', direccion: '' },
      idTecnicoAsignado: '',
      tipoRecepcion: '',
      equipo: {
        numeroSerie: '',
        tipoEquipo: '',
        marca: '',
        modelo: '',
        fallaReportada: '',
        accesoriosRecibidos: [],
        condicionEstetica: '',
        fotosEvidenciaBase64: []
      },
      accesorioOtro: '',
      garantia: { esGarantia: false, folioOrigen: null },
      serieVerificada: null,         // serie con la que se calculó `garantia`
      errorGarantia: '',
      geolocalizacionRecepcion: null,
      ubicacionDeCliente: null,      // idCliente con el que se registró la ubicación
      busquedaServicio: '',
      servicios: [],                 // objetos completos de catalogo_servicios
      anticipoPagado: ''
    };
  }

  // ---------- Utilidades de DOM ----------

  function elemento(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function boton(texto, alClic, secundario) {
    const nodo = elemento('button', secundario ? 'boton boton--secundario' : 'boton', texto);
    nodo.type = 'button';
    nodo.addEventListener('click', alClic);
    return nodo;
  }

  function campo(etiqueta, id, control) {
    const contenedor = elemento('div', 'campo');
    const label = elemento('label', '', etiqueta);
    label.htmlFor = id;
    control.id = id;
    contenedor.append(label, control);
    return contenedor;
  }

  // Campo de texto ligado al estado: cada tecla actualiza el valor en memoria.
  function campoTexto(etiqueta, id, valor, alEscribir, opciones) {
    const config = opciones || {};
    const control = elemento(config.multilinea ? 'textarea' : 'input');
    if (config.multilinea) control.rows = 3;
    else control.type = config.tipo || 'text';
    if (config.autocomplete) control.autocomplete = config.autocomplete;
    if (config.inputmode) control.inputMode = config.inputmode;
    control.value = valor || '';
    control.addEventListener('input', function () { alEscribir(control.value); });
    return campo(etiqueta, id, control);
  }

  function grupoOpciones(leyenda, nombre, opciones, seleccionado, alElegir) {
    const fieldset = elemento('fieldset', 'recepcion__opciones');
    fieldset.append(elemento('legend', '', leyenda));
    opciones.forEach(function (opcion) {
      const label = elemento('label', 'recepcion__opcion');
      const radio = elemento('input');
      radio.type = 'radio';
      radio.name = nombre;
      radio.value = opcion.valor;
      radio.checked = opcion.valor === seleccionado;
      radio.addEventListener('change', function () { if (radio.checked) alElegir(opcion.valor); });
      label.append(radio, document.createTextNode(' ' + opcion.texto));
      fieldset.append(label);
    });
    return fieldset;
  }

  function normalizar(texto) {
    return String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  // 'CLI-' + 8 caracteres (modelo-de-datos › Cliente). randomUUID solo existe en
  // contexto seguro; por http://<ip-de-la-red> se usa getRandomValues.
  function generarIdCliente() {
    if (crypto.randomUUID) return 'CLI-' + crypto.randomUUID().slice(0, 8).toUpperCase();
    return 'CLI-' + Array.from(crypto.getRandomValues(new Uint8Array(4)), function (byte) {
      return byte.toString(16).padStart(2, '0');
    }).join('').toUpperCase();
  }

  // ---------- Datos derivados del estado ----------

  function pasosActivos() {
    return estado.tipoRecepcion === 'domicilio' ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 5, 6];
  }

  function clienteActual() {
    if (estado.modoCliente === 'frecuente') return estado.clienteFrecuente;
    const nuevo = estado.clienteNuevo;
    return {
      idCliente: nuevo.idCliente,
      nombreCompleto: nuevo.nombreCompleto.trim(),
      telefono: nuevo.telefono.trim(),
      direccion: nuevo.direccion.trim(),
      latitudDomicilio: null,
      longitudDomicilio: null,
      clienteFrecuente: false
    };
  }

  function idClienteActual() {
    const cliente = clienteActual();
    return cliente ? cliente.idCliente : null;
  }

  function equipoCapturado() {
    const equipo = estado.equipo;
    const accesorios = equipo.accesoriosRecibidos.slice();
    const otro = estado.accesorioOtro.trim();
    if (otro) accesorios.push(otro);
    return {
      numeroSerie: equipo.numeroSerie.trim(),
      tipoEquipo: equipo.tipoEquipo,
      marca: equipo.marca.trim(),
      modelo: equipo.modelo.trim(),
      fallaReportada: equipo.fallaReportada.trim(),
      accesoriosRecibidos: accesorios,
      condicionEstetica: equipo.condicionEstetica.trim(),
      fotosEvidenciaBase64: equipo.fotosEvidenciaBase64.slice()
    };
  }

  // Lo que recibe Orden.crear() (ver el comentario en domain/orden.js).
  function datosAsistente() {
    return {
      cliente: clienteActual(),
      idTecnicoAsignado: estado.idTecnicoAsignado,
      tipoRecepcion: estado.tipoRecepcion,
      equipo: equipoCapturado(),
      garantia: estado.garantia,
      servicios: estado.servicios,
      anticipoPagado: estado.anticipoPagado,
      geolocalizacionRecepcion: estado.tipoRecepcion === 'domicilio' ? estado.geolocalizacionRecepcion : null
    };
  }

  function nombreTecnico(id) {
    const tecnico = tecnicos.find(function (item) { return item.idTecnico === id; });
    return tecnico ? tecnico.nombre : id;
  }

  // ---------- Paso 1: cliente y técnico ----------

  function construirPaso1(contenedor) {
    const zonaCliente = elemento('div', 'recepcion__cliente');
    const zonaTecnico = elemento('div');
    vista.paso1 = { zonaCliente: zonaCliente, zonaTecnico: zonaTecnico };

    const modo = grupoOpciones('Cliente', 'recepcion-modo-cliente', [
      { valor: 'frecuente', texto: 'Cliente frecuente' },
      { valor: 'nuevo', texto: 'Cliente nuevo' }
    ], estado.modoCliente, function (valor) {
      estado.modoCliente = valor;
      if (valor === 'nuevo' && !estado.clienteNuevo.idCliente) {
        estado.clienteNuevo.idCliente = generarIdCliente();
      }
      renderizarCliente();
    });

    const tipo = grupoOpciones('Tipo de recepción', 'recepcion-tipo', TIPOS_RECEPCION, estado.tipoRecepcion,
      function (valor) {
        estado.tipoRecepcion = valor;
        if (valor !== 'domicilio') descartarUbicacion();
        actualizarProgreso();
      });

    contenedor.append(modo, zonaCliente, zonaTecnico, tipo);
    renderizarCliente();
    renderizarTecnicos();
  }

  function renderizarCliente() {
    if (!vista) return;
    const zona = vista.paso1.zonaCliente;
    vista.paso1.resultados = null;

    if (estado.modoCliente === 'nuevo') {
      const nuevo = estado.clienteNuevo;
      zona.replaceChildren(
        campoTexto('Nombre completo', 'recepcion-cliente-nombre', nuevo.nombreCompleto,
          function (valor) { nuevo.nombreCompleto = valor; }, { autocomplete: 'name' }),
        campoTexto('Teléfono', 'recepcion-cliente-telefono', nuevo.telefono,
          function (valor) { nuevo.telefono = valor; }, { tipo: 'tel', autocomplete: 'tel', inputmode: 'tel' }),
        campoTexto('Dirección', 'recepcion-cliente-direccion', nuevo.direccion,
          function (valor) { nuevo.direccion = valor; }, { autocomplete: 'street-address' })
      );
      return;
    }

    if (estado.clienteFrecuente) {
      const cliente = estado.clienteFrecuente;
      const tarjeta = elemento('div', 'recepcion__seleccion');
      tarjeta.append(
        elemento('strong', '', cliente.nombreCompleto),
        elemento('span', '', cliente.telefono),
        elemento('span', '', cliente.direccion),
        boton('Cambiar cliente', function () {
          estado.clienteFrecuente = null;
          renderizarCliente();
        }, true)
      );
      zona.replaceChildren(tarjeta);
      return;
    }

    const buscador = elemento('input');
    buscador.type = 'search';
    buscador.autocomplete = 'off';
    buscador.placeholder = 'Nombre o teléfono';
    buscador.value = estado.busquedaCliente;
    const resultados = elemento('ul', 'recepcion__resultados');
    vista.paso1.resultados = resultados;
    resultados.setAttribute('aria-live', 'polite');
    buscador.addEventListener('input', function () {
      estado.busquedaCliente = buscador.value;
      renderizarResultados(resultados);
    });
    zona.replaceChildren(campo('Buscar cliente frecuente', 'recepcion-buscar-cliente', buscador), resultados);
    renderizarResultados(resultados);
  }

  function renderizarResultados(lista) {
    const consulta = normalizar(estado.busquedaCliente.trim());
    const digitos = consulta.replace(/\D/g, '');

    if (!clientesCargados) {
      lista.replaceChildren(elemento('li', 'recepcion__nota', 'Cargando clientes…'));
      return;
    }
    if (clientes.length === 0) {
      lista.replaceChildren(elemento('li', 'recepcion__nota',
        'No hay clientes frecuentes guardados en este teléfono. Captura un cliente nuevo.'));
      return;
    }
    if (!consulta) {
      lista.replaceChildren();
      return;
    }

    const coincidencias = clientes.filter(function (cliente) {
      return normalizar(cliente.nombreCompleto).indexOf(consulta) !== -1 ||
        (digitos !== '' && String(cliente.telefono || '').replace(/\D/g, '').indexOf(digitos) !== -1);
    }).slice(0, MAX_RESULTADOS_CLIENTE);

    if (coincidencias.length === 0) {
      lista.replaceChildren(elemento('li', 'recepcion__nota', 'Sin coincidencias. Revisa el dato o captura un cliente nuevo.'));
      return;
    }

    lista.replaceChildren.apply(lista, coincidencias.map(function (cliente) {
      const fila = elemento('li');
      const opcion = boton(cliente.nombreCompleto + ' · ' + cliente.telefono, function () {
        estado.clienteFrecuente = JSON.parse(JSON.stringify(cliente));
        estado.busquedaCliente = '';
        renderizarCliente();
      }, true);
      opcion.classList.add('recepcion__resultado');
      fila.append(opcion);
      return fila;
    }));
  }

  function renderizarTecnicos() {
    if (!vista) return;
    const zona = vista.paso1.zonaTecnico;

    if (errorTecnicos) {
      zona.replaceChildren(
        elemento('p', 'recepcion__aviso', errorTecnicos),
        boton('Reintentar cargar técnicos', cargarTecnicos, true)
      );
      return;
    }

    const select = elemento('select');
    const inicial = elemento('option', '', tecnicos.length ? 'Selecciona un técnico' : 'Cargando técnicos…');
    inicial.value = '';
    select.append(inicial);
    tecnicos.forEach(function (tecnico) {
      const opcion = elemento('option', '', tecnico.nombre);
      opcion.value = tecnico.idTecnico;
      select.append(opcion);
    });
    select.value = estado.idTecnicoAsignado;
    select.addEventListener('change', function () { estado.idTecnicoAsignado = select.value; });
    zona.replaceChildren(campo('Técnico asignado', 'recepcion-tecnico', select));
  }

  function cargarTecnicos() {
    const actual = generacion;
    errorTecnicos = '';
    renderizarTecnicos();
    // Sin red, el Service Worker responde desde la Cache API (Cache First + TTL).
    return ApiClient.obtenerTecnicos()
      .then(function (lista) {
        if (actual !== generacion) return;
        tecnicos = (Array.isArray(lista) ? lista : []).filter(function (tecnico) { return tecnico.activo === true; });
        if (tecnicos.length === 0) errorTecnicos = 'No hay técnicos activos disponibles.';
        renderizarTecnicos();
      })
      .catch(function () {
        if (actual !== generacion) return;
        errorTecnicos = 'No se pudo cargar la lista de técnicos. Conéctate a internet una vez para guardarla en este teléfono.';
        renderizarTecnicos();
      });
  }

  function cargarClientes() {
    const actual = generacion;
    return DBHelper.obtenerTodos(CONFIG.STORES.CLIENTES)
      .then(function (lista) {
        if (actual !== generacion) return;
        clientesCargados = true;
        clientes = lista.slice().sort(function (a, b) {
          return String(a.nombreCompleto).localeCompare(String(b.nombreCompleto), 'es');
        });
        if (vista.paso1.resultados) renderizarResultados(vista.paso1.resultados);
      })
      .catch(function () {
        if (actual !== generacion) return;
        clientesCargados = true;
        if (vista.paso1.resultados) renderizarResultados(vista.paso1.resultados);
        UI.toast('No se pudieron leer los clientes guardados. Captura un cliente nuevo.', 'aviso');
      });
  }

  // La lectura inicial puede preceder a la hidratación de IndexedDB del arranque.
  // app.js avisa al terminarla sin desmontar la vista ni borrar la búsqueda.
  function refrescarClientes() {
    if (!vista || guardando || ordenEnCurso) return Promise.resolve();
    const actual = generacion;
    estado.serieVerificada = null;
    return Promise.all([cargarClientes(), cargarCatalogo()]).then(function () {
      if (actual !== generacion || !vista || !estado.equipo.numeroSerie.trim()) return;
      return verificarGarantia().then(function () {
        if (actual !== generacion || !vista) return;
        if (estado.paso === 5) renderizarCotizacion();
        if (estado.paso === 6) renderizarConfirmacion();
      });
    });
  }

  function validarPaso1() {
    const errores = [];
    if (estado.modoCliente === 'frecuente') {
      if (!estado.clienteFrecuente) errores.push('Selecciona un cliente frecuente o elige "Cliente nuevo".');
    } else {
      const nuevo = estado.clienteNuevo;
      if (!nuevo.nombreCompleto.trim()) errores.push('Escribe el nombre del cliente.');
      if (!nuevo.telefono.trim()) errores.push('Escribe el teléfono del cliente.');
      if (!nuevo.direccion.trim()) errores.push('Escribe la dirección del cliente.');
    }
    if (!estado.idTecnicoAsignado) errores.push('Selecciona el técnico asignado.');
    if (!estado.tipoRecepcion) errores.push('Indica si la recepción es en taller o a domicilio.');
    return errores;
  }

  // ---------- Paso 2: equipo y RN-04 ----------

  function construirPaso2(contenedor) {
    const equipo = estado.equipo;
    const aviso = elemento('p', 'recepcion__garantia');
    aviso.setAttribute('role', 'status');
    vista.paso2 = { aviso: aviso };

    const serie = elemento('input');
    serie.autocomplete = 'off';
    serie.autocapitalize = 'characters';
    serie.value = equipo.numeroSerie;
    serie.addEventListener('input', function () {
      equipo.numeroSerie = serie.value;
      // La garantía calculada ya no corresponde a lo escrito: se vuelve a revisar al salir.
      if (serie.value.trim() !== estado.serieVerificada) {
        estado.garantia = { esGarantia: false, folioOrigen: null };
        estado.serieVerificada = null;
        estado.errorGarantia = '';
        renderizarGarantia();
      }
    });
    // RN-04: al salir del campo (change) se busca la última entrega de esa serie.
    serie.addEventListener('change', verificarGarantia);

    const tipo = elemento('select');
    const tipoInicial = elemento('option', '', 'Selecciona el tipo');
    tipoInicial.value = '';
    tipo.append(tipoInicial);
    TIPOS_EQUIPO.forEach(function (opcion) {
      const nodo = elemento('option', '', opcion.texto);
      nodo.value = opcion.valor;
      tipo.append(nodo);
    });
    tipo.value = equipo.tipoEquipo;
    tipo.addEventListener('change', function () { equipo.tipoEquipo = tipo.value; });

    const accesorios = elemento('fieldset', 'recepcion__opciones');
    accesorios.append(elemento('legend', '', 'Accesorios recibidos'));
    ACCESORIOS.forEach(function (nombre) {
      const label = elemento('label', 'recepcion__opcion');
      const casilla = elemento('input');
      casilla.type = 'checkbox';
      casilla.value = nombre;
      casilla.checked = equipo.accesoriosRecibidos.indexOf(nombre) !== -1;
      casilla.addEventListener('change', function () {
        equipo.accesoriosRecibidos = equipo.accesoriosRecibidos.filter(function (item) { return item !== nombre; });
        if (casilla.checked) equipo.accesoriosRecibidos.push(nombre);
      });
      label.append(casilla, document.createTextNode(' ' + nombre));
      accesorios.append(label);
    });

    contenedor.append(
      campo('Número de serie', 'recepcion-serie', serie),
      aviso,
      campo('Tipo de equipo', 'recepcion-tipo-equipo', tipo),
      campoTexto('Marca', 'recepcion-marca', equipo.marca, function (valor) { equipo.marca = valor; }),
      campoTexto('Modelo', 'recepcion-modelo', equipo.modelo, function (valor) { equipo.modelo = valor; }),
      campoTexto('Falla reportada', 'recepcion-falla', equipo.fallaReportada,
        function (valor) { equipo.fallaReportada = valor; }, { multilinea: true }),
      accesorios,
      campoTexto('Otro accesorio (opcional)', 'recepcion-accesorio-otro', estado.accesorioOtro,
        function (valor) { estado.accesorioOtro = valor; }),
      campoTexto('Condición estética', 'recepcion-condicion', equipo.condicionEstetica,
        function (valor) { equipo.condicionEstetica = valor; }, { multilinea: true })
    );
    renderizarGarantia();
  }

  function renderizarGarantia() {
    if (!vista) return;
    const aviso = vista.paso2.aviso;
    if (estado.errorGarantia) {
      aviso.textContent = estado.errorGarantia;
      aviso.hidden = false;
    } else if (estado.garantia.esGarantia) {
      aviso.textContent = 'Reingreso por garantía (orden ' + estado.garantia.folioOrigen + '). Mano de obra ' +
        UI.moneda(0) + '.';
      aviso.hidden = false;
    } else {
      aviso.textContent = '';
      aviso.hidden = true;
    }
  }

  // Regresa una promesa: "Siguiente" la espera para no avanzar con una garantía sin revisar.
  function verificarGarantia() {
    const actual = generacion;
    const serie = estado.equipo.numeroSerie.trim();
    if (!serie) {
      estado.garantia = { esGarantia: false, folioOrigen: null };
      estado.serieVerificada = null;
      estado.errorGarantia = '';
      renderizarGarantia();
      return Promise.resolve();
    }
    if (serie === estado.serieVerificada) return Promise.resolve();
    if (consultaGarantia && consultaGarantia.serie === serie && consultaGarantia.generacion === actual) {
      return consultaGarantia.promesa;
    }

    const consulta = { serie: serie, generacion: actual };
    consultaGarantia = consulta;
    estado.errorGarantia = '';
    consulta.promesa = Promise.resolve()
      .then(function () { return DBHelper.buscarEntregasPorSerie(serie); })
      .then(function (entregas) {
        if (actual !== generacion || consultaGarantia !== consulta || estado.equipo.numeroSerie.trim() !== serie) return;
        estado.garantia = ReglasNegocio.determinarGarantia(entregas, Date.now());
        estado.serieVerificada = serie;
        renderizarGarantia();
      })
      .catch(function () {
        if (actual !== generacion || consultaGarantia !== consulta || estado.equipo.numeroSerie.trim() !== serie) return;
        estado.garantia = { esGarantia: false, folioOrigen: null };
        estado.serieVerificada = null;
        estado.errorGarantia = 'No se pudo revisar el historial de garantía. Pulsa Siguiente para reintentar.';
        renderizarGarantia();
      })
      .finally(function () {
        if (consultaGarantia === consulta) consultaGarantia = null;
      });
    return consulta.promesa;
  }

  function validarPaso2() {
    const equipo = estado.equipo;
    const errores = [];
    if (!equipo.numeroSerie.trim()) errores.push('Escribe el número de serie del equipo.');
    if (!equipo.tipoEquipo) errores.push('Selecciona el tipo de equipo.');
    if (!equipo.marca.trim()) errores.push('Escribe la marca del equipo.');
    if (!equipo.modelo.trim()) errores.push('Escribe el modelo del equipo.');
    if (!equipo.fallaReportada.trim()) errores.push('Describe la falla reportada.');
    if (!equipo.condicionEstetica.trim()) errores.push('Describe la condición estética del equipo.');
    return errores;
  }

  // ---------- Paso 3: evidencia (PasoEvidencia, I3) ----------

  function montarEvidencia() {
    PasoEvidencia.montar(vista.pasos[3], {
      fotos: estado.equipo.fotosEvidenciaBase64,
      alCambiar: function (fotos) { estado.equipo.fotosEvidenciaBase64 = fotos; }
    });
  }

  // ---------- Paso 4: ubicación (PasoUbicacion, I3) ----------

  function montarUbicacion() {
    const cliente = clienteActual();
    const idCliente = cliente ? cliente.idCliente : null;
    estado.geolocalizacionRecepcion = null;
    estado.ubicacionDeCliente = idCliente;
    ubicacionMontadaPara = idCliente;
    PasoUbicacion.montar(vista.pasos[4], {
      domicilio: {
        latitud: cliente ? cliente.latitudDomicilio : null,
        longitud: cliente ? cliente.longitudDomicilio : null
      },
      alCambiar: function (geo) { estado.geolocalizacionRecepcion = geo; }
    });
  }

  // PasoUbicacion reinicia la lectura al montarse. Si ya hay una ubicación válida
  // para este cliente (por ejemplo, al volver desde otra pestaña), se muestra un
  // resumen y solo se vuelve a montar si el técnico lo pide.
  function entrarUbicacion() {
    const idCliente = idClienteActual();
    if (ubicacionMontadaPara === idCliente) return;

    if (estado.geolocalizacionRecepcion && estado.ubicacionDeCliente === idCliente) {
      const geo = estado.geolocalizacionRecepcion;
      const resumen = elemento('section', 'ubicacion');
      resumen.append(
        elemento('h2', 'ubicacion__titulo', 'Ubicación de la visita'),
        elemento('p', '', 'Ubicación registrada: ' + describirUbicacion(geo)),
        boton('Volver a registrar', montarUbicacion, true)
      );
      vista.pasos[4].replaceChildren(resumen);
      return;
    }
    montarUbicacion();
  }

  function descartarUbicacion() {
    PasoUbicacion.desmontar();
    ubicacionMontadaPara = null;
    estado.geolocalizacionRecepcion = null;
    estado.ubicacionDeCliente = null;
    if (vista) vista.pasos[4].replaceChildren();
  }

  function describirUbicacion(geo) {
    if (!geo) return 'sin registrar';
    if (geo.metodo === 'manual') {
      const ref = geo.referenciaManual || {};
      return 'Dirección manual: ' + [ref.calle, ref.colonia, ref.referencia].filter(Boolean).join(', ');
    }
    let texto = 'GPS ± ' + Math.round(geo.precisionMetros) + ' m';
    if (geo.distanciaDomicilioMetros !== null && geo.distanciaDomicilioMetros !== undefined) {
      texto += ', a ' + geo.distanciaDomicilioMetros + ' m del domicilio';
    }
    if (geo.alerta) texto += '. Nota: ' + geo.notaAclaratoria;
    return texto;
  }

  // ---------- Paso 5: cotización (RN-04 / RN-05) ----------
  // Las tarifas salen siempre del catálogo de IndexedDB y no se pueden editar;
  // los totales los calcula Cotizador (centavos, misma fórmula que la API).

  function construirPaso5(contenedor) {
    const buscador = elemento('input');
    buscador.type = 'search';
    buscador.autocomplete = 'off';
    buscador.placeholder = 'Descripción o código';
    buscador.value = estado.busquedaServicio;
    const resultados = elemento('ul', 'recepcion__resultados recepcion__catalogo');
    resultados.setAttribute('aria-live', 'polite');
    buscador.addEventListener('input', function () {
      estado.busquedaServicio = buscador.value;
      renderizarCatalogo();
    });

    const anticipo = elemento('input');
    anticipo.type = 'number';
    anticipo.min = '0';
    anticipo.step = '0.01';
    anticipo.inputMode = 'decimal';
    anticipo.value = estado.anticipoPagado;
    anticipo.addEventListener('input', function () {
      estado.anticipoPagado = anticipo.value;
      renderizarSaldo();
    });
    const campoAnticipo = campo('Anticipo recibido', 'recepcion-anticipo', anticipo);
    const ayudaAnticipo = elemento('p', 'recepcion__nota');
    campoAnticipo.append(ayudaAnticipo);

    const aviso = elemento('p', 'recepcion__garantia');
    const seleccion = elemento('div', 'recepcion__cotizacion');
    const totales = elemento('dl', 'recepcion__resumen recepcion__totales');
    const saldo = elemento('p', 'recepcion__saldo');
    saldo.setAttribute('aria-live', 'polite');

    contenedor.append(
      elemento('h2', 'recepcion__subtitulo', 'Cotización'),
      aviso,
      campo('Buscar servicio del catálogo', 'recepcion-buscar-servicio', buscador),
      resultados,
      seleccion,
      totales,
      campoAnticipo,
      saldo
    );
    vista.paso5 = {
      resultados: resultados,
      aviso: aviso,
      seleccion: seleccion,
      totales: totales,
      campoAnticipo: campoAnticipo,
      anticipo: anticipo,
      ayudaAnticipo: ayudaAnticipo,
      saldo: saldo
    };
  }

  function cotizacionActual() {
    return Cotizador.calcular(estado.servicios, { esGarantia: estado.garantia.esGarantia });
  }

  function cargarCatalogo() {
    const actual = generacion;
    errorCatalogo = '';
    return DBHelper.obtenerTodos(CONFIG.STORES.CATALOGO)
      .then(function (lista) {
        if (actual !== generacion) return;
        catalogoCargado = true;
        catalogo = (Array.isArray(lista) ? lista : [])
          .filter(function (servicio) { return servicio && servicio.codigoServicio; })
          .sort(function (a, b) { return String(a.descripcion).localeCompare(String(b.descripcion), 'es'); });
        estado.servicios = estado.servicios.map(function (seleccionado) {
          const vigente = catalogo.find(function (item) { return item.codigoServicio === seleccionado.codigoServicio; });
          return vigente ? JSON.parse(JSON.stringify(vigente)) : seleccionado;
        });
        if (catalogo.length === 0) {
          errorCatalogo = 'No hay catálogo de servicios guardado en este teléfono. Conéctate a internet una vez para descargarlo.';
        }
        if (vista && estado.paso === 5) renderizarCotizacion();
      })
      .catch(function () {
        if (actual !== generacion) return;
        catalogoCargado = true;
        errorCatalogo = 'No se pudo leer el catálogo de servicios guardado.';
        if (vista && estado.paso === 5) renderizarCotizacion();
      });
  }

  function entrarCotizacion() {
    renderizarCotizacion();
    if (!catalogoCargado || errorCatalogo) cargarCatalogo();
  }

  function renderizarCotizacion() {
    if (!vista) return;
    const partes = vista.paso5;
    if (estado.garantia.esGarantia) {
      partes.aviso.textContent = 'Reingreso por garantía (orden ' + estado.garantia.folioOrigen +
        '): la mano de obra de todos los servicios es ' + UI.moneda(0) + '.';
      partes.aviso.hidden = false;
    } else {
      partes.aviso.textContent = '';
      partes.aviso.hidden = true;
    }
    renderizarCatalogo();
    renderizarSeleccion();
  }

  function renderizarCatalogo() {
    const lista = vista.paso5.resultados;
    if (errorCatalogo) {
      const fila = elemento('li');
      fila.append(boton('Reintentar', cargarCatalogo, true));
      lista.replaceChildren(elemento('li', 'recepcion__aviso', errorCatalogo), fila);
      return;
    }
    if (!catalogoCargado) {
      lista.replaceChildren(elemento('li', 'recepcion__nota', 'Cargando catálogo…'));
      return;
    }

    const consulta = normalizar(estado.busquedaServicio.trim());
    const coincidencias = catalogo.filter(function (servicio) {
      return !consulta ||
        normalizar(servicio.descripcion).indexOf(consulta) !== -1 ||
        normalizar(servicio.codigoServicio).indexOf(consulta) !== -1;
    });
    if (coincidencias.length === 0) {
      lista.replaceChildren(elemento('li', 'recepcion__nota', 'Ningún servicio coincide con la búsqueda.'));
      return;
    }

    lista.replaceChildren.apply(lista, coincidencias.map(function (servicio) {
      const agregado = estado.servicios.some(function (item) { return item.codigoServicio === servicio.codigoServicio; });
      const fila = elemento('li', 'recepcion__servicio');
      const detalle = elemento('div');
      detalle.append(
        elemento('strong', '', servicio.descripcion),
        elemento('span', 'recepcion__nota', 'Mano de obra ' + UI.moneda(servicio.costoManoObra) +
          ' · Refacción ' + UI.moneda(servicio.costoRefaccionBase))
      );
      const accion = boton(agregado ? 'Agregado' : 'Agregar', function () { agregarServicio(servicio); }, agregado);
      accion.disabled = agregado;
      fila.append(detalle, accion);
      return fila;
    }));
  }

  function agregarServicio(servicio) {
    if (estado.servicios.some(function (item) { return item.codigoServicio === servicio.codigoServicio; })) return;
    estado.servicios.push(JSON.parse(JSON.stringify(servicio)));
    mostrarErrores([]);
    renderizarCatalogo();
    renderizarSeleccion();
  }

  function quitarServicio(codigo) {
    estado.servicios = estado.servicios.filter(function (item) { return item.codigoServicio !== codigo; });
    renderizarCatalogo();
    renderizarSeleccion();
  }

  function celda(etiqueta, texto) {
    return elemento(etiqueta, '', texto);
  }

  function renderizarSeleccion() {
    const partes = vista.paso5;
    const cotizacion = cotizacionActual();

    if (cotizacion.serviciosCotizados.length === 0) {
      partes.seleccion.replaceChildren(elemento('p', 'recepcion__nota', 'Agrega los servicios a cotizar desde el catálogo.'));
    } else {
      const tabla = elemento('table', 'recepcion__tabla');
      const encabezado = elemento('tr');
      ['Servicio', 'Mano de obra', 'Refacción', 'Garantía 30 días', ''].forEach(function (titulo) {
        const th = celda('th', titulo);
        th.scope = 'col';
        encabezado.append(th);
      });
      const cuerpo = elemento('tbody');
      cotizacion.serviciosCotizados.forEach(function (servicio) {
        const fila = elemento('tr');
        const quitar = elemento('td');
        quitar.append(boton('Quitar', function () { quitarServicio(servicio.codigoServicio); }, true));
        fila.append(
          celda('td', servicio.descripcion),
          celda('td', UI.moneda(servicio.costoManoObra)),
          celda('td', UI.moneda(servicio.costoRefaccion)),
          celda('td', servicio.aplicaGarantia ? 'Sí' : 'No'),
          quitar
        );
        cuerpo.append(fila);
      });
      const cabecera = elemento('thead');
      cabecera.append(encabezado);
      tabla.append(cabecera, cuerpo);
      partes.seleccion.replaceChildren(tabla);
    }

    partes.totales.replaceChildren();
    renglon(partes.totales, 'Mano de obra', UI.moneda(cotizacion.subtotalManoObra));
    renglon(partes.totales, 'Refacciones', UI.moneda(cotizacion.subtotalRefacciones));
    renglon(partes.totales, 'Total', UI.moneda(cotizacion.costoTotal));

    // RN-05: el anticipo solo se pide (y es obligatorio) si el total supera el umbral.
    partes.campoAnticipo.hidden = !cotizacion.requiereAnticipo;
    partes.anticipo.required = cotizacion.requiereAnticipo;
    if (cotizacion.requiereAnticipo) {
      partes.anticipo.placeholder = cotizacion.anticipoMinimo.toFixed(2);
    } else if (estado.anticipoPagado !== '') {
      estado.anticipoPagado = '';
      partes.anticipo.value = '';
    }
    renderizarSaldo();
  }

  function renderizarSaldo() {
    const partes = vista.paso5;
    const cotizacion = cotizacionActual();
    const resultado = Cotizador.validarAnticipo(cotizacion, estado.anticipoPagado);
    partes.saldo.textContent = 'Saldo pendiente: ' + UI.moneda(resultado.saldoPendiente);
    // Mientras escribe se muestra el motivo si el anticipo no es válido; si no, el mínimo sugerido.
    const mostrarError = cotizacion.requiereAnticipo && estado.anticipoPagado !== '' && !resultado.valido;
    partes.ayudaAnticipo.className = mostrarError ? 'recepcion__aviso' : 'recepcion__nota';
    partes.ayudaAnticipo.textContent = mostrarError ? resultado.mensaje :
      'Obligatorio: el total supera ' + UI.moneda(CONFIG.REGLAS.ANTICIPO_UMBRAL) + '. Mínimo sugerido ' +
      UI.moneda(cotizacion.anticipoMinimo) + ' (' + Math.round(CONFIG.REGLAS.ANTICIPO_PORCENTAJE * 100) + ' % del total).';
  }

  function validarPaso5() {
    if (estado.servicios.length === 0) return ['Agrega al menos un servicio a la cotización.'];
    if (errorCatalogo) return [errorCatalogo];
    if (estado.servicios.some(function (servicio) {
      return !catalogo.some(function (vigente) { return vigente.codigoServicio === servicio.codigoServicio; });
    })) return ['Un servicio ya no está en el catálogo. Quítalo y selecciona uno vigente.'];
    const cotizacion = cotizacionActual();
    if (cotizacion.requiereAnticipo && estado.anticipoPagado === '') {
      return ['Captura el anticipo recibido (mínimo ' + UI.moneda(cotizacion.anticipoMinimo) + ').'];
    }
    const resultado = Cotizador.validarAnticipo(cotizacion, estado.anticipoPagado);
    return resultado.valido ? [] : [resultado.mensaje];
  }

  // ---------- Paso 6: confirmación ----------

  function renglon(lista, termino, detalle) {
    lista.append(elemento('dt', '', termino), elemento('dd', '', detalle || '—'));
  }

  function renderizarConfirmacion() {
    const contenedor = vista.pasos[6];
    const orden = ordenEnCurso || Orden.preparar(datosAsistente());
    const resultado = validarRecepcion(orden);
    vista.confirmar = null;
    const equipo = orden.equipo;
    const resumen = elemento('dl', 'recepcion__resumen');

    renglon(resumen, 'Cliente', orden.cliente
      ? orden.cliente.nombreCompleto + ' · ' + orden.cliente.telefono + (orden.cliente.clienteFrecuente ? '' : ' (nuevo)')
      : '');
    renglon(resumen, 'Técnico', nombreTecnico(orden.idTecnicoAsignado));
    renglon(resumen, 'Recepción', orden.tipoRecepcion === 'domicilio' ? 'A domicilio' : 'En taller');
    renglon(resumen, 'Equipo', [equipo.marca, equipo.modelo].filter(Boolean).join(' ') +
      (equipo.numeroSerie ? ' · Serie ' + equipo.numeroSerie : ''));
    renglon(resumen, 'Falla reportada', equipo.fallaReportada);
    renglon(resumen, 'Accesorios', equipo.accesoriosRecibidos.length ? equipo.accesoriosRecibidos.join(', ') : 'Ninguno');
    renglon(resumen, 'Condición estética', equipo.condicionEstetica);
    renglon(resumen, 'Fotos de evidencia', String(equipo.fotosEvidenciaBase64.length));
    renglon(resumen, 'Garantía', orden.esGarantia
      ? 'Reingreso por garantía (orden ' + orden.folioGarantiaOrigen + ')'
      : 'No aplica');
    if (orden.tipoRecepcion === 'domicilio') {
      renglon(resumen, 'Ubicación', describirUbicacion(orden.geolocalizacionRecepcion));
    }
    renglon(resumen, 'Servicios', orden.serviciosCotizados.map(function (servicio) {
      return servicio.descripcion;
    }).join(', '));
    renglon(resumen, 'Total', UI.moneda(orden.costoTotal));
    renglon(resumen, 'Anticipo', UI.moneda(orden.anticipoPagado));
    renglon(resumen, 'Saldo pendiente', UI.moneda(orden.saldoPendiente));

    const fotos = elemento('div', 'recepcion__fotos');
    equipo.fotosEvidenciaBase64.forEach(function (foto, indice) {
      const imagen = elemento('img', 'evidencia__miniatura');
      imagen.src = foto;
      imagen.alt = 'Foto de evidencia ' + (indice + 1);
      fotos.append(imagen);
    });

    const nodos = [elemento('h2', 'recepcion__subtitulo', 'Resumen de la recepción'), resumen, fotos];
    if (ordenEnCurso) nodos.push(elemento('p', 'recepcion__aviso',
      'Esta recepción está pendiente de guardarse en el teléfono. Reintenta el guardado antes de modificarla.'));
    if (resultado.valida) {
      const confirmarBoton = boton(guardando ? 'Guardando…' : 'Confirmar recepción', confirmar);
      confirmarBoton.classList.add('recepcion__confirmar');
      confirmarBoton.disabled = guardando;
      vista.confirmar = confirmarBoton;
      nodos.push(elemento('p', 'recepcion__listo', 'La orden está completa.'), confirmarBoton);
    } else {
      // Todos los errores juntos (validarOrdenCompleta no se detiene en el primero).
      const lista = elemento('ul', 'recepcion__errores');
      lista.setAttribute('role', 'alert');
      resultado.errores.forEach(function (error) { lista.append(elemento('li', '', error)); });
      nodos.push(elemento('p', 'recepcion__aviso', 'Corrige lo siguiente antes de confirmar:'), lista);
    }
    contenedor.replaceChildren.apply(contenedor, nodos);
    actualizarBloqueo();
  }

  function validarRecepcion(orden) {
    const resultado = ordenEnCurso
      ? ReglasNegocio.validarOrdenCompleta(orden)
      : ReglasNegocio.validarBorrador(orden);
    if (!ordenEnCurso) {
      validarPaso5().forEach(function (error) {
        if (resultado.errores.indexOf(error) === -1) resultado.errores.push(error);
      });
      if (estado.errorGarantia || estado.serieVerificada !== estado.equipo.numeroSerie.trim()) {
        resultado.errores.push(estado.errorGarantia || 'Espera a verificar la garantía o vuelve al paso Equipo para reintentar.');
      }
      resultado.valida = resultado.errores.length === 0;
    }
    return resultado;
  }

  // ---------- Navegación ----------

  function validarPaso(paso) {
    if (paso === 1) return Promise.resolve(validarPaso1());
    if (paso === 2) {
      const actual = generacion;
      return verificarGarantia().then(function () {
        if (actual !== generacion) return [];
        if (estado.equipo.numeroSerie.trim() && estado.serieVerificada !== estado.equipo.numeroSerie.trim() && !estado.errorGarantia) {
          return validarPaso(2);   // espera también la serie escrita durante la consulta
        }
        const errores = validarPaso2();
        if (estado.errorGarantia) errores.push(estado.errorGarantia);
        return errores;
      });
    }
    if (paso === 3) {
      const evidencia = ReglasNegocio.validarEvidencia(estado.equipo.fotosEvidenciaBase64);
      return Promise.resolve(evidencia.valida ? [] : [evidencia.mensaje]);
    }
    if (paso === 4) {
      const ubicacion = ReglasNegocio.validarUbicacion(estado.tipoRecepcion, estado.geolocalizacionRecepcion);
      return Promise.resolve(ubicacion.valida ? [] : [ubicacion.mensaje]);
    }
    if (paso === 5) return Promise.resolve(validarPaso5());
    return Promise.resolve([]);
  }

  function mostrarErrores(errores) {
    const zona = vista.errores;
    if (!errores.length) {
      zona.replaceChildren();
      zona.hidden = true;
      return;
    }
    zona.replaceChildren.apply(zona, errores.map(function (error) { return elemento('li', '', error); }));
    zona.hidden = false;
  }

  function salirDePaso(paso) {
    if (paso === 3) PasoEvidencia.desmontar();   // apaga la cámara
  }

  function entrarAPaso(paso) {
    if (paso === 3) montarEvidencia();
    if (paso === 4) entrarUbicacion();
    if (paso === 5) entrarCotizacion();
    if (paso === 6) renderizarConfirmacion();
  }

  function irAPaso(paso) {
    if (!vista) return;
    if (paso !== estado.paso) salirDePaso(estado.paso);
    estado.paso = paso;
    mostrarErrores([]);
    Object.keys(vista.pasos).forEach(function (numero) {
      vista.pasos[numero].hidden = Number(numero) !== paso;
    });
    entrarAPaso(paso);
    actualizarProgreso();
    vista.titulo.focus();
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
  }

  function actualizarProgreso() {
    if (!vista) return;
    const pasos = pasosActivos();
    const posicion = pasos.indexOf(estado.paso);
    vista.progreso.textContent = 'Paso ' + (posicion + 1) + ' de ' + pasos.length + ' · ' + TITULOS[estado.paso];
    vista.atras.hidden = posicion <= 0;
    vista.siguiente.hidden = posicion === pasos.length - 1;
  }

  function siguiente() {
    if (procesando || guardando || ordenEnCurso || !vista) return Promise.resolve();
    const actual = generacion;
    const paso = estado.paso;
    procesando = true;
    vista.siguiente.disabled = true;

    return validarPaso(paso)
      .then(function (errores) {
        if (actual !== generacion || !vista || estado.paso !== paso) return;
        if (errores.length) {
          mostrarErrores(errores);
          return;
        }
        const pasos = pasosActivos();
        irAPaso(pasos[pasos.indexOf(paso) + 1]);
      })
      .catch(function () {
        if (actual === generacion && vista) UI.toast('No se pudo validar el paso. Intenta de nuevo.', 'error');
      })
      .finally(function () {
        if (actual !== generacion) return;
        procesando = false;
        if (vista) vista.siguiente.disabled = false;
      });
  }

  function atras() {
    if (guardando || ordenEnCurso) return;
    const pasos = pasosActivos();
    const posicion = pasos.indexOf(estado.paso);
    if (posicion > 0) irAPaso(pasos[posicion - 1]);
  }

  // ---------- Confirmación: borrador → validación → folio → Outbox ----------

  function actualizarBloqueo() {
    if (!vista) return;
    const bloqueado = guardando || Boolean(ordenEnCurso);
    vista.formulario.disabled = bloqueado;
    vista.atras.disabled = bloqueado;
    vista.siguiente.disabled = bloqueado || procesando;
    if (vista.confirmar) {
      vista.confirmar.disabled = guardando;
      vista.confirmar.textContent = guardando ? 'Guardando…' : ordenEnCurso ? 'Reintentar guardado' : 'Confirmar recepción';
    }
  }

  function textoResultado(registro) {
    if (registro.estatusSync === 'sincronizado') {
      return { texto: 'Orden ' + registro.folio + ' sincronizada con el taller.', tipo: 'exito' };
    }
    if (registro.estatusSync === 'rechazado') {
      return { texto: 'Orden ' + registro.folio + ' guardada, pero el servidor la rechazó. Revisa el motivo en la bandeja.', tipo: 'error' };
    }
    return { texto: 'Orden ' + registro.folio + ' guardada sin conexión; se enviará automáticamente.', tipo: 'aviso' };
  }

  function confirmar() {
    if (guardando || !vista) return Promise.resolve();
    const actual = generacion;
    const cotizacionVista = JSON.stringify(cotizacionActual());
    const garantiaVista = JSON.stringify(estado.garantia);

    // Deshabilitar antes de cualquier promesa: un doble toque no crea dos folios.
    guardando = true;
    actualizarBloqueo();
    UI.cargando('Guardando orden…');

    return Promise.resolve()
      .then(function () {
        if (ordenEnCurso) return;
        estado.serieVerificada = null;
        return Promise.all([cargarCatalogo(), verificarGarantia()]);
      })
      .then(function () {
        if (!ordenEnCurso) {
          if (actual !== generacion || !vista) return;
          const orden = Orden.preparar(datosAsistente());
          const validacion = validarRecepcion(orden);
          if (!validacion.valida) {
            renderizarConfirmacion();
            return;
          }
          if (cotizacionVista !== JSON.stringify(cotizacionActual()) || garantiaVista !== JSON.stringify(estado.garantia)) {
            UI.toast('La cotización se actualizó. Revisa el resumen y confirma otra vez.', 'aviso');
            renderizarConfirmacion();
            return;
          }
          ordenEnCurso = Orden.crear(datosAsistente());
        }
        return OutboxService.registrarOrden(ordenEnCurso);
      })
      .then(function (registro) {
        if (!registro) return;
        const aviso = textoResultado(registro);
        UI.toast(aviso.texto, aviso.tipo);
        // La recepción ya quedó en el Outbox: se limpia aunque el técnico haya cambiado de pestaña.
        estado = estadoInicial();
        ordenEnCurso = null;
        guardando = false;
        if (!vista) return;
        if (actual === generacion) Router.ir('#/bandeja');
        else montar(vista.contenedor);   // se volvió a la pestaña mientras se guardaba
      })
      .catch(function (error) {
        guardando = false;
        UI.toast('No se pudo guardar la orden: ' + (error && error.message ? error.message : 'error desconocido') +
          '. Conservamos la misma recepción y su folio para reintentar.', 'error');
        if (vista && estado.paso === 6) renderizarConfirmacion();
      })
      .finally(function () {
        guardando = false;
        actualizarBloqueo();
        UI.listo();
      });
  }

  function descartar() {
    if (guardando || ordenEnCurso) return;
    if (!window.confirm('¿Descartar la recepción en curso? Se perderán los datos capturados.')) return;
    reiniciar();
  }

  // Vuelve al paso 1 con el asistente vacío.
  function reiniciar() {
    if (guardando || ordenEnCurso) return;
    const contenedor = vista ? vista.contenedor : null;
    desmontar();
    estado = estadoInicial();
    if (contenedor) montar(contenedor);
  }

  // ---------- Ciclo de vida (Router) ----------

  function montar(contenedor) {
    desmontar();
    generacion++;

    const seccion = elemento('section', 'tarjeta recepcion');
    const formulario = elemento('fieldset', 'recepcion__formulario');
    const leyenda = elemento('legend', 'solo-lectores', 'Datos de la recepción');
    formulario.append(leyenda);
    const encabezado = elemento('header', 'recepcion__encabezado');
    const titulo = elemento('h2', 'recepcion__titulo', 'Nueva recepción');
    titulo.tabIndex = -1;
    const progreso = elemento('p', 'recepcion__progreso');
    progreso.setAttribute('aria-live', 'polite');
    encabezado.append(titulo, progreso, boton('Descartar recepción', descartar, true));

    const pasos = {};
    [1, 2, 3, 4, 5, 6].forEach(function (numero) {
      pasos[numero] = elemento('div', 'recepcion__paso');
      pasos[numero].hidden = true;
    });

    const errores = elemento('ul', 'recepcion__errores');
    errores.setAttribute('role', 'alert');
    errores.hidden = true;

    const navegacion = elemento('div', 'recepcion__navegacion');
    const botonAtras = boton('Atrás', atras, true);
    const botonSiguiente = boton('Siguiente', siguiente);
    navegacion.append(botonAtras, botonSiguiente);

    formulario.append(encabezado);
    [1, 2, 3, 4, 5].forEach(function (numero) { formulario.append(pasos[numero]); });
    seccion.append(formulario, pasos[6], errores, navegacion);
    contenedor.replaceChildren(seccion);

    vista = {
      contenedor: contenedor,
      formulario: formulario,
      titulo: titulo,
      progreso: progreso,
      pasos: pasos,
      errores: errores,
      atras: botonAtras,
      siguiente: botonSiguiente
    };

    construirPaso1(pasos[1]);
    construirPaso2(pasos[2]);
    construirPaso5(pasos[5]);
    vista.confirmar = null;
    irAPaso(pasosActivos().indexOf(estado.paso) === -1 ? 1 : estado.paso);
    actualizarBloqueo();

    cargarClientes();
    if (tecnicos.length === 0) cargarTecnicos();
  }

  function desmontar() {
    generacion++;
    consultaGarantia = null;
    procesando = false;
    PasoEvidencia.desmontar();   // nunca dejar la cámara encendida al salir
    PasoUbicacion.desmontar();
    ubicacionMontadaPara = null;
    vista = null;
  }

  return {
    montar: montar,
    desmontar: desmontar,
    refrescarClientes: refrescarClientes,
    reiniciar: reiniciar
  };
})();
