# I2 · Práctica, diagnóstico y defensa

[Ruta de estudio](./README.md) · [Matriz](../../06-calidad/matriz-de-pruebas.md)

## 1. Leer sin modificar datos

En la consola de la PWA, estos ejemplos solo consultan IndexedDB:

```javascript
DBHelper.abrirDB().then(function (db) {
  console.log(db.name, db.version, Array.from(db.objectStoreNames));
  db.close();
}).catch(console.error);

Promise.all([
  DBHelper.obtenerTodos(CONFIG.STORES.ORDENES),
  DBHelper.obtenerPendientes()
]).then(function (resultados) {
  console.log('Órdenes:', resultados[0].length);
  console.log('Pendientes:', resultados[1].ordenes.length, 'órdenes y', resultados[1].movimientos.length, 'movimientos');
}).catch(console.error);
```

En Application → IndexedDB revisa claves e índices. Distingue la foto embebida en `equipo` de un recurso HTTP de Cache Storage. No necesitas imprimir las fotos completas en la consola para acreditar que existen.

## 2. Ensayo de atomicidad en una base local de prueba

Usa un perfil dedicado y datos de prueba. Este ejercicio cambia almacenamiento y no debe hacerse sobre las órdenes de una demostración ya preparada.

| Preparación | Acción | Resultado que debes verificar |
|---|---|---|
| Construir una orden de prueba con folio, pero cliente sin `idCliente` | Llamar `guardarOrdenNueva()` y capturar el rechazo | No queda la orden nueva ni un cliente parcial |
| Construir movimiento con UUID nuevo y folio inexistente | Llamar `registrarMovimiento()` | Rechaza y no queda el movimiento |
| Guardar un catálogo conocido en el entorno de prueba | Intentar `reemplazarTodos()` con un elemento sin clave | El catálogo anterior permanece al abortar |
| Tener una orden sincronizada de prueba | Intentar `actualizarOrden()` con un cambio | Rechazo con `codigo: 'RN-07'`; recepción intacta |

Explica la causa leyendo `ejecutar`, `abortar` y los callbacks de las operaciones. Un resultado correcto de una prueba aislada no sustituye revisar qué transacción usa cada método.

## 3. Ensayo de Outbox y bandeja

Con API/perfil de prueba, hidrata primero los datos. Activa Offline y completa una recepción desde la interfaz. Debe aparecer como pendiente, con cliente y orden guardados. Registra un avance de estatus: debe existir un movimiento pendiente y no intentarse su envío antes de la orden.

Cierra y reabre ese mismo perfil sin borrar datos. La bandeja debe recuperar los registros guardados. Al recuperar conectividad, verifica los resultados de envío y los motivos de rechazo si los hay. La condición de reintento depende de I3 y de las capacidades del navegador.

El [ejecutor de matriz](../../../server/test/browser/matriz-reglas.cjs) ya incluye reinicio completo de un navegador de escritorio con perfil persistente, sin red y con servidores apagados. Su [evidencia](../../06-calidad/evidencias/matriz-promesas-persistencia-2026-12-06.json) registra la conservación de los cuatro stores. No demuestra Background Sync con la PWA cerrada en un móvil.

## 4. Comandos y alcance

Desde `server/`:

```bash
npm run check:async
npm run test:pwa
```

La matriz de navegador se prepara y ejecuta según [las instrucciones de calidad](../../06-calidad/matriz-de-pruebas.md). Tiene almacenamiento y Outbox reales, con hardware simulado. Las pruebas de vistas de recepción/detalle usan dobles para controlar errores y carreras. Explica esa diferencia cuando presentes evidencia.

## 5. Preguntas de defensa

| Pregunta | Respuesta que debes demostrar con código |
|---|---|
| ¿Por qué resolver en `tx.oncomplete`? | Un `put` puede tener éxito y otra operación de la transacción fallar después. `ejecutar`. |
| ¿Qué hace un índice? | Permite buscar por otro campo sin recorrer todos los objetos; no crea otra copia de la entidad. Esquema y `obtenerPorIndice`. |
| ¿Por qué orden y cliente juntos? | Deben guardarse o revertirse como una unidad. `guardarOrdenNueva`. |
| ¿Por qué un movimiento es otro registro? | Conserva auditoría y un estado de envío independiente. `registrarMovimiento`. |
| ¿Dónde se decide si se puede entregar? | En `Estatus` y en la API; tu helper conserva la operación de forma transaccional. |
| ¿Todo 4xx queda pendiente? | No: 408/429 son reintentables según I3; otros rechazos definitivos se muestran y no se reenvían automáticamente. |
| ¿Qué pasa si falla IndexedDB? | El error llega a la vista; no se disfraza de guardado offline. Orden del catch en el Outbox. |
| ¿Cómo impides que una consulta vieja pinte otra pantalla? | Número de `consulta` y `desmontar()` en bandeja. |

## 6. Guion individual y ejercicio en vivo

Distribuye tus 90 segundos en esquema e índices (20), transacción multi-store y eventos (30), Outbox y estados (25), y protección/reinicio (15). En la demo conjunta muestra una recepción pendiente y su registro en `outbox_ordenes`.

Como ejercicio, señala dónde añadirías un índice futuro. Explica por qué necesitarías incrementar `DB_VERSION`, escribir una migración para bases existentes y coordinar el cambio del contrato. No borres la base para simular una migración exitosa: eso no demuestra conservación de datos.
