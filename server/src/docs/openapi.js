'use strict';

function esquemaRespuestaExitosa(esquemaDatos, codigosEstado, mensaje) {
  const codigos = Array.isArray(codigosEstado) ? codigosEstado : [codigosEstado || 200];
  return {
    type: 'object',
    required: ['error', 'statusCode', 'message', 'data'],
    properties: {
      error: { type: 'boolean', enum: [false], example: false },
      statusCode: { type: 'integer', enum: codigos, example: codigos[0] },
      message: { type: 'string', example: mensaje || 'Operación exitosa.' },
      data: esquemaDatos,
      meta: {
        type: 'object',
        required: ['page', 'limit', 'total', 'totalPages'],
        properties: {
          page: { type: 'integer', minimum: 1 },
          limit: { type: 'integer', minimum: 1 },
          total: { type: 'integer', minimum: 0 },
          totalPages: { type: 'integer', minimum: 0 }
        }
      }
    }
  };
}

function crearDocumento() {
  const metodoRecepcionBloqueado = {
    tags: ['Órdenes'],
    summary: 'Método bloqueado por RN-07',
    responses: {
      405: {
        description: 'Los datos originales se conservan sin edición.',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } } }
      }
    }
  };

  return {
    openapi: '3.0.3',
    info: {
      title: 'TechFix Campo API',
      version: '1.1.0',
      description: 'Contrato REST de TechFix Campo. La API recibe órdenes creadas sin conexión, conserva la idempotencia por folio y registra cada cambio de estatus como un movimiento independiente.'
    },
    servers: [
      { url: '/', description: 'Mismo servidor que publica Swagger' },
      { url: 'http://localhost:3000', description: 'Desarrollo local' }
    ],
    tags: [
      { name: 'Salud', description: 'Disponibilidad del servicio.' },
      { name: 'Catálogos', description: 'Datos de consulta con caché en la PWA.' },
      { name: 'Órdenes', description: 'Recepciones, historial y movimientos de taller.' }
    ],
    paths: {
      '/api/v1/salud': {
        get: {
          tags: ['Salud'],
          summary: 'Comprobar la salud de la API',
          operationId: 'obtenerSalud',
          responses: {
            200: {
              description: 'Servicio disponible.',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaSalud' } } }
            }
          }
        }
      },
      '/api/v1/catalogo-servicios': {
        get: {
          tags: ['Catálogos'],
          summary: 'Listar el catálogo de servicios',
          description: 'La PWA conserva esta respuesta durante 12 horas y copia los objetos a IndexedDB.',
          operationId: 'listarCatalogoServicios',
          responses: {
            200: { $ref: '#/components/responses/CatalogoCorrecto' },
            500: { $ref: '#/components/responses/ErrorInterno' }
          }
        }
      },
      '/api/v1/tecnicos': {
        get: {
          tags: ['Catálogos'],
          summary: 'Listar técnicos',
          operationId: 'listarTecnicos',
          parameters: [
            {
              name: 'activo',
              in: 'query',
              required: false,
              description: 'Filtra técnicos por disponibilidad.',
              schema: { type: 'boolean' },
              example: true
            }
          ],
          responses: {
            200: { $ref: '#/components/responses/TecnicosCorrecto' },
            400: { $ref: '#/components/responses/ErrorValidacion' },
            500: { $ref: '#/components/responses/ErrorInterno' }
          }
        }
      },
      '/api/v1/clientes': {
        get: {
          tags: ['Catálogos'],
          summary: 'Listar clientes',
          operationId: 'listarClientes',
          parameters: [
            {
              name: 'frecuente',
              in: 'query',
              required: false,
              description: 'Filtra por la bandera de cliente frecuente.',
              schema: { type: 'boolean' },
              example: true
            }
          ],
          responses: {
            200: { $ref: '#/components/responses/ClientesCorrecto' },
            400: { $ref: '#/components/responses/ErrorValidacion' },
            500: { $ref: '#/components/responses/ErrorInterno' }
          }
        }
      },
      '/api/v1/ordenes': {
        get: {
          tags: ['Órdenes'],
          summary: 'Consultar el historial de órdenes',
          description: 'Regresa las órdenes más recientes sin el contenido base64 de sus fotografías.',
          operationId: 'listarOrdenes',
          parameters: [
            { name: 'estatus', in: 'query', schema: { $ref: '#/components/schemas/EstatusReparacion' } },
            { name: 'numeroSerie', in: 'query', schema: { type: 'string' }, example: 'R58N123ABC' },
            { name: 'desde', in: 'query', description: 'Epoch en milisegundos. Para órdenes entregadas compara fechaEntrega.', schema: { type: 'integer', format: 'int64' } },
            { name: 'idTecnico', in: 'query', schema: { type: 'string' }, example: 'TEC-01' },
            { name: 'limite', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 } }
          ],
          responses: {
            200: { $ref: '#/components/responses/OrdenesCorrecto' },
            400: { $ref: '#/components/responses/ErrorValidacion' },
            500: { $ref: '#/components/responses/ErrorInterno' }
          }
        },
        post: {
          tags: ['Órdenes'],
          summary: 'Registrar una orden de recepción',
          description: 'Operación idempotente por folioOrden. Un reintento de la misma recepción responde 200; un folio reutilizado con otra serie o fecha responde 409.',
          operationId: 'crearOrden',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/OrdenServicio' }
              }
            }
          },
          responses: {
            200: { description: 'La orden ya existía y coincide con la recepción enviada.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaOrdenCreada' } } } },
            201: { description: 'Orden creada.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaOrdenCreada' } } } },
            400: { $ref: '#/components/responses/ErrorValidacion' },
            409: { description: 'El folio pertenece a otra recepción.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } } } },
            413: { description: 'El cuerpo supera 5 MB.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } } } },
            422: { description: 'Incumplimiento de RN-01, RN-03 o RN-05.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } } } },
            500: { $ref: '#/components/responses/ErrorInterno' }
          }
        }
      },
      '/api/v1/ordenes/{folio}': {
        parameters: [
          { name: 'folio', in: 'path', required: true, schema: { type: 'string' }, example: 'TFC-261203-1432-A7K2' }
        ],
        get: {
          tags: ['Órdenes'],
          summary: 'Obtener el detalle de una orden',
          operationId: 'obtenerOrden',
          responses: {
            200: { description: 'Orden completa, fotografías y movimientos incluidos.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaOrden' } } } },
            404: { $ref: '#/components/responses/ErrorNoEncontrado' },
            500: { $ref: '#/components/responses/ErrorInterno' }
          }
        },
        put: metodoRecepcionBloqueado,
        patch: metodoRecepcionBloqueado,
        delete: metodoRecepcionBloqueado
      },
      '/api/v1/ordenes/{folio}/movimientos': {
        post: {
          tags: ['Órdenes'],
          summary: 'Registrar un cambio de estatus',
          description: 'Operación idempotente por idMovimiento. Solo acepta la siguiente transición de recibido a diagnóstico, reparado y entregado.',
          operationId: 'crearMovimiento',
          parameters: [
            { name: 'folio', in: 'path', required: true, schema: { type: 'string' }, example: 'TFC-261203-1432-A7K2' }
          ],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Movimiento' } } }
          },
          responses: {
            200: { description: 'El movimiento ya estaba registrado.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaMovimiento' } } } },
            201: { description: 'Movimiento aplicado.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaMovimiento' } } } },
            400: { $ref: '#/components/responses/ErrorValidacion' },
            404: { $ref: '#/components/responses/ErrorNoEncontrado' },
            409: { description: 'La transición no coincide con el estado actual.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } } } },
            422: { description: 'La entrega incumple RN-06.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } } } },
            500: { $ref: '#/components/responses/ErrorInterno' }
          }
        }
      }
    },
    components: {
      responses: {
        CatalogoCorrecto: { description: 'Catálogo completo.', content: { 'application/json': { schema: esquemaRespuestaExitosa({ type: 'array', items: { $ref: '#/components/schemas/ServicioCatalogo' } }, 200, 'Catálogo de servicios obtenido.') } } },
        TecnicosCorrecto: { description: 'Técnicos que cumplen el filtro.', content: { 'application/json': { schema: esquemaRespuestaExitosa({ type: 'array', items: { $ref: '#/components/schemas/Tecnico' } }, 200, 'Técnicos obtenidos.') } } },
        ClientesCorrecto: { description: 'Clientes que cumplen el filtro.', content: { 'application/json': { schema: esquemaRespuestaExitosa({ type: 'array', items: { $ref: '#/components/schemas/Cliente' } }, 200, 'Clientes obtenidos.') } } },
        OrdenesCorrecto: { description: 'Historial sin fotografías base64.', content: { 'application/json': { schema: esquemaRespuestaExitosa({ type: 'array', items: { $ref: '#/components/schemas/OrdenServicio' } }, 200, 'Órdenes obtenidas.') } } },
        ErrorValidacion: { description: 'Parámetros o cuerpo inválidos.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } } } },
        ErrorNoEncontrado: { description: 'Recurso inexistente.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } } } },
        ErrorInterno: { description: 'Error no controlado.', content: { 'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } } } }
      },
      schemas: {
        EstatusReparacion: { type: 'string', enum: ['recibido', 'diagnostico', 'reparado', 'entregado'] },
        Cliente: {
          type: 'object',
          required: ['idCliente', 'nombreCompleto', 'telefono', 'direccion', 'clienteFrecuente'],
          properties: {
            idCliente: { type: 'string', example: 'CLI-0007' },
            nombreCompleto: { type: 'string', example: 'María López Ruiz' },
            telefono: { type: 'string', example: '7771234567' },
            direccion: { type: 'string', example: 'Av. Morelos 120, Cuernavaca' },
            latitudDomicilio: { type: 'number', format: 'double', nullable: true, example: 18.9218 },
            longitudDomicilio: { type: 'number', format: 'double', nullable: true, example: -99.2347 },
            clienteFrecuente: { type: 'boolean', example: true }
          }
        },
        Tecnico: {
          type: 'object',
          required: ['idTecnico', 'nombre', 'especialidad', 'activo'],
          properties: {
            idTecnico: { type: 'string', example: 'TEC-01' },
            nombre: { type: 'string', example: 'Luis Pérez' },
            especialidad: { type: 'string', enum: ['computo', 'telefonia', 'linea_blanca'] },
            activo: { type: 'boolean', example: true }
          }
        },
        ServicioCatalogo: {
          type: 'object',
          required: ['codigoServicio', 'descripcion', 'costoManoObra', 'costoRefaccionBase', 'tiempoEstimadoHoras', 'aplicaGarantia'],
          properties: {
            codigoServicio: { type: 'string', example: 'SRV-TEL-PANT' },
            descripcion: { type: 'string', example: 'Cambio de pantalla de smartphone' },
            costoManoObra: { type: 'number', format: 'double', example: 450 },
            costoRefaccionBase: { type: 'number', format: 'double', example: 1200 },
            tiempoEstimadoHoras: { type: 'number', format: 'double', example: 2 },
            aplicaGarantia: { type: 'boolean', example: true }
          }
        },
        ServicioCotizado: {
          type: 'object',
          required: ['codigoServicio', 'descripcion', 'costoManoObra', 'costoRefaccion', 'tiempoEstimadoHoras', 'aplicaGarantia'],
          properties: {
            codigoServicio: { type: 'string', example: 'SRV-TEL-PANT' },
            descripcion: { type: 'string', example: 'Cambio de pantalla de smartphone' },
            costoManoObra: { type: 'number', format: 'double', example: 450 },
            costoRefaccion: { type: 'number', format: 'double', example: 1200 },
            tiempoEstimadoHoras: { type: 'number', format: 'double', example: 2 },
            aplicaGarantia: { type: 'boolean', example: true }
          }
        },
        Equipo: {
          type: 'object',
          required: ['numeroSerie', 'tipoEquipo', 'marca', 'modelo', 'fallaReportada', 'accesoriosRecibidos', 'condicionEstetica', 'fotosEvidenciaBase64'],
          properties: {
            numeroSerie: { type: 'string', example: 'R58N123ABC' },
            tipoEquipo: { type: 'string', enum: ['computo', 'telefonia', 'linea_blanca'] },
            marca: { type: 'string', example: 'Samsung' },
            modelo: { type: 'string', example: 'A54' },
            fallaReportada: { type: 'string', example: 'No enciende después de una caída' },
            accesoriosRecibidos: { type: 'array', items: { type: 'string' }, example: ['cargador', 'funda'] },
            condicionEstetica: { type: 'string', example: 'Rayón en esquina superior derecha' },
            fotosEvidenciaBase64: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', pattern: '^data:image/jpeg;base64,' } },
            totalFotos: { type: 'integer', readOnly: true, example: 2 }
          }
        },
        ReferenciaManual: {
          type: 'object',
          required: ['calle', 'colonia'],
          properties: { calle: { type: 'string' }, colonia: { type: 'string' }, referencia: { type: 'string' } }
        },
        Geolocalizacion: {
          type: 'object',
          nullable: true,
          required: ['metodo'],
          properties: {
            metodo: { type: 'string', enum: ['gps', 'manual'] },
            latitud: { type: 'number', nullable: true },
            longitud: { type: 'number', nullable: true },
            precisionMetros: { type: 'number', nullable: true },
            timestamp: { type: 'integer', format: 'int64', nullable: true },
            distanciaDomicilioMetros: { type: 'number', nullable: true },
            alerta: { type: 'string', enum: ['ubicacion_discrepante'], nullable: true },
            notaAclaratoria: { type: 'string' },
            referenciaManual: { allOf: [{ $ref: '#/components/schemas/ReferenciaManual' }], nullable: true }
          }
        },
        PruebaFuncional: {
          type: 'object',
          nullable: true,
          required: ['confirmada', 'fecha'],
          properties: {
            confirmada: { type: 'boolean', example: true },
            observaciones: { type: 'string', example: 'Enciende y carga correctamente' },
            fecha: { type: 'integer', format: 'int64' }
          }
        },
        Movimiento: {
          type: 'object',
          required: ['idMovimiento', 'folioOrden', 'numeroSerie', 'estatusAnterior', 'estatusNuevo', 'fecha', 'idTecnico', 'pagoRecibido'],
          properties: {
            idMovimiento: { type: 'string', format: 'uuid' },
            folioOrden: { type: 'string' },
            numeroSerie: { type: 'string' },
            estatusAnterior: { $ref: '#/components/schemas/EstatusReparacion' },
            estatusNuevo: { $ref: '#/components/schemas/EstatusReparacion' },
            fecha: { type: 'integer', format: 'int64' },
            idTecnico: { type: 'string' },
            pagoRecibido: { type: 'number', minimum: 0, example: 1155 },
            pruebaFuncional: { $ref: '#/components/schemas/PruebaFuncional' },
            nota: { type: 'string' },
            origen: { type: 'string', enum: ['local', 'servidor'], default: 'local' }
          }
        },
        OrdenServicio: {
          type: 'object',
          required: ['folioOrden', 'idCliente', 'cliente', 'idTecnicoAsignado', 'tipoRecepcion', 'equipo', 'esGarantia', 'serviciosCotizados', 'costoTotal', 'anticipoPagado', 'saldoPendiente', 'estatusReparacion', 'fechaRecepcion'],
          properties: {
            folioOrden: { type: 'string', example: 'TFC-261203-1432-A7K2' },
            idCliente: { type: 'string', example: 'CLI-0007' },
            cliente: { $ref: '#/components/schemas/Cliente' },
            idTecnicoAsignado: { type: 'string', example: 'TEC-01' },
            tipoRecepcion: { type: 'string', enum: ['taller', 'domicilio'] },
            equipo: { $ref: '#/components/schemas/Equipo' },
            esGarantia: { type: 'boolean' },
            folioGarantiaOrigen: { type: 'string', nullable: true },
            serviciosCotizados: { type: 'array', minItems: 1, items: { $ref: '#/components/schemas/ServicioCotizado' } },
            costoTotal: { type: 'number', minimum: 0, example: 1650 },
            anticipoPagado: { type: 'number', minimum: 0, example: 495 },
            saldoPendiente: { type: 'number', minimum: 0, example: 1155 },
            estatusReparacion: { $ref: '#/components/schemas/EstatusReparacion' },
            geolocalizacionRecepcion: { $ref: '#/components/schemas/Geolocalizacion' },
            pruebaFuncional: { $ref: '#/components/schemas/PruebaFuncional' },
            fechaRecepcion: { type: 'integer', format: 'int64' },
            fechaEntrega: { type: 'integer', format: 'int64', nullable: true },
            fechaRegistroServidor: { type: 'integer', format: 'int64', readOnly: true },
            movimientos: { type: 'array', readOnly: true, items: { $ref: '#/components/schemas/Movimiento' } }
          }
        },
        RespuestaError: {
          type: 'object',
          required: ['error', 'statusCode', 'timestamp', 'path', 'method', 'message', 'errorCode', 'details'],
          properties: {
            error: { type: 'boolean', enum: [true], example: true },
            statusCode: { type: 'integer', example: 422 },
            timestamp: { type: 'integer', format: 'int64', example: 1764772320000 },
            path: { type: 'string', example: '/api/v1/ordenes' },
            method: { type: 'string', example: 'POST' },
            message: { type: 'string', example: 'El anticipo no alcanza el mínimo requerido.' },
            errorCode: { type: 'string', example: 'RN-05' },
            details: { type: 'array', items: {}, example: [] },
            errors: {
              type: 'object',
              description: 'Mensajes agrupados por campo; aparece en respuestas VALIDACION.',
              additionalProperties: { type: 'array', items: { type: 'string' } },
              example: { folioOrden: ['folioOrden es obligatorio.'] }
            },
            specialAlert: { type: 'boolean', description: 'Bandera opcional para errores que requieran una alerta especial en la interfaz.' }
          }
        },
        RespuestaSalud: esquemaRespuestaExitosa({
          type: 'object',
          properties: { estado: { type: 'string', example: 'ok' }, hora: { type: 'integer', format: 'int64' } }
        }, 200, 'API disponible.'),
        RespuestaOrdenCreada: esquemaRespuestaExitosa({
          type: 'object',
          properties: { folioOrden: { type: 'string' }, fechaRegistroServidor: { type: 'integer', format: 'int64' } }
        }, [200, 201], 'Orden creada exitosamente.'),
        RespuestaOrden: esquemaRespuestaExitosa({ $ref: '#/components/schemas/OrdenServicio' }, 200, 'Orden obtenida.'),
        RespuestaMovimiento: esquemaRespuestaExitosa({
          type: 'object',
          properties: { idMovimiento: { type: 'string' }, folioOrden: { type: 'string' }, estatusReparacion: { $ref: '#/components/schemas/EstatusReparacion' } }
        }, [200, 201], 'Movimiento creado exitosamente.')
      }
    }
  };
}

module.exports = crearDocumento;
