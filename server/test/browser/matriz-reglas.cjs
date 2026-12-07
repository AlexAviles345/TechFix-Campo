'use strict';

// Ejecutor opcional de QA: Playwright Core se instala fuera de client/.
// No se importa en la PWA, Jenkins ni las pruebas HTTP predeterminadas.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '../../..');
const paquetePlaywright = process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core';
const { chromium } = require(paquetePlaywright);
const versionPlaywright = require(paquetePlaywright + '/package.json').version;
const casos = [], errores = [];
let api, web, browser, context, page, origen, videoDir, videoPrueba, perfilDir;
let persistencia = { resultado: 'pendiente' };

// Cada paso devuelve su promesa antes de ejecutar el siguiente.
const secuencia = (...pasos) => pasos.reduce((cadena, paso) => cadena.then(paso), Promise.resolve());
const escuchar = server => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => resolve(server.address().port));
});
function cerrar(server) {
  if (!server || !server.listening) return Promise.resolve();
  return new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
}
function caso(id, comprobar) {
  return page.evaluate(() => navigator.onLine).then(enLinea => {
    assert.equal(enLinea, false, 'Cada caso se ejecuta offline.');
    assert.ok(api && web && !api.listening && !web.listening, 'Los servidores deben estar apagados.');
    return comprobar();
  }).then(detalle => {
    casos.push({ id, resultado: 'aprobado', offline: true, servidoresApagados: true, detalle });
    console.log(id + ' OK: ' + detalle);
  }).catch(error => {
    casos.push({ id, resultado: 'fallo', detalle: error.message });
    throw error;
  });
}
const siguiente = () => page.getByRole('button', { name: 'Siguiente', exact: true }).click();
const campo = (id, valor) => page.locator('#' + id).fill(valor);
const progreso = () => page.locator('.recepcion__progreso').innerText();
const locales = () => page.evaluate(() => DBHelper.obtenerTodos(CONFIG.STORES.ORDENES));
function abrirRecepcion(serie, tipo = 'taller') {
  return secuencia(
    () => page.locator('a[href="#/recepcion"]').click(),
    () => campo('recepcion-buscar-cliente', '7771234567'),
    () => page.getByRole('button', { name: /7771234567/ }).click(),
    () => page.locator('#recepcion-tecnico').selectOption('TEC-01'),
    () => page.locator('input[name="recepcion-tipo"][value="' + tipo + '"]').check(),
    siguiente,
    () => Object.entries({ serie, marca: 'Prueba', modelo: 'Matriz', falla: 'No enciende', condicion: 'Sin golpes' })
      .reduce((cadena, [id, valor]) => cadena.then(() => campo('recepcion-' + id, valor)), Promise.resolve()),
    () => page.locator('#recepcion-tipo-equipo').selectOption('computo'),
    () => serie === 'MATRIZ-10' ? page.locator('.recepcion__garantia').filter({ hasText: 'TFC-GAR-10' }).waitFor() : undefined,
    siguiente,
    () => page.locator('.evidencia').waitFor()
  );
}
function foto() {
  const permiso = page.getByRole('button', { name: 'Entendido, encender cámara', exact: true });
  return permiso.count()
    .then(cantidad => cantidad ? permiso.click() : page.getByRole('button', { name: /^Encender cámara: foto/ }).click())
    .then(() => page.waitForFunction(() => {
      const video = document.querySelector('.evidencia__video');
      return video && video.srcObject && video.videoWidth === 1920 && video.videoHeight === 1080;
    }))
    .then(() => page.locator('.evidencia__miniatura').count())
    .then(antes => page.getByRole('button', { name: /^Capturar foto/ }).click()
      .then(() => page.waitForFunction(n => document.querySelectorAll('.evidencia__miniatura').length === n + 1, antes)));
}
function agregar(codigo) {
  return secuencia(
    () => codigo === 'MATRIZ-1500' ? page.evaluate(() => VistaRecepcion.refrescarClientes()) : undefined,
    () => campo('recepcion-buscar-servicio', codigo),
    () => page.locator('.recepcion__servicio').getByRole('button', { name: 'Agregar', exact: true }).click()
  );
}
function confirmar(serie) {
  return secuencia(
    siguiente,
    () => page.getByRole('button', { name: 'Confirmar recepción', exact: true }).click(),
    () => page.waitForFunction(() => location.hash === '#/bandeja'),
    locales
  ).then(ordenes => {
    const orden = ordenes.find(o => o.equipo.numeroSerie === serie);
    assert.ok(orden);
    return orden;
  });
}

