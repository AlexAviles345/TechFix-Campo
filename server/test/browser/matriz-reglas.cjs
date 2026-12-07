'use strict';

// Herramienta de QA opcional. Playwright y el navegador se instalan fuera del
// cliente; no se importa en la PWA, Jenkins ni las pruebas HTTP predeterminadas.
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
let api, web, browser, context, page, origen, videoDir, videoPrueba;

const escuchar = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
function cerrar(server) {
  if (!server || !server.listening) return Promise.resolve();
  return new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
}
async function caso(id, comprobar) {
  try {
    assert.equal(await page.evaluate(() => navigator.onLine), false, 'Cada caso se ejecuta offline.');
    assert.ok(api && web && !api.listening && !web.listening, 'Los servidores deben estar apagados.');
    const detalle = await comprobar();
    casos.push({ id, resultado: 'aprobado', offline: true, servidoresApagados: true, detalle });
    console.log(id + ' OK: ' + detalle);
  } catch (error) {
    casos.push({ id, resultado: 'fallo', detalle: error.message });
    throw error;
  }
}
const siguiente = () => page.getByRole('button', { name: 'Siguiente', exact: true }).click();
const campo = (id, valor) => page.locator('#' + id).fill(valor);
const progreso = () => page.locator('.recepcion__progreso').innerText();
const locales = () => page.evaluate(() => DBHelper.obtenerTodos(CONFIG.STORES.ORDENES));
async function abrirRecepcion(serie, tipo = 'taller') {
  await page.locator('a[href="#/recepcion"]').click();
  await campo('recepcion-buscar-cliente', '7771234567');
  await page.getByRole('button', { name: /7771234567/ }).click();
  await page.locator('#recepcion-tecnico').selectOption('TEC-01');
  await page.locator('input[name="recepcion-tipo"][value="' + tipo + '"]').check();
  await siguiente();
  for (const [id, valor] of Object.entries({ serie, marca: 'Prueba', modelo: 'Matriz', falla: 'No enciende', condicion: 'Sin golpes' })) {
    await campo('recepcion-' + id, valor);
  }
  await page.locator('#recepcion-tipo-equipo').selectOption('computo');
  if (serie === 'MATRIZ-10') await page.locator('.recepcion__garantia').filter({ hasText: 'TFC-GAR-10' }).waitFor();
  await siguiente();
  await page.locator('.evidencia').waitFor();
}
async function foto() {
  const permiso = page.getByRole('button', { name: 'Entendido, encender cámara', exact: true });
  if (await permiso.count()) await permiso.click();
  else await page.getByRole('button', { name: /^Encender cámara: foto/ }).click();
  await page.waitForFunction(() => {
    const video = document.querySelector('.evidencia__video');
    return video && video.srcObject && video.videoWidth === 1920 && video.videoHeight === 1080;
  });
  const antes = await page.locator('.evidencia__miniatura').count();
  await page.getByRole('button', { name: /^Capturar foto/ }).click();
  await page.waitForFunction(n => document.querySelectorAll('.evidencia__miniatura').length === n + 1, antes);
}
async function agregar(codigo) {
  if (codigo === 'MATRIZ-1500') await page.evaluate(() => VistaRecepcion.refrescarClientes());
  await campo('recepcion-buscar-servicio', codigo);
  await page.locator('.recepcion__servicio').getByRole('button', { name: 'Agregar', exact: true }).click();
}
async function confirmar(serie) {
  await siguiente();
  await page.getByRole('button', { name: 'Confirmar recepción', exact: true }).click();
  await page.waitForFunction(() => location.hash === '#/bandeja');
  const orden = (await locales()).find(o => o.equipo.numeroSerie === serie);
  assert.ok(orden);
  return orden;
}

