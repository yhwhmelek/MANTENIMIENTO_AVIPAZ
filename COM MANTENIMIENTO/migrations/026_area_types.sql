-- Plantas y áreas: el nivel "torre" pasa a ser un área con tipo (torre, bodega, planta externa, sector u otro).
-- La tabla dbo.Towers y sus identificadores se conservan para no alterar máquinas ni solicitudes históricas.
-- Es repetible y no elimina datos.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF COL_LENGTH('dbo.Towers', 'AreaType') IS NULL
BEGIN
    EXEC(N'ALTER TABLE dbo.Towers ADD AreaType VARCHAR(20) NOT NULL CONSTRAINT DF_Towers_AreaType DEFAULT ''TORRE'' WITH VALUES');
    -- Clasificación inicial de las áreas que no son torres (editable luego en Activos › Plantas y áreas).
    EXEC(N'UPDATE dbo.Towers SET AreaType=''BODEGA'' WHERE UPPER(LTRIM(RTRIM(Name)))=''DESPACHOS''');
    EXEC(N'UPDATE dbo.Towers SET AreaType=''SECTOR'' WHERE UPPER(LTRIM(RTRIM(Name)))=''CODIFICADO''');
END
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Towers_AreaType')
    EXEC(N'ALTER TABLE dbo.Towers ADD CONSTRAINT CK_Towers_AreaType CHECK (AreaType IN (''TORRE'',''BODEGA'',''PLANTA_EXTERNA'',''SECTOR'',''OTRO''))');
COMMIT TRANSACTION;
