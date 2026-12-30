# Requisiciones de compra CO/01-01

En **Repuestos → Requisiciones de compra**, cualquier usuario activo puede completar departamento, proveedor opcional, fecha del pedido, fecha de entrega o urgencia, códigos de máquina, solicitante, observaciones y hasta 11 ítems. Cada ítem incluye descripción, cantidad, unidad y especificaciones; opcionalmente se completa desde Inventario.

**Guardar y generar Excel** descarga un `.xlsx` compatible con Excel y LibreOffice. El correo se prepara y revisa antes de enviarlo. La compra se registra al confirmar la recepción desde el historial.

La plantilla `templates/CO-01-01_requisicion_compra.xlsx` debe desplegarse junto al backend. Se basa en la primera hoja del archivo entregado, **CO/01-01, versión 03**. Conserva el logo, celdas combinadas, encabezados, tabla y espacio del responsable. Las alturas de las filas se ajustan al texto; la impresión usa A4 vertical, una página de ancho y tantas páginas de alto como sean necesarias.

El `.xls` original se convirtió una sola vez con LibreOffice. `prepare_requisition_template.py ruta/al/convertido.xlsx` reproduce la preparación: elimina datos de ejemplo, la segunda hoja, sus imágenes y metadatos de autor. La generación en el servidor utiliza únicamente la biblioteca estándar de Python; no requiere Excel ni LibreOffice instalados.

El endpoint autenticado es `POST /requisiciones-compra/archivo`. Valida campos obligatorios, cantidades positivas, máximo 11 ítems y fechas coherentes. Las entradas se escriben como texto literal, no como fórmulas; las cantidades se conservan como valores numéricos.

Verificación: `python -m unittest test_purchase_requisitions`. Se comprobó también la apertura y exportación de un documento de ejemplo en LibreOffice.
# Guardado y recepción

Los administradores ven una alerta de requisiciones pendientes de llegada, actualizada cada 30 segundos, al recuperar el foco y después de guardar o recibir una requisición. Al abrir Requisiciones, el historial de administradores muestra inicialmente solo pendientes; el filtro permite consultar también las recibidas.

Ejecutar también `migrations/009_requisition_invoices.sql` para habilitar los adjuntos. Al confirmar la recepción se puede adjuntar una factura opcional en PDF, JPG/JPEG, PNG o WEBP (máximo 10 MB). Se valida su extensión y firma binaria. El archivo se almacena en SQL Server en la misma transacción que las compras y la recepción, y puede descargarse desde el detalle de la requisición recibida. El acceso exige un usuario activo; solo los administradores pueden registrar la recepción y su adjunto. Incluir la tabla de facturas en los respaldos de la base.

Ejecutar `migrations/008_purchase_requisitions.sql` después de las migraciones 003 y 004 y reiniciar la API.

El formulario guarda primero la requisición, incluso al preparar el correo o descargar Excel. El historial permite consultar los datos originales y volver a descargar el documento. Guardar no modifica las existencias.

Un administrador confirma la llegada desde «Ver detalle», indicando proveedor activo, documento, fecha, moneda, repuesto de inventario, cantidad real y precio unitario de cada ítem. La operación registra las compras en el historial existente y cierra la requisición en una sola transacción. Las existencias incorporan esas compras automáticamente. Un bloqueo en la base impide confirmar dos veces la misma requisición.

La recepción es única y completa: no admite entregas parciales sucesivas. Las cantidades reales pueden diferir de las solicitadas. Los productos nuevos deben crearse primero en Inventario y las unidades deben coincidir. Los servicios pueden solicitarse en el documento, pero este flujo de recepción está destinado a bienes de inventario. La fecha de recepción debe ser posterior al corte de saldo inicial de los repuestos.

Las compras conservan en sus notas el número de requisición y de ítem. La requisición conserva los identificadores de compra, el administrador y los datos de recepción. Las anulaciones posteriores se gestionan en el historial de compras existente y no reabren automáticamente la requisición.

