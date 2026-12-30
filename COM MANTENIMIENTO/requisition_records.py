"""Requisiciones persistentes y recepcion transaccional en el libro de compras."""
from contextlib import closing
from datetime import date
from decimal import Decimal
import json
import base64
import binascii
from urllib.parse import quote
from typing import Literal

import pyodbc
from fastapi import Depends, HTTPException, Response
from pydantic import BaseModel, Field, ValidationError, model_validator
from purchase_requisitions import TextModel, RequisitionWrite, generate_requisition, machine_locations
from requisition_mail import MailAttachment, MailContent, RequisitionMail, requisition_documents, send_requisition


class RequisitionEdit(TextModel):
    original: RequisitionWrite
    requisition: RequisitionWrite


class FlowDatesWrite(BaseModel):
    """Correccion administrativa de las fechas del flujo pedido -> entrega -> recepcion."""
    requested_on: date
    delivery_on: date | None = None
    urgent: bool = False
    received_on: date | None = None


class CostItemWrite(BaseModel):
    unit_cost: Decimal = Field(ge=0, max_digits=18, decimal_places=4)


class CostsWrite(BaseModel):
    """Correccion administrativa de precios unitarios de una requisicion recibida."""
    currency: str = Field(default='USD', pattern=r'^[A-Z]{3}$')
    items: list[CostItemWrite] = Field(min_length=1, max_length=11)


class ReceivedItem(TextModel):
    item_type: Literal['MATERIAL', 'MATERIAL_LIBRE', 'SERVICIO', 'CONSUMIBLE', 'COMPRA_MENOR'] = 'MATERIAL'
    spare_part_id: int | None = Field(default=None, gt=0)
    quantity: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    unit_cost: Decimal = Field(ge=0, max_digits=18, decimal_places=4)

    @model_validator(mode='after')
    def stock_reference(self):
        if self.item_type == 'MATERIAL' and self.spare_part_id is None:
            raise ValueError('Selecciona un repuesto para el material o clasifica el item como servicio o consumible')
        if self.item_type != 'MATERIAL' and self.spare_part_id is not None:
            raise ValueError('Un servicio o consumible no debe vincularse a un repuesto')
        return self


class InvoiceWrite(TextModel):
    filename: str = Field(min_length=1, max_length=180, pattern=r'^[^/\\\x00-\x1f\x7f]+$')
    content_base64: str = Field(min_length=1, max_length=13981016)

    def decoded(self):
        try:
            content = base64.b64decode(self.content_base64, validate=True)
        except (ValueError, binascii.Error):
            raise ValueError('El archivo de factura no es valido')
        if not content or len(content) > 10 * 1024 * 1024:
            raise ValueError('La factura debe tener como maximo 10 MB')
        extension = self.filename.rsplit('.', 1)[-1].lower()
        if extension == 'pdf' and content.startswith(b'%PDF-'):
            return content, 'application/pdf'
        if extension in ('jpg', 'jpeg') and content.startswith(b'\xff\xd8\xff'):
            return content, 'image/jpeg'
        if extension == 'png' and content.startswith(b'\x89PNG\r\n\x1a\n'):
            return content, 'image/png'
        if extension == 'webp' and content.startswith(b'RIFF') and content[8:12] == b'WEBP':
            return content, 'image/webp'
        raise ValueError('Adjunta un PDF o una imagen JPG, PNG o WEBP con formato valido')

    @model_validator(mode='after')
    def validate_file(self):
        self.decoded()
        return self


class ConfirmationMailContent(MailContent):
    attachments: list[MailAttachment] = Field(default_factory=list, max_length=10)

    @model_validator(mode='after')
    def attachment_total(self):
        if sum(len(item.decoded()) for item in self.attachments) > 15 * 1024 * 1024:
            raise ValueError('Los archivos adjuntos no pueden superar 15 MB en total')
        return self


class ReceiptWrite(TextModel):
    confirmation: ConfirmationMailContent | None = None
    invoice: InvoiceWrite | None = None
    invoices: list[InvoiceWrite] = Field(default_factory=list, max_length=10)
    supplier_id: int = Field(gt=0)
    purchased_on: date
    document_number: str = Field(min_length=1, max_length=100)
    currency: str = Field(default='USD', pattern=r'^[A-Z]{3}$')
    items: list[ReceivedItem] = Field(min_length=1, max_length=11)

    @model_validator(mode='after')
    def valid_date(self):
        if self.purchased_on > date.today():
            raise ValueError('La fecha de recepcion no puede ser futura')
        return self

    @model_validator(mode='after')
    def valid_invoices(self):
        invoices = self.invoices or ([self.invoice] if self.invoice else [])
        if sum(len(item.decoded()[0]) for item in invoices) > 15 * 1024 * 1024:
            raise ValueError('Los documentos de recepción no pueden superar 15 MB en total')
        return self

    def all_invoices(self):
        return self.invoices or ([self.invoice] if self.invoice else [])


