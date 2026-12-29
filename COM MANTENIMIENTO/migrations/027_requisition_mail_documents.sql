-- Ejecutar despues de 023. Guarda tambien los archivos enviados con la requisicion
-- (cotizaciones, fotos) para adjuntarlos al correo de recepcion.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF COL_LENGTH('dbo.PurchaseRequisitionInvoices', 'InvoiceId') IS NULL
    THROW 50271, 'Ejecuta primero 023_multiple_requisition_documents.sql.', 1;

IF COL_LENGTH('dbo.PurchaseRequisitionInvoices', 'DocumentKind') IS NULL
    EXEC(N'ALTER TABLE dbo.PurchaseRequisitionInvoices ADD DocumentKind VARCHAR(20) NOT NULL
        CONSTRAINT DF_PurchaseRequisitionInvoices_DocumentKind DEFAULT ''RECEPCION'' WITH VALUES');

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_PurchaseRequisitionInvoices_DocumentKind')
    EXEC(N'ALTER TABLE dbo.PurchaseRequisitionInvoices ADD CONSTRAINT CK_PurchaseRequisitionInvoices_DocumentKind
        CHECK (DocumentKind IN (''RECEPCION'', ''REQUISICION''))');

-- Los documentos de Office tienen tipos MIME de mas de 40 caracteres.
IF COL_LENGTH('dbo.PurchaseRequisitionInvoices', 'MediaType') < 100
    ALTER TABLE dbo.PurchaseRequisitionInvoices ALTER COLUMN MediaType VARCHAR(100) NOT NULL;
COMMIT TRANSACTION;