## Corrección de fechas del flujo

El detalle de cada requisición muestra su flujo: **Solicitada → Entrega prevista → Recibida**. Los administradores pueden usar **Corregir fechas del flujo** para ajustar la fecha del pedido, la entrega prevista o urgente y, si ya fue recibida, la fecha de recepción (`PUT /requisiciones-compra/{id}/flujo`). La fecha de recepción corregida se aplica también a las compras generadas en el inventario y debe ser posterior al corte de saldo inicial de esos repuestos. No permite marcar como recibida una requisición pendiente: para eso se usa «Confirmar llegada».

## Documentos de todo el proceso

Ejecutar `migrations/027_requisition_mail_documents.sql` después de la 023 y reiniciar la API. Los archivos adjuntados al enviar la requisición por correo (cotizaciones, fotos) se guardan en la misma tabla de documentos con tipo `REQUISICION`, solo después de que el servidor de correo acepta el envío; un reenvío con archivos idénticos no los duplica. Se pueden descargar desde «Ver detalle» aunque la requisición siga pendiente.

El correo de confirmación de recepción adjunta el Excel, los archivos enviados con la requisición, los documentos de recepción, los documentos de confirmación adicionales, las fotos de la solicitud de mejora vinculada y la imagen del medio de pago del proveedor. El mensaje en pantalla enumera los adjuntos enviados. Muchos servidores de correo rechazan mensajes de más de 20–25 MB.

Si la llegada se confirmó sin enviar el correo, o hay que reenviarlo, el administrador usa «Enviar confirmación de recepción por correo» en el detalle de la requisición recibida (`POST /requisiciones-compra/{id}/confirmacion`). Usa la recepción guardada con sus costos actuales y adjunta los documentos guardados de la requisición y de la recepción; no modifica la compra.

## Costos y gasto por período

El historial muestra el total de cada requisición recibida (cantidad recibida × precio unitario) y un resumen del gasto con desglose mensual. Los filtros «Recibidas desde/hasta» usan la fecha de recepción; las requisiciones pendientes no suman porque aún no tienen precio. Si hay varias monedas, se totalizan por separado.

En el detalle, los administradores pueden usar **Corregir costos** para cambiar los precios unitarios y la moneda (`PUT /requisiciones-compra/{id}/costos`). Las cantidades no cambian. Los repuestos de inventario actualizan también el costo de su compra registrada, de modo que los reportes de compras coinciden con la requisición.

## Compras menores (uso general)

El tipo **Compras menores (uso general)** sirve para productos de uso general (limpieza, oficina, EPP, ferretería menor) que no ingresan al inventario ni se vinculan a una máquina o solicitud de mejora. Cada ítem requiere descripción, proveedor, cantidad y unidad; el precio unitario estimado es opcional y se precarga en la recepción. No exige cotización adjunta. Se guarda, envía, recibe y costea con el mismo flujo; al recibirla se registra el costo sin crear existencias. El tipo `COMPRA_MENOR` no puede recibirse como repuesto de inventario. El **Material sin inventario** mantiene su regla: máquina o solicitud de mejora y cotización.

## Energía y consumibles

El tipo de requisición **Energía / consumibles** permite registrar GLP, diésel, gasolina, energía eléctrica, agua y otros consumibles que no ingresan al inventario de repuestos. Cada ítem conserva su descripción, cantidad, unidad y especificaciones; al confirmar la recepción se registra el costo sin crear existencias ni movimientos de stock.

El precio por defecto de cada consumible es el **Precio actual** de su proveedor en el catálogo (Energía y consumibles → proveedores del consumible). Al elegir el proveedor en la requisición, el **Precio unitario estimado** se llena con ese valor y puede cambiarse si el precio varió; se guarda en el ítem (`unit_price`) sin modificar el catálogo. Al confirmar la llegada, el precio unitario de la recepción se precarga con ese estimado y sigue siendo editable.

## Referencia del generador de documentos