def receipt_summary(record_id, requisition, purchased_on, document_number, currency, items):
    """Resumen de la recepción que se añade al cuerpo del correo de confirmación."""
    summary = (f'\n\nRecepción de requisición #{record_id}\n'
               f'Fecha: {purchased_on} · Documento: {document_number}\n')
    return summary + '\n'.join(
        f'{requisition.items[index].description}: {quantity} {requisition.items[index].unit} × {unit_cost} {currency}'
        for index, (quantity, unit_cost) in enumerate(items))


def receipt_documents(connect, requisition_id):
    """Facturas y documentos guardados al confirmar la llegada."""
    with closing(connect()) as connection:
        rows = connection.cursor().execute("""SELECT Filename, MediaType, Content FROM dbo.PurchaseRequisitionInvoices
            WHERE RequisitionId=? AND DocumentKind='RECEPCION' ORDER BY InvoiceId""", requisition_id).fetchall()
    return [(row[0], row[1], bytes(row[2])) for row in rows]


def register_requisition_records(app, connect, active_user, admin_user):
    def validate_consumables(cursor, requisition):
        consumables = [item for item in requisition.items if item.item_type == 'CONSUMIBLE']
        if any(item.consumable_id is None for item in consumables):
            raise HTTPException(422, 'Selecciona un consumible del catálogo')
        if any(item.supplier_id is None for item in consumables):
            raise HTTPException(422, 'Selecciona un proveedor asociado al consumible')
        ids = [item.consumable_id for item in consumables]
        if not ids:
            return
        placeholders = ','.join('?' for _ in ids)
        found = cursor.execute(
            f'SELECT ConsumableId FROM dbo.Consumables WHERE Active=1 AND ConsumableId IN ({placeholders})', *ids
        ).fetchall()
        if len(found) != len(set(ids)):
            raise HTTPException(422, 'Selecciona únicamente consumibles activos del catálogo')
        for item in consumables:
            relation = cursor.execute(
                '''SELECT 1 FROM dbo.ConsumableSuppliers cs
                   INNER JOIN dbo.Consumables c ON c.ConsumableId=cs.ConsumableId AND c.Active=1
                   INNER JOIN dbo.Suppliers s ON s.SupplierId=cs.SupplierId AND s.Active=1
                   WHERE cs.ConsumableId=? AND cs.SupplierId=?''', item.consumable_id, item.supplier_id
            ).fetchone()
            if relation is None:
                raise HTTPException(422, 'Selecciona un proveedor asociado al consumible')

    def validate_service_suppliers(cursor, requisition):
        service_items = [item for item in requisition.items if item.item_type == 'SERVICIO']
        if any(item.supplier_id is None for item in service_items):
            raise HTTPException(422, 'Selecciona un proveedor para cada servicio')
        supplier_ids = {item.supplier_id for item in service_items}
        if not supplier_ids:
            return
        placeholders = ','.join('?' for _ in supplier_ids)
        found = cursor.execute(
            f'SELECT SupplierId FROM dbo.Suppliers WHERE Active=1 AND SupplierId IN ({placeholders})',
            *supplier_ids
        ).fetchall()
        if len(found) != len(supplier_ids):
            raise HTTPException(422, 'Selecciona únicamente proveedores activos para los servicios')

    def transact(operation):
        try:
            with closing(connect()) as connection:
                try:
                    result = operation(connection.cursor())
                    connection.commit()
                    return result
                except Exception:
                    connection.rollback()
                    raise
        except (pyodbc.Error, RuntimeError):
            raise HTTPException(503, 'No se pudo completar la recepcion. Verifica la conexion y ejecuta las migraciones 008, 009 y 023 antes de reintentar.')

    def get_record(cursor, record_id, lock=False):
        row = cursor.execute('SELECT Payload, ReceivedAt, Receipt FROM dbo.PurchaseRequisitions '
                             + ('WITH (UPDLOCK, HOLDLOCK) ' if lock else '')
                             + 'WHERE RequisitionId=?', record_id).fetchone()
        if not row:
            raise HTTPException(404, 'Requisicion no encontrada')
        return row

    @app.post('/requisiciones-compra', status_code=201)
    def create(data: RequisitionWrite, user: int = Depends(active_user)):
        def operation(cursor):
            validate_consumables(cursor, data)
            validate_service_suppliers(cursor, data)
            row = cursor.execute('''SET NOCOUNT ON; INSERT INTO dbo.PurchaseRequisitions
                (Payload,CreatedBy) VALUES (?,?); SELECT CAST(SCOPE_IDENTITY() AS int);''',
                data.model_dump_json(), user).fetchone()
            return {'id': row[0], 'status': 'PENDIENTE'}
        return transact(operation)

    @app.put('/requisiciones-compra/{record_id}')
    def edit(record_id: int, data: RequisitionEdit, user: int = Depends(admin_user)):
        def operation(cursor):
            row = get_record(cursor, record_id, lock=True)
            original = RequisitionWrite.model_validate_json(row[0])
            if original != data.original:
                raise HTTPException(409, 'La requisicion cambio desde que la abriste. Actualiza el historial y vuelve a editar.')
            receipt = json.loads(row[2]) if row[2] else None
            validate_consumables(cursor, data.requisition)
            validate_service_suppliers(cursor, data.requisition)
            if receipt is not None:
                # Conserva la correspondencia entre los items recibidos y sus compras.
                receipt.setdefault('requisition_at_receipt', original.model_dump(mode='json'))
            cursor.execute('UPDATE dbo.PurchaseRequisitions SET Payload=?,Receipt=? WHERE RequisitionId=?',
                           data.requisition.model_dump_json(), json.dumps(receipt) if receipt is not None else None, record_id)
            return {'id': record_id, 'status': 'RECIBIDA' if row[1] else 'PENDIENTE'}
        return transact(operation)

    @app.put('/requisiciones-compra/{record_id}/flujo')
    def update_flow_dates(record_id: int, data: FlowDatesWrite, user: int = Depends(admin_user)):
        def operation(cursor):
            row = get_record(cursor, record_id, lock=True)
            try:
                requisition = RequisitionWrite.model_validate(
                    RequisitionWrite.model_validate_json(row[0]).model_dump()
                    | dict(requested_on=data.requested_on, delivery_on=None if data.urgent else data.delivery_on, urgent=data.urgent))
            except ValidationError as exc:
                raise HTTPException(422, exc.errors()[0]['msg'].removeprefix('Value error, '))
            receipt = json.loads(row[2]) if row[2] else None
            if row[1] is None:
                if data.received_on is not None:
                    raise HTTPException(422, 'La requisicion esta pendiente: registra la llegada con «Confirmar llegada»')
            else:
                if data.received_on is None:
                    raise HTTPException(422, 'Una requisicion recibida requiere la fecha de recepcion')
                if data.received_on < data.requested_on:
                    raise HTTPException(422, 'La recepcion no puede ser anterior al pedido')
                purchase_ids = sorted({int(value) for value in (receipt or {}).get('purchase_ids', []) if value})
                if purchase_ids:
                    placeholders = ','.join('?' for _ in purchase_ids)
                    cutoffs = cursor.execute(f'''SELECT MAX(b.CutoffDate) FROM dbo.SparePartPurchases p WITH (UPDLOCK, HOLDLOCK)
                        JOIN dbo.SparePartOpeningBalances b ON b.SparePartId=p.SparePartId
                        WHERE p.SparePartPurchaseId IN ({placeholders})''', *purchase_ids).fetchone()
                    if cutoffs and cutoffs[0] and data.received_on <= cutoffs[0]:
                        raise HTTPException(422, f'La recepcion debe ser posterior al corte del saldo inicial ({cutoffs[0]}) de los repuestos comprados')
                    cursor.execute(f'UPDATE dbo.SparePartPurchases SET PurchasedOn=? WHERE SparePartPurchaseId IN ({placeholders})',
                                   data.received_on, *purchase_ids)
                receipt = (receipt or {}) | {'purchased_on': data.received_on.isoformat()}
            cursor.execute('UPDATE dbo.PurchaseRequisitions SET Payload=?,Receipt=? WHERE RequisitionId=?',
                           requisition.model_dump_json(), json.dumps(receipt) if receipt is not None else None, record_id)
            return {'id': record_id, 'status': 'RECIBIDA' if row[1] else 'PENDIENTE'}
        return transact(operation)

    @app.put('/requisiciones-compra/{record_id}/costos')
    def update_costs(record_id: int, data: CostsWrite, user: int = Depends(admin_user)):
        def operation(cursor):
            row = get_record(cursor, record_id, lock=True)
            if row[1] is None or not row[2]:
                raise HTTPException(409, 'Solo se pueden corregir costos de una requisicion recibida')
            receipt = json.loads(row[2])
            items = receipt.get('items') or []
            if len(data.items) != len(items):
                raise HTTPException(422, 'Indica el precio unitario de todos los items recibidos')
            purchase_ids = receipt.get('purchase_ids') or []
            for index, (item, cost) in enumerate(zip(items, data.items)):
                item['unit_cost'] = str(cost.unit_cost)
                purchase_id = purchase_ids[index] if index < len(purchase_ids) else None
                if purchase_id:
                    # La compra de inventario conserva el mismo costo que la recepcion.
                    cursor.execute('UPDATE dbo.SparePartPurchases SET UnitCost=?, Currency=? WHERE SparePartPurchaseId=?',
                                   cost.unit_cost, data.currency, int(purchase_id))
            receipt['currency'] = data.currency
            cursor.execute('UPDATE dbo.PurchaseRequisitions SET Receipt=? WHERE RequisitionId=?', json.dumps(receipt), record_id)
            return {'id': record_id, 'receipt': receipt}
        return transact(operation)

    @app.get('/requisiciones-compra')
    def listing(user: int = Depends(active_user)):
        def operation(cursor):
            rows = cursor.execute('''SELECT RequisitionId,Payload,CreatedAt,ReceivedAt,ReceivedBy,Receipt
                FROM dbo.PurchaseRequisitions ORDER BY RequisitionId DESC''').fetchall()
            return [dict(id=r[0], requisition=json.loads(r[1]), created_at=r[2],
                         status='RECIBIDA' if r[3] else 'PENDIENTE', received_at=r[3], received_by=r[4],
                         receipt=json.loads(r[5]) if r[5] else None) for r in rows]
        return transact(operation)

    @app.delete('/requisiciones-compra/{record_id}')
    def delete(record_id: int, user: int = Depends(admin_user)):
        def operation(cursor):
            row = get_record(cursor, record_id, lock=True)
            receipt = json.loads(row[2]) if row[2] else None
            purchase_ids = sorted({int(value) for value in (receipt or {}).get('purchase_ids', []) if value})
            if purchase_ids:
                placeholders = ','.join('?' for _ in purchase_ids)
                cursor.execute(f'DELETE FROM dbo.SparePartPurchases WHERE SparePartPurchaseId IN ({placeholders})', *purchase_ids)
            cursor.execute('DELETE FROM dbo.PurchaseRequisitionInvoices WHERE RequisitionId=?', record_id)
            cursor.execute('DELETE FROM dbo.PurchaseRequisitions WHERE RequisitionId=?', record_id)
            if cursor.rowcount == 0:
                raise HTTPException(404, 'Requisicion no encontrada')
            return {'id': record_id, 'deleted_purchase_ids': purchase_ids}
        return transact(operation)

    @app.get('/requisiciones-compra/pendientes')
    def pending(user: int = Depends(admin_user)):
        return transact(lambda cursor: {'count': cursor.execute(
            'SELECT COUNT(*) FROM dbo.PurchaseRequisitions WHERE ReceivedAt IS NULL').fetchone()[0]})

    def download_invoice_row(cursor, attachment_id=None, record_id=None):
        if attachment_id is not None:
            row = cursor.execute('SELECT Filename,MediaType,Content FROM dbo.PurchaseRequisitionInvoices WHERE InvoiceId=?', attachment_id).fetchone()
        else:
            row = cursor.execute('SELECT TOP 1 Filename,MediaType,Content FROM dbo.PurchaseRequisitionInvoices WHERE RequisitionId=? AND DocumentKind=\'RECEPCION\' ORDER BY InvoiceId', record_id).fetchone()
        if not row:
            raise HTTPException(404, 'Esta requisicion no tiene un documento adjunto')
        return row

    @app.get('/requisiciones-compra/{record_id}/factura')
    def invoice_download(record_id: int, user: int = Depends(active_user)):
        def operation(cursor):
            return download_invoice_row(cursor, record_id=record_id)
        row = transact(operation)
        return Response(bytes(row[2]), media_type=row[1], headers={
            'Content-Disposition': "attachment; filename*=UTF-8''" + quote(row[0], safe=''),
            'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'})

    @app.get('/requisiciones-compra/documentos/{attachment_id}')
    def invoice_download_by_id(attachment_id: int, user: int = Depends(active_user)):
        row = transact(lambda cursor: download_invoice_row(cursor, attachment_id=attachment_id))
        return Response(bytes(row[2]), media_type=row[1], headers={
            'Content-Disposition': "attachment; filename*=UTF-8''" + quote(row[0], safe=''),
            'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'})

    @app.get('/requisiciones-compra/{record_id}/documentos')
    def invoice_list(record_id: int, user: int = Depends(active_user)):
        # Lista los documentos guardados en la tabla, aunque el JSON de recepción no tenga sus metadatos.
        def operation(cursor):
            get_record(cursor, record_id)
            rows = cursor.execute('''SELECT InvoiceId,Filename,MediaType,DATALENGTH(Content),CreatedAt,DocumentKind
                FROM dbo.PurchaseRequisitionInvoices WHERE RequisitionId=? ORDER BY InvoiceId''', record_id).fetchall()
            return [dict(id=r[0], filename=r[1], media_type=r[2], size=r[3], created_at=r[4], kind=r[5]) for r in rows]
        return transact(operation)

    @app.get('/requisiciones-compra/{record_id}/archivo')
    def download(record_id: int, user: int = Depends(active_user)):
        payload = transact(lambda cursor: get_record(cursor, record_id)[0])
        data = RequisitionWrite.model_validate_json(payload)
        content = generate_requisition(data, machine_locations(data, connect))
        return Response(content, media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                        headers={'Content-Disposition': f'attachment; filename="Requisicion_{record_id}.xlsx"', 'Cache-Control': 'no-store'})

    @app.post('/requisiciones-compra/{record_id}/recibir')
    def receive(record_id: int, data: ReceiptWrite, user: int = Depends(admin_user)):
        saved_requisition = None
        def operation(cursor):
            nonlocal saved_requisition
            row = get_record(cursor, record_id, lock=True)
            if row[1] is not None:
                raise HTTPException(409, 'Esta requisicion ya fue recibida; no se duplicaron las compras')
            requisition = RequisitionWrite.model_validate_json(row[0])
            saved_requisition = requisition
            if len(data.items) != len(requisition.items):
                raise HTTPException(422, 'Confirma todos los items de la requisicion')
            if data.purchased_on < requisition.requested_on:
                raise HTTPException(422, 'La recepcion no puede ser anterior al pedido')
            if not cursor.execute('SELECT SupplierId FROM dbo.Suppliers WITH (HOLDLOCK) WHERE SupplierId=? AND Active=1', data.supplier_id).fetchone():
                raise HTTPException(422, 'Selecciona un proveedor activo')
            purchases = []
            for index, item in enumerate(data.items):
                if requisition.items[index].item_type != 'MATERIAL' and item.item_type != requisition.items[index].item_type:
                    raise HTTPException(422, f'Item {index+1}: conserva el tipo {requisition.items[index].item_type.lower()} de la requisicion')
                if item.item_type != 'MATERIAL':
                    purchases.append(None)
                    continue
                part = cursor.execute('SELECT UnitOfMeasure FROM dbo.SpareParts WITH (HOLDLOCK) WHERE SparePartId=? AND Active=1', item.spare_part_id).fetchone()
                if not part:
                    raise HTTPException(422, f'Item {index+1}: selecciona un repuesto activo; registra primero los productos nuevos en Inventario')
                if part[0].strip().casefold() != requisition.items[index].unit.strip().casefold():
                    raise HTTPException(422, f'Item {index+1}: la unidad del inventario debe coincidir con la solicitada')
                balance = cursor.execute('SELECT CutoffDate FROM dbo.SparePartOpeningBalances WITH (HOLDLOCK) WHERE SparePartId=?', item.spare_part_id).fetchone()
                if balance and data.purchased_on <= balance[0]:
                    raise HTTPException(422, 'La recepcion debe ser posterior al corte del saldo inicial para ingresar al stock')
                purchase = cursor.execute('''SET NOCOUNT ON; INSERT INTO dbo.SparePartPurchases
                    (SparePartId,SupplierId,PurchasedOn,Quantity,UnitCost,Currency,UnitOfMeasure,DocumentNumber,Notes,CreatedBy)
                    VALUES (?,?,?,?,?,?,?,?,?,?); SELECT CAST(SCOPE_IDENTITY() AS int);''',
                    item.spare_part_id, data.supplier_id, data.purchased_on, item.quantity,
                    item.unit_cost, data.currency, part[0], data.document_number,
                    f'Requisicion #{record_id}, item {index+1}', user).fetchone()
                purchases.append(purchase[0])
            invoices = data.all_invoices()
            receipt = data.model_dump(mode='json', exclude={'invoice', 'invoices'}) | {'purchase_ids': purchases}
            invoice_metadata = []
            for invoice in invoices:
                content, media_type = invoice.decoded()
                if data.invoices:
                    attachment_id = cursor.execute('''INSERT INTO dbo.PurchaseRequisitionInvoices
                        (RequisitionId,Filename,MediaType,Content,CreatedBy)
                        OUTPUT INSERTED.InvoiceId VALUES (?,?,?,?,?)''',
                        record_id, invoice.filename, media_type, pyodbc.Binary(content), user).fetchone()[0]
                    invoice_metadata.append({'id': attachment_id, 'filename': invoice.filename, 'media_type': media_type})
                else:
                    cursor.execute('''INSERT INTO dbo.PurchaseRequisitionInvoices
                        (RequisitionId,Filename,MediaType,Content,CreatedBy) VALUES (?,?,?,?,?)''',
                        record_id, invoice.filename, media_type, pyodbc.Binary(content), user)
                    invoice_metadata.append({'filename': invoice.filename, 'media_type': media_type})
            if invoice_metadata:
                receipt['invoice'] = invoice_metadata[0]
                if data.invoices:
                    receipt['invoices'] = invoice_metadata
            cursor.execute('''UPDATE dbo.PurchaseRequisitions SET ReceivedAt=SYSDATETIME(),
                ReceivedBy=?,Receipt=? WHERE RequisitionId=?''', user, json.dumps(receipt), record_id)
            return {'id': record_id, 'status': 'RECIBIDA', 'purchase_ids': purchases}
        result = transact(operation)
        if data.confirmation:
            # SMTP happens only after the receipt, invoice and inventory commit.
            summary = receipt_summary(record_id, saved_requisition, data.purchased_on, data.document_number,
                                      data.currency, [(item.quantity, item.unit_cost) for item in data.items])
            try:
                try:
                    stored_documents = requisition_documents(connect, record_id)
                except Exception:
                    stored_documents = []
                    summary += '\n\nAviso: no se pudieron adjuntar los archivos enviados con la requisición.'
                mail = RequisitionMail(requisition=saved_requisition, **data.confirmation.model_dump())
                mail.body += summary
                if data.invoices:
                    result['confirmation'] = send_requisition(mail, connect, invoices=data.invoices, include_request_photos=True, stored_documents=stored_documents)
                else:
                    result['confirmation'] = send_requisition(mail, connect, invoice=data.invoice, include_request_photos=True, stored_documents=stored_documents)
            except HTTPException as exc:
                result['confirmation'] = {'error': str(exc.detail)}
            except Exception:
                result['confirmation'] = {'error': 'No se pudo confirmar el envío del correo. Verifica con los destinatarios antes de reenviar.'}
        return result

    @app.post('/requisiciones-compra/{record_id}/confirmacion')
    def resend_confirmation(record_id: int, data: ConfirmationMailContent, user: int = Depends(admin_user)):
        """Envía (o reenvía) el correo de recepción de una requisición ya recibida, con los documentos guardados."""
        try:
            with closing(connect()) as connection:
                row = get_record(connection.cursor(), record_id)
        except pyodbc.Error:
            raise HTTPException(503, 'No se pudo leer la requisición. Verifica la conexión.')
        if row[1] is None or not row[2]:
            raise HTTPException(409, 'Primero confirma la llegada de la requisición')
        requisition = RequisitionWrite.model_validate_json(row[0])
        receipt = json.loads(row[2])
        items = receipt.get('items') or []
        summary = receipt_summary(record_id, requisition, receipt.get('purchased_on', ''), receipt.get('document_number', ''),
                                  receipt.get('currency', 'USD'), [(item.get('quantity'), item.get('unit_cost')) for item in items])
        try:
            documents = requisition_documents(connect, record_id) + receipt_documents(connect, record_id)
        except Exception:
            documents = []
            summary += '\n\nAviso: no se pudieron adjuntar los documentos guardados de la requisición.'
        mail = RequisitionMail(requisition=requisition, **data.model_dump())
        mail.body += summary
        return send_requisition(mail, connect, include_request_photos=True, stored_documents=documents)