function prepararEntorno() {
  assert.ok(process.env.CHROME_PATH, 'Configura CHROME_PATH con el ejecutable de Chrome o Edge.');
  let apiUrl, url;
  return require('../support/repositorios-memoria').inicializar()
    .then(() => { api = http.createServer(); return escuchar(api); })
    .then(puerto => {
      apiUrl = 'http://127.0.0.1:' + puerto + '/api/v1';
      const mime = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
      web = http.createServer((req, res) => {
        const peticion = new URL(req.url, 'http://localhost');
        let archivo = peticion.pathname.replace(/^\/TechFix-Campo\//, '');
        if (!archivo || archivo.endsWith('/')) archivo += 'index.html';
        const ruta = path.resolve(root, 'client', archivo);
        if (!ruta.startsWith(path.join(root, 'client') + path.sep) || !fs.existsSync(ruta) || !fs.statSync(ruta).isFile()) {
          res.statusCode = 404; res.end(); return;
        }
        let contenido = fs.readFileSync(ruta);
        if (archivo === 'js/config.js') contenido = contenido.toString().replace('http://localhost:3000/api/v1', apiUrl);
        res.setHeader('Content-Type', mime[path.extname(ruta)] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-store'); res.end(contenido);
      });
      return escuchar(web);
    }).then(puerto => {
      url = 'http://127.0.0.1:' + puerto + '/TechFix-Campo/';
      origen = new URL(url).origin;
      process.env.CORS_ORIGINS = origen;
      api.on('request', require('../../src/app')());
      // Cámara sintética; el flujo usa getUserMedia, video y canvas reales.
      videoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'techfix-matriz-'));
      videoPrueba = path.join(videoDir, 'camara.y4m');
      const frame = Buffer.alloc(1920 * 1080 * 3 / 2, 128);
      frame.fill(64, 0, 1920 * 1080);
      fs.writeFileSync(videoPrueba, Buffer.concat([Buffer.from('YUV4MPEG2 W1920 H1080 F10:1 Ip A1:1 C420jpeg\nFRAME\n'), frame]));
      perfilDir = fs.mkdtempSync(path.join(os.tmpdir(), 'techfix-perfil-'));
      return chromium.launchPersistentContext(perfilDir, { executablePath: process.env.CHROME_PATH, headless: true,
        viewport: { width: 390, height: 844 }, permissions: ['geolocation'],
        args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + videoPrueba] });
    }).then(nuevoContexto => {
      context = nuevoContexto;
      browser = context.browser();
      return context.addInitScript(() => {
        window.matrizCamara = { llamadas: 0, pistas: [], codificaciones: [] };
        const codificar = HTMLCanvasElement.prototype.toDataURL;
        HTMLCanvasElement.prototype.toDataURL = function (tipo, calidad) {
          window.matrizCamara.codificaciones.push({ tipo, calidad, ancho: this.width, alto: this.height });
          return codificar.call(this, tipo, calidad);
        };
        const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = opciones => {
          window.matrizCamara.llamadas++;
          opciones.video = Object.assign({}, opciones.video, { width: { exact: 1920 }, height: { exact: 1080 } });
          return original(opciones).then(stream => { window.matrizCamara.pistas.push(...stream.getTracks()); return stream; });
        };
      });
    }).then(() => context.newPage()).then(nuevaPagina => {
      page = nuevaPagina;
      page.on('pageerror', error => errores.push(error.message));
      return page.goto(url);
    }).then(() => page.waitForFunction(() => !!navigator.serviceWorker.controller))
    .then(() => page.evaluate(() => ApiClient.hidratarCatalogosLocales().then(() => VistaRecepcion.refrescarClientes())));
}

