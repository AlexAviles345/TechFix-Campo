# Decisiones de interpretación

Se citan en el resto de la documentación por su ID (D-01…D-09).

La actividad deja algunos huecos. Estas son las decisiones tomadas; si el docente indica otra cosa, se cambia aquí primero y luego en el código.

| # | Hueco en la actividad | Decisión |
|---|---|---|
| D-01 | La tabla de entidades solo lista `estatusSync: pendiente / sincronizado`, pero el Integrante 2 debe manejar también `rechazado`. | `estatusSync` admite `pendiente`, `sincronizado` y `rechazado`. `rechazado` = la API respondió 4xx (dato inválido); no se reintenta y se muestra al usuario con el motivo. |
| D-02 | RN-03 no dice qué hacer si `accuracy > 50 m`. | La lectura no es válida para comparar distancias: se ofrece **reintentar** o pasar al **Plan B manual**. No se marca discrepancia con una lectura imprecisa. |
| D-03 | RN-04 fija mano de obra en $0.00 pero no menciona refacciones ni el atributo `aplicaGarantia`. | Lectura literal: en garantía, la mano de obra de **todos** los servicios es $0.00 y las refacciones se cobran normal. `aplicaGarantia` se muestra en la cotización para indicar qué servicios otorgan garantía de 30 días. **Validar con el docente**; si cambia, solo se toca `cotizador.js`. |
| D-04 | RN-06 pide "confirmación de prueba funcional" sin definir su forma. | El movimiento a `entregado` lleva `pruebaFuncional: { confirmada: true, observaciones }`. Sin eso, no se permite. |
| D-05 | ¿Se pueden saltar estatus? | No. El flujo es estrictamente `recibido → diagnostico → reparado → entregado`. |
| D-06 | Clientes nuevos capturados offline. | El cliente nuevo viaja **embebido** dentro de la orden; la API lo da de alta (upsert por `idCliente`). Así hay una sola cola. |
| D-07 | Formato de fechas y dinero. | Fechas como **epoch en milisegundos** (`Number`) en todo el sistema. Dinero en pesos con 2 decimales; los cálculos internos se hacen en **centavos enteros** para evitar errores de punto flotante. |
| D-08 | Cache First con TTL vencido **y** sin red. | Se entrega la copia vencida en lugar de fallar (en campo es preferible un catálogo viejo a ninguno). El cotizador además lee su copia en IndexedDB. |
| D-09 | `fotosEvidenciaBase64[]` | Arreglo de *data URLs* JPEG en orden fijo: `[0]` frontal, `[1]` trasera, `[2]` detalle de daño. Mínimo 1, máximo 3. |
