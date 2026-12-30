import unittest
from decimal import Decimal
import unittest.mock
from datetime import date
from unittest.mock import MagicMock, patch
import base64
import json
import pyodbc
from pydantic import ValidationError
from fastapi import FastAPI, HTTPException
from requisition_records import CostsWrite, FlowDatesWrite, RequisitionEdit, InvoiceWrite, ReceiptWrite, register_requisition_records
from purchase_requisitions import RequisitionWrite


class RecordsTests(unittest.TestCase):
    def setUp(self):
        self.connection = MagicMock()
        self.cursor = self.connection.cursor.return_value
        self.app = FastAPI()
        self.active, self.admin = lambda: 1, lambda: 2
        register_requisition_records(self.app, lambda: self.connection, self.active, self.admin)
        self.requisition = RequisitionWrite(department='Mantenimiento', requester='Operador',
            requested_on='2026-01-01', urgent=True,
            items=[dict(description='Rodamiento', quantity=2, unit='UN')])
        self.receipt = ReceiptWrite(supplier_id=1, purchased_on='2026-01-02', document_number='F-1',
            items=[dict(spare_part_id=3, quantity=3, unit_cost='12.50')])

    def endpoint(self, path, method='POST'):
        return next(r.endpoint for r in self.app.routes if getattr(r, 'path', '')==path and method in r.methods)

    def test_permissions(self):
        for route in self.app.routes:
            if hasattr(route, 'dependant'):
                expected = self.admin if 'PUT' in route.methods or 'DELETE' in route.methods or route.path.endswith(('/recibir','/pendientes','/confirmacion')) else self.active
                self.assertIn(expected, [d.call for d in route.dependant.dependencies])

    def test_save_preserves_payload_without_purchase(self):
        self.cursor.execute.return_value.fetchone.return_value = (7,)
        self.assertEqual(self.endpoint('/requisiciones-compra')(self.requisition, user=1)['id'],7)
        args = self.cursor.execute.call_args.args
        self.assertEqual(RequisitionWrite.model_validate_json(args[1]), self.requisition)
        self.assertNotIn('SparePartPurchases', args[0])
        self.connection.commit.assert_called_once()

    def test_receipt_records_actual_quantity_and_cost_atomically(self):
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), None, None), (1,), ('UN',), None, (42,)]
        result = self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,self.receipt,user=2)
        self.assertEqual(result['purchase_ids'],[42])
        calls = self.cursor.execute.call_args_list
        self.assertIn('UPDLOCK, HOLDLOCK', calls[0].args[0])
        purchase = next(c.args for c in calls if 'INSERT INTO dbo.SparePartPurchases' in c.args[0])
        self.assertEqual(purchase[4:6], (self.receipt.items[0].quantity,self.receipt.items[0].unit_cost))
        self.assertIn('UPDATE dbo.PurchaseRequisitions',calls[-1].args[0])
        self.connection.commit.assert_called_once()

    def test_duplicate_receipt_rejected(self):
        self.cursor.execute.return_value.fetchone.return_value=(self.requisition.model_dump_json(),date.today(),'{}')
        with self.assertRaises(HTTPException) as error:
            self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,self.receipt,user=2)
        self.assertEqual(error.exception.status_code,409)
        self.assertEqual(self.cursor.execute.call_count,1)
        self.connection.rollback.assert_called_once()
        self.connection.commit.assert_not_called()

    def test_admin_can_delete_requisition_flow(self):
        self.cursor.execute.return_value.fetchone.return_value = (self.requisition.model_dump_json(), None, None)
        self.cursor.rowcount = 1
        result = self.endpoint('/requisiciones-compra/{record_id}', 'DELETE')(7, user=2)
        self.assertEqual(result['id'], 7)
        sql = ' '.join(call.args[0] for call in self.cursor.execute.call_args_list)
        self.assertIn('DELETE FROM dbo.PurchaseRequisitionInvoices', sql)
        self.assertIn('DELETE FROM dbo.PurchaseRequisitions', sql)
        self.connection.commit.assert_called_once()

    def flow(self, **values):
        return self.endpoint('/requisiciones-compra/{record_id}/flujo', 'PUT')(7, FlowDatesWrite(**values), user=2)

    def test_flow_correction_updates_pending_dates(self):
        self.cursor.execute.return_value.fetchone.return_value = (self.requisition.model_dump_json(), None, None)
        self.assertEqual(self.flow(requested_on='2025-12-20', delivery_on='2025-12-28')['status'], 'PENDIENTE')
        update = self.cursor.execute.call_args.args
        saved = RequisitionWrite.model_validate_json(update[1])
        self.assertEqual((str(saved.requested_on), str(saved.delivery_on), saved.urgent), ('2025-12-20', '2025-12-28', False))
        self.assertIsNone(update[2])
        self.connection.commit.assert_called_once()

    def test_flow_correction_moves_receipt_and_purchases(self):
        receipt = json.dumps({'purchased_on': '2026-01-02', 'purchase_ids': [42, None]})
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), date(2026, 1, 2), receipt), (None,)]
        self.flow(requested_on='2026-01-01', urgent=True, received_on='2026-01-05')
        calls = self.cursor.execute.call_args_list
        purchase = next(c.args for c in calls if 'UPDATE dbo.SparePartPurchases' in c.args[0])
        self.assertEqual(purchase[1:], (date(2026, 1, 5), 42))
        self.assertEqual(json.loads(calls[-1].args[2])['purchased_on'], '2026-01-05')
        self.connection.commit.assert_called_once()

    def test_flow_correction_rejects_invalid_order(self):
        cases = [
            ((self.requisition.model_dump_json(), None, None), dict(requested_on='2026-01-01', urgent=True, received_on='2026-01-03')),
            ((self.requisition.model_dump_json(), date(2026, 1, 2), '{}'), dict(requested_on='2026-01-05', urgent=True, received_on='2026-01-03')),
            ((self.requisition.model_dump_json(), date(2026, 1, 2), '{}'), dict(requested_on='2026-01-01', urgent=True)),
            ((self.requisition.model_dump_json(), None, None), dict(requested_on='2026-01-05', delivery_on='2026-01-01')),
        ]
        for row, values in cases:
            self.connection.reset_mock()
            self.cursor.execute.return_value.fetchone.side_effect = None
            self.cursor.execute.return_value.fetchone.return_value = row
            with self.assertRaises(HTTPException) as error:
                self.flow(**values)
            self.assertEqual(error.exception.status_code, 422, values)
            self.connection.commit.assert_not_called()

    def test_flow_correction_respects_opening_balance_cutoff(self):
        receipt = json.dumps({'purchased_on': '2026-01-10', 'purchase_ids': [42]})
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), date(2026, 1, 10), receipt), (date(2026, 1, 3),)]
        with self.assertRaises(HTTPException):
            self.flow(requested_on='2026-01-01', urgent=True, received_on='2026-01-02')
        self.connection.commit.assert_not_called()

    def costs(self, **values):
        return self.endpoint('/requisiciones-compra/{record_id}/costos', 'PUT')(7, CostsWrite(**values), user=2)

    def test_cost_correction_updates_receipt_and_inventory_purchase(self):
        receipt = json.dumps({'currency': 'USD', 'purchase_ids': [42, None],
                              'items': [{'quantity': '3', 'unit_cost': '12.5'}, {'quantity': '1', 'unit_cost': '80'}]})
        self.cursor.execute.return_value.fetchone.return_value = (self.requisition.model_dump_json(), date(2026, 1, 2), receipt)
        result = self.costs(items=[{'unit_cost': '10.25'}, {'unit_cost': '75'}])
        calls = self.cursor.execute.call_args_list
        purchases = [c.args for c in calls if 'UPDATE dbo.SparePartPurchases' in c.args[0]]
        self.assertEqual(len(purchases), 1, 'el servicio sin compra de inventario no actualiza compras')
        self.assertEqual(purchases[0][1:], (Decimal('10.25'), 'USD', 42))
        saved = json.loads(calls[-1].args[1])
        self.assertEqual([item['unit_cost'] for item in saved['items']], ['10.25', '75'])
        self.assertEqual([item['quantity'] for item in saved['items']], ['3', '1'], 'las cantidades no cambian')
        self.assertEqual(result['receipt'], saved)
        self.connection.commit.assert_called_once()

    def test_cost_correction_requires_received_and_all_items(self):
        for row, items in [((self.requisition.model_dump_json(), None, None), [{'unit_cost': 1}]),
                           ((self.requisition.model_dump_json(), date(2026, 1, 2), json.dumps({'items': [{}, {}]})), [{'unit_cost': 1}])]:
            self.connection.reset_mock()
            self.cursor.execute.return_value.fetchone.return_value = row
            with self.assertRaises(HTTPException):
                self.costs(items=items)
            self.connection.commit.assert_not_called()
        with self.assertRaises(ValidationError):
            CostsWrite(items=[{'unit_cost': -1}])

    def test_minor_purchase_receipt_records_cost_without_inventory(self):
        self.requisition.items[0] = self.requisition.items[0].model_copy(update={
            'item_type': 'COMPRA_MENOR', 'supplier_id': 1, 'description': 'Cinta aislante', 'unit': 'ROLLO'})
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), None, None), (1,)]
        data = self.receipt.model_dump()
        data['items'] = [dict(item_type='COMPRA_MENOR', quantity=4, unit_cost='1.25')]
        result = self.endpoint('/requisiciones-compra/{record_id}/recibir')(7, ReceiptWrite(**data), user=2)
        self.assertEqual(result['purchase_ids'], [None])
        sql = ' '.join(call.args[0] for call in self.cursor.execute.call_args_list)
        self.assertNotIn('dbo.SparePartPurchases', sql)
        saved = json.loads(self.cursor.execute.call_args.args[2])
        self.assertEqual((saved['items'][0]['item_type'], saved['items'][0]['unit_cost']), ('COMPRA_MENOR', '1.25'))

    def test_minor_purchase_cannot_be_received_as_inventory(self):
        self.requisition.items[0] = self.requisition.items[0].model_copy(update={'item_type': 'COMPRA_MENOR', 'supplier_id': 1})
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), None, None), (1,)]
        with self.assertRaises(HTTPException) as error:
            self.endpoint('/requisiciones-compra/{record_id}/recibir')(7, self.receipt, user=2)
        self.assertEqual(error.exception.status_code, 422)
        self.connection.commit.assert_not_called()

    def test_service_receipt_records_cost_without_inventory(self):
        self.requisition.items[0].item_type = 'SERVICIO'
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), None, None), (1,)]
        data = self.receipt.model_dump()
        data['items'] = [dict(item_type='SERVICIO', quantity=1, unit_cost='120.50')]
        result = self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,ReceiptWrite(**data),user=2)
        self.assertEqual(result['purchase_ids'], [None])
        sql = ' '.join(call.args[0] for call in self.cursor.execute.call_args_list)
        self.assertNotIn('dbo.SpareParts', sql)
        self.assertNotIn('dbo.SparePartPurchases', sql)
        saved = json.loads(self.cursor.execute.call_args.args[2])
        self.assertEqual(saved['items'][0]['unit_cost'], '120.50')
        self.assertEqual(saved['items'][0]['item_type'], 'SERVICIO')
        self.connection.commit.assert_called_once()

    def test_consumable_receipt_records_cost_without_inventory(self):
        self.requisition.items[0] = self.requisition.items[0].model_copy(update={
            'item_type': 'CONSUMIBLE', 'description': 'GLP', 'unit': 'kg'})
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), None, None), (1,)]
        data = self.receipt.model_dump()
        data['items'] = [dict(item_type='CONSUMIBLE', quantity=25, unit_cost='1.20')]
        result = self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,ReceiptWrite(**data),user=2)
        self.assertEqual(result['purchase_ids'], [None])
        sql = ' '.join(call.args[0] for call in self.cursor.execute.call_args_list)
        self.assertNotIn('dbo.SparePartPurchases', sql)
        self.assertEqual(json.loads(self.cursor.execute.call_args.args[2])['items'][0]['item_type'], 'CONSUMIBLE')

    def test_mixed_receipt_keeps_item_purchase_alignment(self):
        self.requisition.items.append(self.requisition.items[0].model_copy(update={'item_type':'SERVICIO', 'description':'Instalación'}))
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), None, None), (1,), ('UN',), None, (42,)]
        data = self.receipt.model_dump()
        data['items'].append(dict(item_type='SERVICIO', quantity=1, unit_cost=20))
        result = self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,ReceiptWrite(**data),user=2)
        self.assertEqual(result['purchase_ids'], [42, None])
        self.assertEqual(sum('INSERT INTO dbo.SparePartPurchases' in call.args[0] for call in self.cursor.execute.call_args_list), 1)

    def test_service_cannot_reference_part_and_material_requires_one(self):
        data = self.receipt.model_dump()
        for item in [dict(item_type='SERVICIO', spare_part_id=3, quantity=1, unit_cost=1),
                     dict(item_type='MATERIAL', quantity=1, unit_cost=1)]:
            with self.assertRaises(ValidationError):
                ReceiptWrite(**(data | {'items':[item]}))

    def test_old_request_can_explicitly_receive_as_service(self):
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), None, None), (1,)]
        data = self.receipt.model_dump()
        data['items'] = [dict(item_type='SERVICIO', quantity=1, unit_cost=20)]
        result = self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,ReceiptWrite(**data),user=2)
        self.assertEqual(result['purchase_ids'], [None])

    def confirmation_receipt(self):
        return ReceiptWrite(**(self.receipt.model_dump() | {
            'confirmation': {'to': ['compras@example.com'], 'cc': ['bodega@example.com'],
                             'subject': 'Material recibido', 'body': 'Confirmamos la llegada.'},
            'invoice': {'filename': 'factura.pdf', 'content_base64': base64.b64encode(b'%PDF-factura').decode()}}))

    def test_confirmation_sends_saved_invoice_only_after_commit(self):
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), None, None), (1,), ('UN',), None, (42,)]
        def send(mail, connect, invoice, include_request_photos=False, stored_documents=()):
            self.assertTrue(include_request_photos, 'el correo de recepción incluye las fotos de la solicitud vinculada')
            self.assertEqual(stored_documents, [('cotizacion.pdf', 'application/pdf', b'%PDF-cot')])
            self.connection.commit.assert_called_once()
            self.assertEqual(invoice.decoded()[0], b'%PDF-factura')
            self.assertIn('F-1', mail.body)
            self.assertIn('Rodamiento: 3 UN', mail.body)
            self.assertEqual(mail.to, ['compras@example.com'])
            return {'message': 'Confirmación enviada'}
        with patch('requisition_records.send_requisition', side_effect=send), \
                patch('requisition_records.requisition_documents', return_value=[('cotizacion.pdf', 'application/pdf', b'%PDF-cot')]) as documents:
            result = self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,self.confirmation_receipt(),user=2)
        documents.assert_called_once_with(unittest.mock.ANY, 7)
        self.assertEqual(result['status'], 'RECIBIDA')
        self.assertIn('message', result['confirmation'])
        self.assertTrue(any('INSERT INTO dbo.PurchaseRequisitionInvoices' in call.args[0] for call in self.cursor.execute.call_args_list))

    def test_mail_failure_does_not_undo_received_inventory(self):
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), None, None), (1,), ('UN',), None, (42,)]
        with patch('requisition_records.send_requisition', side_effect=HTTPException(503,'SMTP no disponible')):
            result = self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,self.confirmation_receipt(),user=2)
        self.assertEqual(result['status'], 'RECIBIDA')
        self.assertEqual(result['confirmation']['error'], 'SMTP no disponible')
        self.connection.commit.assert_called_once()
        self.connection.rollback.assert_not_called()

    def resend(self, received=True):
        receipt = {'purchased_on': '2026-01-02', 'document_number': 'F-1', 'currency': 'USD',
                   'items': [{'quantity': '3', 'unit_cost': '12.50'}]}
        self.cursor.execute.return_value.fetchone.return_value = (
            self.requisition.model_dump_json(), date(2026, 1, 2) if received else None, json.dumps(receipt) if received else None)
        content = self.confirmation_receipt().confirmation
        return self.endpoint('/requisiciones-compra/{record_id}/confirmacion')(7, content, user=2)

    def test_resend_confirmation_uses_saved_receipt_and_documents(self):
        def send(mail, connect, include_request_photos=False, stored_documents=()):
            self.assertTrue(include_request_photos)
            self.assertEqual([doc[0] for doc in stored_documents], ['cotizacion.pdf', 'factura.pdf'])
            self.assertIn('Documento: F-1', mail.body)
            self.assertIn('Rodamiento: 3 UN × 12.50 USD', mail.body)
            return {'message': 'Confirmación enviada'}
        with patch('requisition_records.send_requisition', side_effect=send) as sender, patch('requisition_records.requisition_documents', return_value=[('cotizacion.pdf', 'application/pdf', b'1')]), patch('requisition_records.receipt_documents', return_value=[('factura.pdf', 'application/pdf', b'2')]):
            self.assertEqual(self.resend(), {'message': 'Confirmación enviada'})
        sender.assert_called_once()
        self.connection.commit.assert_not_called()

    def test_resend_confirmation_requires_received_requisition(self):
        with patch('requisition_records.send_requisition') as sender:
            with self.assertRaises(HTTPException) as error:
                self.resend(received=False)
        self.assertEqual(error.exception.status_code, 409)
        sender.assert_not_called()

    def test_duplicate_receipt_does_not_send_confirmation(self):
        self.cursor.execute.return_value.fetchone.return_value=(self.requisition.model_dump_json(),date.today(),'{}')
        with patch('requisition_records.send_requisition') as send:
            with self.assertRaises(HTTPException):
                self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,self.confirmation_receipt(),user=2)
            send.assert_not_called()

    def test_invalid_confirmation_address_rejected_before_save(self):
        data = self.confirmation_receipt().model_dump()
        data['confirmation']['to'] = ['invalid']
        with self.assertRaises(ValidationError):
            ReceiptWrite(**data)

    def test_cutoff_rejection_rolls_back(self):
        self.cursor.execute.return_value.fetchone.side_effect = [
            (self.requisition.model_dump_json(), None, None), (1,), ('UN',), (date(2026,1,2),)]
        with self.assertRaises(HTTPException):
            self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,self.receipt,user=2)
        self.connection.rollback.assert_called_once()
        self.connection.commit.assert_not_called()

    def test_pending_count_only_unreceived(self):
        self.cursor.execute.return_value.fetchone.return_value=(3,)
        result=self.endpoint('/requisiciones-compra/pendientes','GET')(user=2)
        self.assertEqual(result,{'count':3})
        self.assertIn('ReceivedAt IS NULL',self.cursor.execute.call_args.args[0])

    def invoice(self):
        return InvoiceWrite(filename='factura.pdf',content_base64=base64.b64encode(b'%PDF-1.4\nFactura').decode())

    def test_invoice_types_and_invalid_files(self):
        self.assertEqual(self.invoice().decoded()[1],'application/pdf')
        for name,content in [('foto.jpg',b'\xff\xd8\xfftest'),('foto.png',b'\x89PNG\r\n\x1a\ntest'),('foto.webp',b'RIFF1234WEBPtest')]:
            self.assertTrue(InvoiceWrite(filename=name,content_base64=base64.b64encode(content).decode()).decoded()[1].startswith('image/'))
        for name,content in [('factura.pdf',b'<html>'),('../factura.pdf',b'%PDF-1.4'),('factura.svg',b'<svg/>'),('factura.pdf',b'%PDF-'+b'a'*(10*1024*1024))]:
            with self.subTest(name=name),self.assertRaises(ValidationError):
                InvoiceWrite(filename=name,content_base64=base64.b64encode(content).decode())
        with self.assertRaises(ValidationError):
            InvoiceWrite(filename='factura.pdf',content_base64='!!!')

    def test_receipt_with_invoice_commits_together(self):
        self.receipt.invoice=self.invoice()
        self.cursor.execute.return_value.fetchone.side_effect=[(self.requisition.model_dump_json(),None,None),(1,),('UN',),None,(42,)]
        self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,self.receipt,user=2)
        calls=self.cursor.execute.call_args_list
        attachment=next(c.args for c in calls if 'INSERT INTO dbo.PurchaseRequisitionInvoices' in c.args[0])
        self.assertEqual(bytes(attachment[4]),self.invoice().decoded()[0])
        metadata=json.loads(calls[-1].args[2])
        self.assertEqual(metadata['invoice']['filename'],'factura.pdf')
        self.assertNotIn('content_base64',json.dumps(metadata))
        self.connection.commit.assert_called_once()

    def test_invoice_failure_rolls_back_purchase(self):
        self.receipt.invoice=self.invoice()
        def execute(sql,*args):
            if 'INSERT INTO dbo.PurchaseRequisitionInvoices' in sql:
                raise pyodbc.Error('failure')
            return self.cursor
        self.cursor.execute.side_effect=execute
        self.cursor.fetchone.side_effect=[(self.requisition.model_dump_json(),None,None),(1,),('UN',),None,(42,)]
        with self.assertRaises(HTTPException) as error:
            self.endpoint('/requisiciones-compra/{record_id}/recibir')(7,self.receipt,user=2)
        self.assertEqual(error.exception.status_code,503)
        self.connection.rollback.assert_called_once()
        self.connection.commit.assert_not_called()

    def test_invoice_download_and_missing(self):
        self.cursor.execute.return_value.fetchone.return_value=('factura.pdf','application/pdf',b'%PDF-test')
        response=self.endpoint('/requisiciones-compra/{record_id}/factura','GET')(7,user=1)
        self.assertEqual(response.body,b'%PDF-test')
        self.assertEqual(response.headers['cache-control'],'no-store')
        self.cursor.execute.return_value.fetchone.return_value=None
        with self.assertRaises(HTTPException) as error:
            self.endpoint('/requisiciones-compra/{record_id}/factura','GET')(7,user=1)
        self.assertEqual(error.exception.status_code,404)

    def test_document_list_reads_stored_files(self):
        self.cursor.execute.return_value.fetchone.return_value=('{}',None,None)
        self.cursor.execute.return_value.fetchall.return_value=[(4,'factura.pdf','application/pdf',1200,'2026-01-02','RECEPCION')]
        documents=self.endpoint('/requisiciones-compra/{record_id}/documentos','GET')(7,user=1)
        self.assertEqual(documents,[dict(id=4,filename='factura.pdf',media_type='application/pdf',size=1200,created_at='2026-01-02',kind='RECEPCION')])
        self.assertIn('RequisitionId=?',self.cursor.execute.call_args.args[0])
        self.assertNotIn('Content,',self.cursor.execute.call_args.args[0])
        self.cursor.execute.return_value.fetchone.return_value=None
        with self.assertRaises(HTTPException) as error:
            self.endpoint('/requisiciones-compra/{record_id}/documentos','GET')(7,user=1)
        self.assertEqual(error.exception.status_code,404)


    def test_edit_pending_adds_items_without_purchases(self):
        updated = self.requisition.model_copy(deep=True)
        updated.items.append(updated.items[0].model_copy())
        self.cursor.execute.return_value.fetchone.return_value=(self.requisition.model_dump_json(),None,None)
        result=self.endpoint('/requisiciones-compra/{record_id}','PUT')(7,RequisitionEdit(original=self.requisition,requisition=updated),user=2)
        self.assertEqual(result,{'id':7,'status':'PENDIENTE'})
        args=self.cursor.execute.call_args.args
        self.assertEqual(RequisitionWrite.model_validate_json(args[1]),updated)
        self.assertIsNone(args[2])
        self.assertFalse(any('SparePartPurchases' in c.args[0] for c in self.cursor.execute.call_args_list))
        self.connection.commit.assert_called_once()

    def test_edit_received_preserves_receipt_snapshot(self):
        receipt={'items':[{'quantity':3}], 'purchase_ids':[42], 'invoice':{'filename':'factura.pdf'}}
        self.cursor.execute.return_value.fetchone.return_value=(self.requisition.model_dump_json(),date.today(),json.dumps(receipt))
        updated=self.requisition.model_copy(update={'observations':'Correccion'})
        result=self.endpoint('/requisiciones-compra/{record_id}','PUT')(7,RequisitionEdit(original=self.requisition,requisition=updated),user=2)
        saved=json.loads(self.cursor.execute.call_args.args[2])
        self.assertEqual(result['status'],'RECIBIDA')
        self.assertEqual(saved['purchase_ids'],[42])
        self.assertEqual(saved['invoice'],receipt['invoice'])
        self.assertEqual(saved['requisition_at_receipt'],self.requisition.model_dump(mode='json'))
        self.assertNotIn('ReceivedAt=',self.cursor.execute.call_args.args[0])

    def test_stale_edit_rejected(self):
        changed=self.requisition.model_copy(update={'observations':'Otro cambio'})
        self.cursor.execute.return_value.fetchone.return_value=(changed.model_dump_json(),None,None)
        with self.assertRaises(HTTPException) as error:
            self.endpoint('/requisiciones-compra/{record_id}','PUT')(7,RequisitionEdit(original=self.requisition,requisition=self.requisition),user=2)
        self.assertEqual(error.exception.status_code,409)
        self.connection.commit.assert_not_called()
        self.connection.rollback.assert_called_once()