function comprobarReinicio() {
  let antes;
  // El servicio de umbral solo era un fixture de IndexedDB: no forma parte del
  // catálogo HTTP. Se retira antes de comparar con la hidratación del arranque.
  return page.evaluate(() => DBHelper.eliminar(CONFIG.STORES.CATALOGO, 'MATRIZ-1500')
    .then(() => Promise.all(Object.values(CONFIG.STORES).map(store =>
      DBHelper.obtenerTodos(store).then(datos => ({ store, datos: datos.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) }))))))
    .then(datos => {
      antes = datos;
      assert.ok(antes.every(store => store.datos.length > 0), 'Los cuatro stores deben contener datos antes de reiniciar.');
      assert.ok(api && web && !api.listening && !web.listening);
      return context.close();
    }).then(() => {
      assert.equal(browser.isConnected(), false, 'Cerrar el contexto persistente debe terminar el navegador.');
      return chromium.launchPersistentContext(perfilDir, { executablePath: process.env.CHROME_PATH,
        headless: true, offline: true, viewport: { width: 390, height: 844 } });
    }).then(nuevoContexto => {
      context = nuevoContexto; browser = context.browser();
      return context.newPage();
    }).then(nuevaPagina => {
      page = nuevaPagina;
      page.on('pageerror', error => errores.push(error.message));
      return page.goto(origen + '/TechFix-Campo/');
    }).then(() => page.waitForFunction(() => !!navigator.serviceWorker.controller))
    .then(() => page.evaluate(() => Promise.all(Object.values(CONFIG.STORES).map(store =>
      DBHelper.obtenerTodos(store).then(datos => ({ store, datos: datos.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) }))))))
    .then(despues => {
      assert.deepEqual(despues, antes, 'Órdenes, fotos, movimientos, clientes y catálogo deben sobrevivir al cierre total.');
      return page.evaluate(() => { location.hash = '#/bandeja'; return navigator.onLine; });
    }).then(enLinea => {
      assert.equal(enLinea, false);
      const pendiente = antes.find(s => s.store === 'outbox_ordenes').datos.find(o => o.estatusSync === 'pendiente');
      assert.ok(pendiente);
      return page.getByRole('link', { name: pendiente.folioOrden, exact: true }).waitFor();
    }).then(() => {
      assert.deepEqual(errores, []);
      persistencia = { resultado: 'aprobado', cierreTotalNavegador: true, mismoPerfil: true, offline: true,
        servidoresApagados: true, stores: antes.map(s => ({ store: s.store, registros: s.datos.length })),
        detalle: 'Los cuatro stores conservan todos sus registros, fotos y folios; la PWA y su bandeja abren sin conexión después de reiniciar el navegador.' };
      console.log('Persistencia OK: cierre total y reapertura offline con el mismo perfil.');
    }).catch(error => {
      persistencia = { resultado: 'fallo', detalle: error.message };
      throw error;
    });
}

