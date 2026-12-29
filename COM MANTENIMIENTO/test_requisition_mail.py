import unittest
import base64
from unittest.mock import MagicMock, patch
from io import BytesIO
import zipfile
import json
import tempfile
from pathlib import Path
import xml.etree.ElementTree as ET
from pydantic import ValidationError
from fastapi import HTTPException
from requisition_mail import RequisitionMail, register_requisition_mail, send_requisition
from purchase_requisitions import NS


class MailTests(unittest.TestCase):
    def test_receipt_invoice_is_sent_with_excel_and_signature(self):
        from requisition_records import InvoiceWrite
        invoice = InvoiceWrite(filename='factura.pdf', content_base64=base64.b64encode(b'%PDF-invoice').decode())
        with patch.dict('os.environ', {'REQUISITION_SMTP_PASSWORD':'test-only'}), patch('requisition_mail.smtplib.SMTP_SSL') as smtp:
            client = smtp.return_value.__enter__.return_value
            client.send_message.return_value = {}
            send_requisition(self.data(), invoice=invoice)
            files = list(client.send_message.call_args.args[0].iter_attachments())
        self.assertEqual(len(files), 2)
        self.assertTrue(files[0].get_filename().endswith('.xlsx'))
        self.assertEqual(files[1].get_filename(), 'factura.pdf')
        self.assertEqual(files[1].get_payload(decode=True), b'%PDF-invoice')

    def attachment(self, filename='foto.jpg', content=b'foto de prueba'):
        return dict(filename=filename, content_base64=base64.b64encode(content).decode('ascii'))

    def test_extra_files_are_sent_intact_with_excel(self):
        files=[self.attachment('foto.jpg', b'\xff\xd8foto'), self.attachment('cotizacion.pdf', b'%PDF-documento')]
        with patch.dict('os.environ', {'REQUISITION_SMTP_PASSWORD':'test-only'}), patch('requisition_mail.smtplib.SMTP_SSL') as smtp:
            client=smtp.return_value.__enter__.return_value
            client.send_message.return_value={}
            send_requisition(self.data(attachments=files))
            attachments=list(client.send_message.call_args.args[0].iter_attachments())
        self.assertEqual(len(attachments), 3)
        self.assertTrue(attachments[0].get_filename().endswith('.xlsx'))
        for part, source, mime in zip(attachments[1:], files, ['image/jpeg', 'application/pdf']):
            self.assertEqual(part.get_filename(), source['filename'])
            self.assertEqual(part.get_payload(decode=True), base64.b64decode(source['content_base64']))
            self.assertEqual(part.get_content_type(), mime)
            self.assertEqual(part.get_content_disposition(), 'attachment')

    def test_invalid_attachments_rejected(self):
        for attachment in [dict(filename='foto.jpg', content_base64='invalid!'),
                           self.attachment('../foto.jpg'), self.attachment('foto\r\nBcc: otro'),
                           self.attachment(content=b'')]:
            with self.subTest(attachment=attachment), self.assertRaises(ValidationError):
                self.data(attachments=[attachment])
        with self.assertRaises(ValidationError):
            self.data(attachments=[self.attachment()] * 11)
        with patch('requisition_mail.MAX_ATTACHMENT_BYTES', 4), self.assertRaises(ValidationError):
            self.data(attachments=[self.attachment(content=b'12345')])
        with patch('requisition_mail.MAX_TOTAL_ATTACHMENT_BYTES', 5), self.assertRaises(ValidationError):
            self.data(attachments=[self.attachment(content=b'123')] * 2)

    def test_receipt_mail_includes_every_document_and_linked_request_photos(self):
        from requisition_records import InvoiceWrite
        jpeg, png = b'\xff\xd8\xff', b'\x89PNG'
        invoices = [InvoiceWrite(filename='factura.pdf', content_base64=base64.b64encode(b'%PDF-factura').decode()),
                    InvoiceWrite(filename='guia.jpg', content_base64=base64.b64encode(jpeg + b'guia').decode())]
        extras = [self.attachment('acta.pdf', b'%PDF-acta'), self.attachment('foto_llegada.png', png + b'llegada')]
        with tempfile.TemporaryDirectory() as folder:
            photo = Path(folder) / 'antes.jpg'
            photo.write_bytes(jpeg + b'antes')
            connection = MagicMock()
            connection.cursor.return_value.execute.return_value.fetchone.return_value = (
                json.dumps({'image_path': str(photo), 'image_paths': [str(photo), str(Path(folder) / 'borrada.jpg')]}),)
            data = self.data(attachments=extras)
            data.requisition.improvement_request_id = 12
            with patch.dict('os.environ', {'REQUISITION_SMTP_PASSWORD': 'test-only', 'IMAGE_DIR': folder}), \
                    patch('requisition_mail.smtplib.SMTP_SSL') as smtp, \
                    patch('requisition_mail.supplier_payment_details', return_value=[]), \
                    patch('requisition_mail.machine_locations', return_value={}):
                client = smtp.return_value.__enter__.return_value
                client.send_message.return_value = {}
                result = send_requisition(data, lambda: connection, invoices=invoices, include_request_photos=True)
                files = {part.get_filename(): part.get_payload(decode=True)
                         for part in client.send_message.call_args.args[0].iter_attachments()}
        self.assertEqual(len(files), 6)
        self.assertTrue(any(name.endswith('.xlsx') for name in files))
        self.assertEqual(files['factura.pdf'], b'%PDF-factura')
        self.assertEqual(files['guia.jpg'], jpeg + b'guia')
        self.assertEqual(files['acta.pdf'], b'%PDF-acta')
        self.assertEqual(files['foto_llegada.png'], png + b'llegada')
        self.assertEqual(files['Solicitud_12_foto_1.jpg'], jpeg + b'antes')
        self.assertIn('Adjuntos (6)', result['message'])
        self.assertIn('1 foto(s) de la solicitud #12 no se encontraron', result['message'])

    def test_request_photos_only_when_requested(self):
        data = self.data()
        data.requisition.improvement_request_id = 12
        connection = MagicMock()
        with patch.dict('os.environ', {'REQUISITION_SMTP_PASSWORD': 'test-only'}), patch('requisition_mail.smtplib.SMTP_SSL') as smtp, \
                patch('requisition_mail.supplier_payment_details', return_value=[]), patch('requisition_mail.machine_locations', return_value={}):
            smtp.return_value.__enter__.return_value.send_message.return_value = {}
            send_requisition(data, lambda: connection)
        connection.cursor.assert_not_called()

    def test_stored_requisition_documents_are_attached(self):
        with patch.dict('os.environ', {'REQUISITION_SMTP_PASSWORD': 'test-only'}), patch('requisition_mail.smtplib.SMTP_SSL') as smtp:
            client = smtp.return_value.__enter__.return_value
            client.send_message.return_value = {}
            result = send_requisition(self.data(), stored_documents=[('cotizacion.pdf', 'application/pdf', b'%PDF-cot'),
                                                                    ('foto.jpg', 'image/jpeg', b'\xff\xd8foto')])
            files = {part.get_filename(): part for part in client.send_message.call_args.args[0].iter_attachments()}
        self.assertEqual(files['cotizacion.pdf'].get_payload(decode=True), b'%PDF-cot')
        self.assertEqual(files['foto.jpg'].get_content_type(), 'image/jpeg')
        self.assertIn('Adjuntos (3)', result['message'])

    def send_endpoint(self, connection):
        from fastapi import FastAPI
        app = FastAPI()
        register_requisition_mail(app, lambda: 1, lambda: connection)
        return next(r.endpoint for r in app.routes if getattr(r, 'path', '') == '/requisiciones-compra/enviar')

    def test_sent_attachments_are_stored_after_delivery_without_duplicates(self):
        connection = MagicMock()
        cursor = connection.cursor.return_value
        # requisicion existe; el primer archivo ya estaba guardado, el segundo es nuevo
        cursor.execute.return_value.fetchone.side_effect = [(1,), (1,), None]
        data = self.data(attachments=[self.attachment('cotizacion.pdf', b'%PDF-cot'), self.attachment('foto.jpg', b'\xff\xd8foto')],
                         requisition_id=7)
        with patch('requisition_mail.send_requisition', return_value={'message': 'Enviado.'}) as send:
            result = self.send_endpoint(connection)(data, usuario_id=3)
        send.assert_called_once()
        inserts = [c.args for c in cursor.execute.call_args_list if 'INSERT INTO dbo.PurchaseRequisitionInvoices' in c.args[0]]
        self.assertEqual(len(inserts), 1)
        self.assertEqual(inserts[0][1:], (7, 'foto.jpg', 'image/jpeg', b'\xff\xd8foto', 3))
        self.assertIn("'REQUISICION'", inserts[0][0])
        connection.commit.assert_called_once()
        self.assertIn('Se guardaron 1 archivo(s) en la requisición #7', result['message'])

    def test_failed_delivery_does_not_store_attachments(self):
        connection = MagicMock()
        data = self.data(attachments=[self.attachment()], requisition_id=7)
        with patch('requisition_mail.send_requisition', side_effect=HTTPException(503, 'SMTP')), self.assertRaises(HTTPException):
            self.send_endpoint(connection)(data, usuario_id=3)
        connection.cursor.assert_not_called()

    def test_storage_failure_keeps_sent_message_with_warning(self):
        connection = MagicMock()
        connection.cursor.return_value.execute.side_effect = RuntimeError('sin migracion')
        data = self.data(attachments=[self.attachment()], requisition_id=7)
        with patch('requisition_mail.send_requisition', return_value={'message': 'Enviado.'}):
            result = self.send_endpoint(connection)(data, usuario_id=3)
        self.assertIn('no se guardaron', result['message'])

    def data(self, **changes):
        return RequisitionMail(**(dict(to=['compras@example.com'], cc=['copia@example.com'], subject='Pedido', body='Revisar adjunto',
            requisition=dict(department='Mantenimiento', requested_on='2026-09-09', urgent=True, requester='Prueba',
                items=[dict(description='Malla',quantity=1,unit='UNIDAD',specifications='')])) | changes))

    def test_attachment_and_envelope(self):
        with patch.dict('os.environ', {'REQUISITION_SMTP_PASSWORD':'test-only'}), patch('requisition_mail.smtplib.SMTP_SSL') as smtp:
            client=smtp.return_value.__enter__.return_value
            client.send_message.return_value={}
            send_requisition(self.data())
            call=client.send_message.call_args
            self.assertEqual(call.kwargs['to_addrs'], ['compras@example.com','copia@example.com'])
            attachment=list(call.args[0].iter_attachments())[0]
            self.assertTrue(attachment.get_filename().endswith('.xlsx'))
            self.assertTrue(attachment.get_payload(decode=True).startswith(b'PK'))
            message = call.args[0]
            html = message.get_body(preferencelist=('html',)).get_content()
            signature = next(part for part in message.walk() if part.get_content_type() == 'image/jpeg')
            self.assertIn('cid:' + signature['Content-ID'][1:-1], html)
            self.assertEqual(signature.get_content_disposition(), 'inline')
            self.assertTrue(signature.get_payload(decode=True).startswith(b'\xff\xd8'))

    def test_emailed_excel_contains_machine_location_and_observations(self):
        connection = MagicMock()
        connection.cursor.return_value.execute.return_value.fetchall.return_value = [('MOL-01', 'Samanga', 'Torre 1')]
        requisition = self.data(requisition=dict(department='Mantenimiento', requested_on='2026-09-09',
            urgent=True, requester='Prueba', machine_codes='MOL-01', observations='Entregar mañana',
            items=[dict(description='Malla',quantity=1,unit='UNIDAD',specifications='')]))
        with patch.dict('os.environ', {'REQUISITION_SMTP_PASSWORD':'test-only'}), patch('requisition_mail.smtplib.SMTP_SSL') as smtp:
            smtp.return_value.__enter__.return_value.send_message.return_value = {}
            send_requisition(requisition, lambda: connection)
            attachment = next(smtp.return_value.__enter__.return_value.send_message.call_args.args[0].iter_attachments())
        with zipfile.ZipFile(BytesIO(attachment.get_payload(decode=True))) as z:
            sheet = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
            self.assertEqual(''.join(sheet.find(f'.//{{{NS}}}c[@r="B20"]').itertext()),
                             'Planta: Samanga · Torre: Torre 1\nEntregar mañana')

    def test_body_is_escaped_in_html(self):
        with patch.dict('os.environ', {'REQUISITION_SMTP_PASSWORD':'test-only'}), patch('requisition_mail.smtplib.SMTP_SSL') as smtp:
            client = smtp.return_value.__enter__.return_value
            client.send_message.return_value = {}
            send_requisition(self.data(body='<script>example</script>\nDetalle'))
            html = client.send_message.call_args.args[0].get_body(preferencelist=('html',)).get_content()
            self.assertNotIn('<script>', html)
            self.assertIn('&lt;script&gt;', html)
            self.assertIn('<br>Detalle', html)

    def test_header_injection_rejected(self):
        for changes in [dict(subject='Pedido\r\nBcc: other@example.com'),dict(to=['a@example.com\r\nBcc: b@example.com'])]:
            with self.assertRaises(ValidationError):self.data(**changes)

    def test_missing_password_does_not_connect(self):
        with patch.dict('os.environ',{},clear=True), patch('requisition_mail.smtplib.SMTP_SSL') as smtp:
            with self.assertRaises(HTTPException):send_requisition(self.data())
            smtp.assert_not_called()

    def test_partial_delivery_reported(self):
        with patch.dict('os.environ', {'REQUISITION_SMTP_PASSWORD':'test-only'}), patch('requisition_mail.smtplib.SMTP_SSL') as smtp:
            smtp.return_value.__enter__.return_value.send_message.return_value={'copia@example.com':(550,b'rejected')}
            self.assertIn('Envío parcial',send_requisition(self.data())['message'])