async function ejecutar() {
  assert.ok(process.env.CHROME_PATH, 'Configura CHROME_PATH con el ejecutable de Chrome o Edge.');
  await require('../support/repositorios-memoria').inicializar();
  api = http.createServer();
  const apiUrl = 'http://127.0.0.1:' + await escuchar(api) + '/api/v1';
  const mime = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
  web = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let archivo = url.pathname.replace(/^\/TechFix-Campo\//, '');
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
  const url = 'http://127.0.0.1:' + await escuchar(web) + '/TechFix-Campo/';
  origen = new URL(url).origin;
  process.env.CORS_ORIGINS = origen;
  api.on('request', require('../../src/app')());
  // Fuente sintética de alta resolución; el flujo sigue usando getUserMedia,
  // video y canvas reales. Un fotograma YUV se repite durante la captura.
  videoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'techfix-matriz-'));
  videoPrueba = path.join(videoDir, 'camara.y4m');
  const frame = Buffer.alloc(1920 * 1080 * 3 / 2, 128);
  frame.fill(64, 0, 1920 * 1080);
  fs.writeFileSync(videoPrueba, Buffer.concat([Buffer.from('YUV4MPEG2 W1920 H1080 F10:1 Ip A1:1 C420jpeg\nFRAME\n'), frame]));
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + videoPrueba] });
  context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['geolocation'] });
  await context.addInitScript(() => {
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
  page = await context.newPage(); page.on('pageerror', error => errores.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.evaluate(() => ApiClient.hidratarCatalogosLocales().then(() => VistaRecepcion.refrescarClientes()));
  await abrirRecepcion('MATRIZ-INICIAL'); await foto(); await siguiente();
  await agregar('SRV-COMP-DIAG');
  const inicial = await confirmar('MATRIZ-INICIAL'); assert.equal(inicial.estatusSync, 'sincronizado');
  await page.evaluate(() => Promise.all([10, 31].map(dias => DBHelper.guardar(CONFIG.STORES.BITACORA, {
    idMovimiento: 'MATRIZ-GAR-' + dias, folioOrden: 'TFC-GAR-' + dias, numeroSerie: 'MATRIZ-' + dias,
    estatusNuevo: 'entregado', estatusSync: 'sincronizado', fecha: Date.now() - dias * 86400000
  }))).then(() => DBHelper.guardar(CONFIG.STORES.CATALOGO, { codigoServicio: 'MATRIZ-1500', descripcion: 'Fixture umbral exacto',
    costoManoObra: 1500, costoRefaccionBase: 0, tiempoEstimadoHoras: 1, aplicaGarantia: true })));
  await context.setOffline(true);
  await Promise.all([cerrar(api), cerrar(web)]);
  assert.equal(await page.evaluate(() => navigator.onLine), false);

  await page.evaluate(() => { window.matrizCamara = { llamadas: 0, pistas: [], codificaciones: [] }; });
  await abrirRecepcion('MATRIZ-MANUAL');
  await caso('P-01', async () => {
    await siguiente(); assert.match(await progreso(), /Evidencia/);
    assert.match(await page.locator('.recepcion__errores:visible').innerText(), /Se requiere al menos 1 fotografía/);
    return 'Sin fotos bloquea con el mensaje de RN-01.';
  });
  await caso('P-03', async () => {
    assert.equal(await page.evaluate(() => window.matrizCamara.llamadas), 0);
    assert.equal(await page.getByRole('button', { name: 'Entendido, encender cámara', exact: true }).count(), 1);
    return 'La tarjeta aparece antes de llamar a getUserMedia.';
  });
  await foto(); await foto(); await foto();
  await caso('P-02', async () => {
    assert.equal(await page.locator('.evidencia__miniatura').count(), 3);
    assert.equal(await page.locator('.evidencia__controles').getByRole('button', { name: /Capturar foto|Encender cámara/ }).count(), 0);
    return 'Con tres fotos desaparece el control de captura; repetir una foto no agrega otra.';
  });
  await caso('P-05', async () => {
    assert.equal(await page.evaluate(() => window.matrizCamara.pistas.length > 0 && window.matrizCamara.pistas.every(p => p.readyState === 'ended')), true);
    return 'Las pistas simuladas terminan. El indicador físico del sistema corresponde a T3.7.';
  });
  await caso('P-10', async () => {
    await siguiente(); assert.match(await progreso(), /Paso 4 de 5.*Cotización/);
    assert.equal(await page.locator('.ubicacion:visible').count(), 0);
    return 'En taller salta ubicación y presenta cinco pasos.';
  });
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Atr\u00e1s', exact: true }).click();
  await page.locator('input[name="recepcion-tipo"][value="domicilio"]').check();
  await siguiente(); await siguiente(); await siguiente();
  const cdp = await context.newCDPSession(page), info = await cdp.send('Target.getTargetInfo');
  await cdp.send('Browser.setPermission', { permission: { name: 'geolocation' }, setting: 'denied', origin: origen,
    browserContextId: info.targetInfo.browserContextId });
  assert.equal(await page.evaluate(() => navigator.permissions.query({ name: 'geolocation' }).then(p => p.state)), 'denied');
  await page.getByRole('button', { name: 'Registrar ubicación de la visita', exact: true }).click();
  await campo('ubicacion-calle', 'Calle de prueba 1'); await campo('ubicacion-colonia', 'Centro'); await siguiente();
  await agregar('MATRIZ-1500');
  await caso('P-13', async () => { assert.equal(await page.locator('#recepcion-anticipo').isVisible(), false); return 'Servicio fixture $1,500 exactos sin anticipo obligatorio.'; });
  const manual = await confirmar('MATRIZ-MANUAL');
  await caso('P-09', async () => {
    assert.equal(manual.estatusSync, 'pendiente'); assert.equal(manual.geolocalizacionRecepcion.metodo, 'manual');
    assert.ok(manual.geolocalizacionRecepcion.referenciaManual.calle && manual.geolocalizacionRecepcion.referenciaManual.colonia);
    return 'Permiso negado mediante CDP; Plan B calle/colonia permite guardar la orden offline.';
  });
  await caso('P-04', async () => {
    const dimensiones = await page.evaluate(fotos => Promise.all(fotos.map(src => new Promise((resolve, reject) => {
      const imagen = new Image(); imagen.onload = () => resolve([imagen.naturalWidth, imagen.naturalHeight]); imagen.onerror = reject; imagen.src = src;
    }))), manual.equipo.fotosEvidenciaBase64);
    assert.ok(manual.equipo.fotosEvidenciaBase64.every(f => f.startsWith('data:image/jpeg;base64,')));
    assert.ok(dimensiones.every(([ancho, alto]) => ancho === 800 && alto === 450));
    const codificaciones = await page.evaluate(() => window.matrizCamara.codificaciones);
    assert.equal(codificaciones.length, 3);
    assert.ok(codificaciones.every(c => c.tipo === 'image/jpeg' && c.calidad === 0.7 && c.ancho === 800 && c.alto === 450));
    return 'Cámara simulada 1920×1080; canvas JPEG calidad 0.7; tres fotos guardadas en IndexedDB a 800×450.';
  });
  await cdp.send('Browser.setPermission', { permission: { name: 'geolocation' }, setting: 'granted', origin: origen, browserContextId: info.targetInfo.browserContextId });
  await abrirRecepcion('MATRIZ-10', 'domicilio'); await foto(); await siguiente();
  await context.setGeolocation({ latitude: 18.992183, longitude: -99.238474, accuracy: 10 });
  await page.getByRole('button', { name: 'Registrar ubicación de la visita', exact: true }).click();
  await page.locator('#ubicacion-nota').waitFor(); await siguiente();
  assert.match(await progreso(), /Ubicación/); await campo('ubicacion-nota', 'Atención en entrada alternativa'); await siguiente();
  await agregar('SRV-COMP-SSD'); await agregar('SRV-TEL-BAT');
  await caso('P-15', async () => {
    assert.equal(await page.locator('#recepcion-anticipo').isVisible(), false);
    assert.match(await page.locator('.recepcion__totales').innerText(), /2,000/);
    return 'En garantía el total de refacciones es $2,000 (>1500), sin exigir anticipo.';
  });
  await caso('P-16', async () => {
    assert.equal(await page.locator('.recepcion__cotizacion input,.recepcion__totales input').count(), 0);
    return 'Tarifas y totales solo lectura; buscador y anticipo son controles de captura cuando corresponden.';
  });
  const garantia = await confirmar('MATRIZ-10'); assert.equal(garantia.estatusSync, 'pendiente');
  await caso('P-07', async () => {
    assert.equal(garantia.geolocalizacionRecepcion.alerta, 'ubicacion_discrepante');
    assert.ok(garantia.geolocalizacionRecepcion.notaAclaratoria);
    return 'GPS a más de 200 m con precisión 10 m bloqueó sin nota; guardó alerta y nota al completarla.';
  });
  await caso('P-11', async () => {
    assert.equal(garantia.esGarantia, true); assert.equal(garantia.folioGarantiaOrigen, 'TFC-GAR-10');
    assert.ok(garantia.serviciosCotizados.every(s => s.costoManoObra === 0));
    return 'Entrega de hace 10 días activa garantía, folio de origen y mano de obra cero.';
  });

  await abrirRecepcion('MATRIZ-31', 'domicilio'); await foto(); await siguiente();
  await context.setGeolocation({ latitude: 18.982683, longitude: -99.238474, accuracy: 80 });
  await page.getByRole('button', { name: 'Registrar ubicación de la visita', exact: true }).click();
  await page.getByRole('button', { name: 'Captura manual', exact: true }).waitFor();
  await caso('P-08', async () => {
    assert.equal(await page.getByRole('button', { name: 'Reintentar', exact: true }).count(), 1);
    assert.equal(await page.locator('#ubicacion-nota').count(), 0);
    return 'Precisión 80 m ofrece Reintentar/Plan B sin marcar discrepancia.';
  });
  await context.setGeolocation({ latitude: 18.982683, longitude: -99.238474, accuracy: 10 });
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await page.getByText(/A 56 m del domicilio/).waitFor(); await siguiente();
  await agregar('SRV-TEL-PANT'); await campo('recepcion-anticipo', '400'); await siguiente();
  await caso('P-14', async () => {
    assert.match(await progreso(), /Cotización/); assert.match(await page.locator('.recepcion__errores:visible').innerText(), /495/);
    return 'Total $1,650 y anticipo $400 bloqueados; mínimo $495.';
  });
  await campo('recepcion-anticipo', '495'); const sinGarantia = await confirmar('MATRIZ-31');
  assert.equal(sinGarantia.estatusSync, 'pendiente');
  await caso('P-06', async () => {
    assert.equal(sinGarantia.geolocalizacionRecepcion.alerta, null);
    assert.ok(sinGarantia.geolocalizacionRecepcion.distanciaDomicilioMetros < 200);
    return 'GPS cercano con precisión 10 m se guarda sin alerta.';
  });
  await caso('P-12', async () => { assert.equal(sinGarantia.esGarantia, false); return 'Entrega de hace 31 días no activa garantía.'; });

  await page.evaluate(folio => { location.hash = '#/orden/' + folio; }, inicial.folioOrden);
  await page.locator('.orden__estatus').waitFor();
  const recepcion = JSON.stringify([inicial.equipo, inicial.geolocalizacionRecepcion, inicial.cliente]);
  await caso('P-20', async () => {
    assert.equal(await page.locator('.orden input,.orden textarea,.orden select').count(), 0);
    assert.match(await page.locator('.orden__bloqueo').innerText(), /RN-07/);
    const codigo = await page.evaluate(folio => DBHelper.actualizarOrden(folio, { equipo: { numeroSerie: 'ALTERADA' } })
      .then(() => null, e => e.codigo), inicial.folioOrden);
    assert.equal(codigo, 'RN-07'); return 'Recepción sincronizada de solo lectura y actualizarOrden rechaza con RN-07.';
  });
  await caso('P-19', async () => {
    assert.equal(await page.getByRole('button', { name: 'Avanzar a "Reparado"', exact: true }).count(), 0);
    const valida = await page.evaluate(folio => DBHelper.obtener(CONFIG.STORES.ORDENES, folio)
      .then(o => Estatus.validarTransicion(o, 'reparado', {}).valida), inicial.folioOrden);
    assert.equal(valida, false); return 'Solo ofrece diagnóstico y el dominio rechaza recibido → reparado.';
  });
  await page.getByRole('button', { name: 'Avanzar a "En diagnóstico"', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar cambio', exact: true }).click();
  await page.getByRole('button', { name: 'Avanzar a "Reparado"', exact: true }).waitFor();
  await caso('P-21', async () => {
    const resultado = await page.evaluate(folio => Promise.all([DBHelper.obtener(CONFIG.STORES.ORDENES, folio),
      DBHelper.obtenerPorIndice(CONFIG.STORES.BITACORA, 'por_folio', folio)]), inicial.folioOrden);
    assert.equal(resultado[0].estatusSync, 'sincronizado'); assert.equal(resultado[0].estatusReparacion, 'diagnostico');
    assert.equal(JSON.stringify([resultado[0].equipo, resultado[0].geolocalizacionRecepcion, resultado[0].cliente]), recepcion);
    assert.equal(resultado[1].length, 1); assert.equal(resultado[1][0].estatusSync, 'pendiente');
    return 'Movimiento nuevo pendiente; recepción intacta y orden sincronizada con estatus operativo actualizado.';
  });
  await page.getByRole('button', { name: 'Avanzar a "Reparado"', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar cambio', exact: true }).click();
  await page.getByRole('button', { name: 'Avanzar a "Entregado"', exact: true }).click();
  await campo('orden-pago', '195'); await page.getByRole('button', { name: 'Confirmar cambio', exact: true }).click();
  await caso('P-17', async () => { assert.match(await page.locator('.orden__error').innerText(), /Falta liquidar.*155/); return 'Pago parcial bloqueado: faltan $155 de saldo.'; });
  await campo('orden-pago', '350'); await page.getByRole('button', { name: 'Confirmar cambio', exact: true }).click();
  await caso('P-18', async () => { assert.match(await page.locator('.orden__error').innerText(), /prueba funcional/); return 'Saldo liquidado sin prueba funcional confirmada bloquea la entrega.'; });
  assert.equal((await page.evaluate(folio => DBHelper.obtenerPorIndice(CONFIG.STORES.BITACORA, 'por_folio', folio), inicial.folioOrden)).length, 2);
  assert.deepEqual(errores, []); assert.equal(casos.length, 21); assert.equal(new Set(casos.map(c => c.id)).size, 21);
}

ejecutar().catch(error => { console.error(error.stack); process.exitCode = 1; }).finally(async () => {
  const revision = execFileSync('git', ['-c', 'safe.directory=' + root.split(path.sep).join('/'), 'rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const hashes = Object.fromEntries(['client/sw.js', 'client/js/domain/reglas-negocio.js'].map(archivo =>
    [archivo, createHash('sha256').update(fs.readFileSync(path.join(root, archivo))).digest('hex')]));
  const reporte = { fechaUTC: new Date().toISOString(), zonaHoraria: 'America/Mexico_City', revision, hashes,
    navegador: browser ? browser.version() : null, playwright: versionPlaywright,
    entorno: 'API Express en memoria; SW/IndexedDB/Outbox reales; servidores apagados y navegador offline tras preparar datos',
    hardware: 'Cámara simulada 1920x1080; GPS y denegación de permiso simulados; no valida indicadores físicos Android/iOS',
    aprobados: casos.filter(c => c.resultado === 'aprobado').length, totalEsperado: 21, completa: !process.exitCode && casos.length === 21,
    erroresJavaScript: errores, casos: casos.sort((a, b) => a.id.localeCompare(b.id)) };
  if (process.argv[2]) fs.writeFileSync(path.resolve(process.argv[2]), JSON.stringify(reporte, null, 2) + '\n');
  console.log('Matriz: ' + reporte.aprobados + '/21; completa=' + reporte.completa);
  setTimeout(() => process.exit(process.exitCode || 0), 5000).unref();
  await Promise.all([cerrar(web), cerrar(api)]); if (browser) await browser.close();
  if (videoPrueba) fs.unlinkSync(videoPrueba);
  if (videoDir) fs.rmdirSync(videoDir);
});