function ejecutar() {
  let inicial, manual, garantia, sinGarantia, cdp, info, recepcion;
  return secuencia(
    prepararEntorno,
    () => abrirRecepcion('MATRIZ-INICIAL'), foto, siguiente,
    () => agregar('SRV-COMP-DIAG'),
    () => confirmar('MATRIZ-INICIAL').then(orden => {
      inicial = orden; assert.equal(inicial.estatusSync, 'sincronizado');
    }),
    () => page.evaluate(() => Promise.all([10, 31].map(dias => DBHelper.guardar(CONFIG.STORES.BITACORA, {
      idMovimiento: 'MATRIZ-GAR-' + dias, folioOrden: 'TFC-GAR-' + dias, numeroSerie: 'MATRIZ-' + dias,
      estatusNuevo: 'entregado', estatusSync: 'sincronizado', fecha: Date.now() - dias * 86400000
    }))).then(() => DBHelper.guardar(CONFIG.STORES.CATALOGO, { codigoServicio: 'MATRIZ-1500', descripcion: 'Fixture umbral exacto',
      costoManoObra: 1500, costoRefaccionBase: 0, tiempoEstimadoHoras: 1, aplicaGarantia: true }))),
    () => context.setOffline(true),
    () => Promise.all([cerrar(api), cerrar(web)]),
    () => page.evaluate(() => navigator.onLine).then(enLinea => assert.equal(enLinea, false)),
    () => page.evaluate(() => { window.matrizCamara = { llamadas: 0, pistas: [], codificaciones: [] }; }),
    () => abrirRecepcion('MATRIZ-MANUAL'),
    () => caso('P-01', () => secuencia(
      siguiente,
      () => progreso().then(texto => assert.match(texto, /Evidencia/)),
      () => page.locator('.recepcion__errores:visible').innerText().then(texto => assert.match(texto, /Se requiere al menos 1 fotografía/)),
      () => 'Sin fotos bloquea con el mensaje de RN-01.'
    )),
    () => caso('P-03', () => Promise.all([
      page.evaluate(() => window.matrizCamara.llamadas),
      page.getByRole('button', { name: 'Entendido, encender cámara', exact: true }).count()
    ]).then(([llamadas, tarjetas]) => {
      assert.equal(llamadas, 0); assert.equal(tarjetas, 1);
      return 'La tarjeta aparece antes de llamar a getUserMedia.';
    })),
    foto, foto, foto,
    () => caso('P-02', () => Promise.all([
      page.locator('.evidencia__miniatura').count(),
      page.locator('.evidencia__controles').getByRole('button', { name: /Capturar foto|Encender cámara/ }).count()
    ]).then(([fotos, controles]) => {
      assert.equal(fotos, 3); assert.equal(controles, 0);
      return 'Con tres fotos desaparece el control de captura; repetir una foto no agrega otra.';
    })),
    () => caso('P-05', () => page.evaluate(() => window.matrizCamara.pistas.length > 0 && window.matrizCamara.pistas.every(p => p.readyState === 'ended'))
      .then(apagada => {
        assert.equal(apagada, true);
        return 'Las pistas simuladas terminan. El indicador físico del sistema corresponde a T3.7.';
      })),
    () => caso('P-10', () => secuencia(
      siguiente,
      () => progreso().then(texto => assert.match(texto, /Paso 4 de 5.*Cotización/)),
      () => page.locator('.ubicacion:visible').count().then(cantidad => assert.equal(cantidad, 0)),
      () => 'En taller salta ubicación y presenta cinco pasos.'
    )),
    () => [1, 2, 3].reduce(cadena => cadena.then(() => page.getByRole('button', { name: 'Atrás', exact: true }).click()), Promise.resolve()),
    () => page.locator('input[name="recepcion-tipo"][value="domicilio"]').check(),
    siguiente, siguiente, siguiente,
    () => context.newCDPSession(page).then(sesion => { cdp = sesion; return cdp.send('Target.getTargetInfo'); }),
    datos => {
      info = datos;
      return cdp.send('Browser.setPermission', { permission: { name: 'geolocation' }, setting: 'denied', origin: origen,
        browserContextId: info.targetInfo.browserContextId });
    },
    () => page.evaluate(() => navigator.permissions.query({ name: 'geolocation' }).then(p => p.state))
      .then(estado => assert.equal(estado, 'denied')),
    () => page.getByRole('button', { name: 'Registrar ubicación de la visita', exact: true }).click(),
    () => campo('ubicacion-calle', 'Calle de prueba 1'),
    () => campo('ubicacion-colonia', 'Centro'), siguiente,
    () => agregar('MATRIZ-1500'),
    () => caso('P-13', () => page.locator('#recepcion-anticipo').isVisible().then(visible => {
      assert.equal(visible, false); return 'Servicio fixture $1,500 exactos sin anticipo obligatorio.';
    })),
    () => confirmar('MATRIZ-MANUAL').then(orden => { manual = orden; }),
    () => caso('P-09', () => {
      assert.equal(manual.estatusSync, 'pendiente'); assert.equal(manual.geolocalizacionRecepcion.metodo, 'manual');
      assert.ok(manual.geolocalizacionRecepcion.referenciaManual.calle && manual.geolocalizacionRecepcion.referenciaManual.colonia);
      return 'Permiso negado mediante CDP; Plan B calle/colonia permite guardar la orden offline.';
    }),
    () => caso('P-04', () => page.evaluate(fotos => Promise.all(fotos.map(src => new Promise((resolve, reject) => {
      const imagen = new Image(); imagen.onload = () => resolve([imagen.naturalWidth, imagen.naturalHeight]); imagen.onerror = reject; imagen.src = src;
    }))), manual.equipo.fotosEvidenciaBase64).then(dimensiones => {
      assert.ok(manual.equipo.fotosEvidenciaBase64.every(f => f.startsWith('data:image/jpeg;base64,')));
      assert.ok(dimensiones.every(([ancho, alto]) => ancho === 800 && alto === 450));
      return page.evaluate(() => window.matrizCamara.codificaciones);
    }).then(codificaciones => {
      assert.equal(codificaciones.length, 3);
      assert.ok(codificaciones.every(c => c.tipo === 'image/jpeg' && c.calidad === 0.7 && c.ancho === 800 && c.alto === 450));
      return 'Cámara simulada 1920×1080; canvas JPEG calidad 0.7; tres fotos guardadas en IndexedDB a 800×450.';
    })),
    () => cdp.send('Browser.setPermission', { permission: { name: 'geolocation' }, setting: 'granted', origin: origen, browserContextId: info.targetInfo.browserContextId }),
    () => abrirRecepcion('MATRIZ-10', 'domicilio'), foto, siguiente,
    () => context.setGeolocation({ latitude: 18.992183, longitude: -99.238474, accuracy: 10 }),
    () => page.getByRole('button', { name: 'Registrar ubicación de la visita', exact: true }).click(),
    () => page.locator('#ubicacion-nota').waitFor(), siguiente,
    () => progreso().then(texto => assert.match(texto, /Ubicación/)),
    () => campo('ubicacion-nota', 'Atención en entrada alternativa'), siguiente,
    () => agregar('SRV-COMP-SSD'), () => agregar('SRV-TEL-BAT'),
    () => caso('P-15', () => Promise.all([
      page.locator('#recepcion-anticipo').isVisible(), page.locator('.recepcion__totales').innerText()
    ]).then(([visible, texto]) => {
      assert.equal(visible, false); assert.match(texto, /2,000/);
      return 'En garantía el total de refacciones es $2,000 (>1500), sin exigir anticipo.';
    })),
    () => caso('P-16', () => page.locator('.recepcion__cotizacion input,.recepcion__totales input').count().then(cantidad => {
      assert.equal(cantidad, 0);
      return 'Tarifas y totales solo lectura; buscador y anticipo son controles de captura cuando corresponden.';
    })),
    () => confirmar('MATRIZ-10').then(orden => { garantia = orden; assert.equal(garantia.estatusSync, 'pendiente'); }),
    () => caso('P-07', () => {
      assert.equal(garantia.geolocalizacionRecepcion.alerta, 'ubicacion_discrepante');
      assert.ok(garantia.geolocalizacionRecepcion.notaAclaratoria);
      return 'GPS a más de 200 m con precisión 10 m bloqueó sin nota; guardó alerta y nota al completarla.';
    }),
    () => caso('P-11', () => {
      assert.equal(garantia.esGarantia, true); assert.equal(garantia.folioGarantiaOrigen, 'TFC-GAR-10');
      assert.ok(garantia.serviciosCotizados.every(s => s.costoManoObra === 0));
      return 'Entrega de hace 10 días activa garantía, folio de origen y mano de obra cero.';
    }),
    () => abrirRecepcion('MATRIZ-31', 'domicilio'), foto, siguiente,
    () => context.setGeolocation({ latitude: 18.982683, longitude: -99.238474, accuracy: 80 }),
    () => page.getByRole('button', { name: 'Registrar ubicación de la visita', exact: true }).click(),
    () => page.getByRole('button', { name: 'Captura manual', exact: true }).waitFor(),
    () => caso('P-08', () => Promise.all([
      page.getByRole('button', { name: 'Reintentar', exact: true }).count(), page.locator('#ubicacion-nota').count()
    ]).then(([reintentos, notas]) => {
      assert.equal(reintentos, 1); assert.equal(notas, 0);
      return 'Precisión 80 m ofrece Reintentar/Plan B sin marcar discrepancia.';
    })),
    () => context.setGeolocation({ latitude: 18.982683, longitude: -99.238474, accuracy: 10 }),
    () => page.getByRole('button', { name: 'Reintentar', exact: true }).click(),
    () => page.getByText(/A 56 m del domicilio/).waitFor(), siguiente,
    () => agregar('SRV-TEL-PANT'), () => campo('recepcion-anticipo', '400'), siguiente,
    () => caso('P-14', () => Promise.all([progreso(), page.locator('.recepcion__errores:visible').innerText()]).then(([paso, texto]) => {
      assert.match(paso, /Cotización/); assert.match(texto, /495/);
      return 'Total $1,650 y anticipo $400 bloqueados; mínimo $495.';
    })),
    () => campo('recepcion-anticipo', '495'),
    () => confirmar('MATRIZ-31').then(orden => { sinGarantia = orden; assert.equal(sinGarantia.estatusSync, 'pendiente'); }),
    () => caso('P-06', () => {
      assert.equal(sinGarantia.geolocalizacionRecepcion.alerta, null);
      assert.ok(sinGarantia.geolocalizacionRecepcion.distanciaDomicilioMetros < 200);
      return 'GPS cercano con precisión 10 m se guarda sin alerta.';
    }),
    () => caso('P-12', () => { assert.equal(sinGarantia.esGarantia, false); return 'Entrega de hace 31 días no activa garantía.'; }),
    () => page.evaluate(folio => { location.hash = '#/orden/' + folio; }, inicial.folioOrden),
    () => page.locator('.orden__estatus').waitFor(),
    () => { recepcion = JSON.stringify([inicial.equipo, inicial.geolocalizacionRecepcion, inicial.cliente]); },
    () => caso('P-20', () => Promise.all([
      page.locator('.orden input,.orden textarea,.orden select').count(), page.locator('.orden__bloqueo').innerText(),
      page.evaluate(folio => DBHelper.actualizarOrden(folio, { equipo: { numeroSerie: 'ALTERADA' } })
        .then(() => null, e => e.codigo), inicial.folioOrden)
    ]).then(([controles, texto, codigo]) => {
      assert.equal(controles, 0); assert.match(texto, /RN-07/); assert.equal(codigo, 'RN-07');
      return 'Recepción sincronizada de solo lectura y actualizarOrden rechaza con RN-07.';
    })),
    () => caso('P-19', () => Promise.all([
      page.getByRole('button', { name: 'Avanzar a "Reparado"', exact: true }).count(),
      page.evaluate(folio => DBHelper.obtener(CONFIG.STORES.ORDENES, folio)
        .then(o => Estatus.validarTransicion(o, 'reparado', {}).valida), inicial.folioOrden)
    ]).then(([controles, valida]) => {
      assert.equal(controles, 0); assert.equal(valida, false);
      return 'Solo ofrece diagnóstico y el dominio rechaza recibido → reparado.';
    })),
    () => page.getByRole('button', { name: 'Avanzar a "En diagnóstico"', exact: true }).click(),
    () => page.getByRole('button', { name: 'Confirmar cambio', exact: true }).click(),
    () => page.getByRole('button', { name: 'Avanzar a "Reparado"', exact: true }).waitFor(),
    () => caso('P-21', () => page.evaluate(folio => Promise.all([DBHelper.obtener(CONFIG.STORES.ORDENES, folio),
      DBHelper.obtenerPorIndice(CONFIG.STORES.BITACORA, 'por_folio', folio)]), inicial.folioOrden).then(resultado => {
      assert.equal(resultado[0].estatusSync, 'sincronizado'); assert.equal(resultado[0].estatusReparacion, 'diagnostico');
      assert.equal(JSON.stringify([resultado[0].equipo, resultado[0].geolocalizacionRecepcion, resultado[0].cliente]), recepcion);
      assert.equal(resultado[1].length, 1); assert.equal(resultado[1][0].estatusSync, 'pendiente');
      return 'Movimiento nuevo pendiente; recepción intacta y orden sincronizada con estatus operativo actualizado.';
    })),
    () => page.getByRole('button', { name: 'Avanzar a "Reparado"', exact: true }).click(),
    () => page.getByRole('button', { name: 'Confirmar cambio', exact: true }).click(),
    () => page.getByRole('button', { name: 'Avanzar a "Entregado"', exact: true }).click(),
    () => campo('orden-pago', '195'),
    () => page.getByRole('button', { name: 'Confirmar cambio', exact: true }).click(),
    () => caso('P-17', () => page.locator('.orden__error').innerText().then(texto => {
      assert.match(texto, /Falta liquidar.*155/); return 'Pago parcial bloqueado: faltan $155 de saldo.';
    })),
    () => campo('orden-pago', '350'),
    () => page.getByRole('button', { name: 'Confirmar cambio', exact: true }).click(),
    () => caso('P-18', () => page.locator('.orden__error').innerText().then(texto => {
      assert.match(texto, /prueba funcional/); return 'Saldo liquidado sin prueba funcional confirmada bloquea la entrega.';
    })),
    () => page.evaluate(folio => DBHelper.obtenerPorIndice(CONFIG.STORES.BITACORA, 'por_folio', folio), inicial.folioOrden)
      .then(movimientos => assert.equal(movimientos.length, 2)),
    () => { assert.deepEqual(errores, []); assert.equal(casos.length, 21); assert.equal(new Set(casos.map(c => c.id)).size, 21); },
    comprobarReinicio
  );
}

Promise.resolve().then(ejecutar).catch(error => { console.error(error.stack); process.exitCode = 1; }).finally(() => {
  const revision = execFileSync('git', ['-c', 'safe.directory=' + root.split(path.sep).join('/'), 'rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const hashes = Object.fromEntries(['client/sw.js', 'client/js/domain/reglas-negocio.js', 'client/js/domain/orden.js', 'client/js/ui/vista-recepcion.js'].map(archivo =>
    [archivo, createHash('sha256').update(fs.readFileSync(path.join(root, archivo))).digest('hex')]));
  const reporte = { fechaUTC: new Date().toISOString(), zonaHoraria: 'America/Mexico_City', revision, hashes,
    navegador: browser ? browser.version() : null, playwright: versionPlaywright,
    entorno: 'API Express en memoria; SW/IndexedDB/Outbox reales; servidores apagados y navegador offline tras preparar datos',
    hardware: 'Cámara simulada 1920x1080; GPS y denegación de permiso simulados; no valida indicadores físicos Android/iOS',
    aprobados: casos.filter(c => c.resultado === 'aprobado').length, totalEsperado: 21, completa: !process.exitCode && casos.length === 21,
    erroresJavaScript: errores, persistencia, casos: casos.sort((a, b) => a.id.localeCompare(b.id)) };
  if (process.argv[2]) fs.writeFileSync(path.resolve(process.argv[2]), JSON.stringify(reporte, null, 2) + '\n');
  console.log('Matriz: ' + reporte.aprobados + '/21; completa=' + reporte.completa);
  return Promise.all([cerrar(web), cerrar(api)])
    .then(() => context ? context.close() : undefined)
    .finally(() => {
      if (videoPrueba) fs.unlinkSync(videoPrueba);
      if (videoDir) fs.rmdirSync(videoDir);
      // Solo se elimina el perfil temporal que este ejecutor creó.
      if (perfilDir) {
        const perfil = path.resolve(perfilDir), temporal = path.resolve(os.tmpdir()) + path.sep;
        assert.ok(perfil.startsWith(temporal) && path.basename(perfil).startsWith('techfix-perfil-'));
        return fs.promises.rm(perfil, { recursive: true, force: true })
          .catch(error => {
            if (error.code !== 'EPERM' && error.code !== 'EACCES') throw error;
            console.warn('El sistema conserva el perfil temporal de QA por permisos de archivos: ' + perfil);
          });
      }
    });
}).catch(error => { console.error(error.stack); process.exitCode = 1; });
