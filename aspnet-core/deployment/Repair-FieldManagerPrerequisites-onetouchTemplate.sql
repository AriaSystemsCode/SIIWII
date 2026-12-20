-- Field Manager prerequisite repair for onetouchTemplate.
-- Back up the database and keep application traffic offline.
-- Runs the existing host Field Manager seed scripts. These update definitions,
-- revisions, snapshots and type XML beyond the twelve missing definitions.
-- Does not update EF migration history. Retry the Migrator after success.
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() <> N'onetouchTemplate'
    THROW 53000, 'Wrong database: expected onetouchTemplate', 1;
BEGIN TRY
    BEGIN TRANSACTION;
    IF NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory
        WHERE MigrationId = N'20261018110000_FieldValidEntries')
       OR NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory
        WHERE MigrationId = N'20261028120000_ConsolidateStringDropdown')
        THROW 53001, 'Required earlier migrations are missing', 1;
    IF EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory
        WHERE MigrationId = N'20261028130000_MoveFieldSettingSections')
        THROW 53002, 'MoveFieldSettingSections is already recorded', 1;
    PRINT N'Running 20261014_SeedStringTextboxSettings.sql';
    EXEC sys.sp_executesql N'-- Field Manager metadata for the String--Textbox field type.
-- Six type-owned AppFields definitions and six AppTableFields snapshots.
-- Ordinary field values are backfilled into AppFieldSettingValues by the dynamic settings migration/seed.
-- Rerunnable: existing definitions, revisions, and applied snapshots are preserved.
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
SET XACT_ABORT ON;
BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N''dbo.AppFields'', N''U'') IS NULL
        OR OBJECT_ID(N''dbo.AppFieldsHistory'', N''U'') IS NULL
        OR OBJECT_ID(N''dbo.AppTableFields'', N''U'') IS NULL
        OR COL_LENGTH(N''dbo.AppFields'', N''FieldDefinitionKey'') IS NULL
        OR COL_LENGTH(N''dbo.AppTableFields'', N''SourceAppFieldId'') IS NULL
        OR COL_LENGTH(N''dbo.AppFieldsHistory'', N''FieldDefinitionKey'') IS NULL
        THROW 51200, ''Apply the current Field Manager schema before seeding String--Textbox settings.'', 1;

    IF (SELECT COUNT(*) FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0) <> 1
        THROW 51201, ''Expected one active Field object.'', 1;
    DECLARE @fieldObjectId bigint = (SELECT Id FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0);

    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND IsDeleted = 0) <> 1
        THROW 51202, ''Expected one Field type root.'', 1;
    DECLARE @fieldRootId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND IsDeleted = 0);

    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''ST'' AND Name = N''String--Textbox'' AND IsDeleted = 0) <> 1
        THROW 51203, ''Expected one String--Textbox field type.'', 1;
    DECLARE @stringTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''ST'' AND Name = N''String--Textbox'' AND IsDeleted = 0);

    -- Older seeds left these definitions unowned while assigning them to ST.
    UPDATE f SET EntitySycObjectId = @stringTypeId
    FROM dbo.AppFields AS f
    JOIN dbo.AppTableFields AS a ON a.SourceAppFieldId = f.Id
    WHERE a.SycObjectId = @fieldObjectId
      AND a.SycEntityObjectTypeId = @stringTypeId
      AND f.SycObjectId = @fieldObjectId AND f.TenantId IS NULL
      AND f.EntitySycObjectId IS NULL AND f.IsDeleted = 0;

    UPDATE h SET EntitySycObjectId = @stringTypeId
    FROM dbo.AppFieldsHistory AS h
    JOIN dbo.AppFields AS f ON f.Id = h.AppFieldId
    JOIN dbo.AppTableFields AS a ON a.SourceAppFieldId = f.Id
    WHERE a.SycObjectId = @fieldObjectId
      AND a.SycEntityObjectTypeId = @stringTypeId
      AND f.EntitySycObjectId = @stringTypeId
      AND h.EntitySycObjectId IS NULL;

    UPDATE a SET EntitySycObjectId = @stringTypeId
    FROM dbo.AppTableFields AS a
    JOIN dbo.AppFields AS f ON f.Id = a.SourceAppFieldId
    WHERE a.SycObjectId = @fieldObjectId
      AND a.SycEntityObjectTypeId = @stringTypeId
      AND f.EntitySycObjectId = @stringTypeId
      AND a.EntitySycObjectId IS NULL;

    CREATE TABLE #SeedStringTextboxSettings
    (
        Ordinal int NOT NULL PRIMARY KEY,
        FieldName nvarchar(250) COLLATE DATABASE_DEFAULT NOT NULL UNIQUE,
        TypeCode nvarchar(50) COLLATE DATABASE_DEFAULT NOT NULL,
        [Section] nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL,
        AllowNull bit NOT NULL,
        Required bit NOT NULL,
        DefaultValue nvarchar(2000) COLLATE DATABASE_DEFAULT NULL
    );
    INSERT #SeedStringTextboxSettings (Ordinal, FieldName, TypeCode, [Section], AllowNull, Required, DefaultValue)
    VALUES
        (1, N''AllowNull'',    N''BOOLEAN'', N''AdvancedInformation'', 0, 1, N''false''),
        (2, N''Length'',       N''IN'',      N''AdvancedInformation'', 1, 0, NULL),
        (3, N''DefaultValue'', N''ST'',      N''AdvancedInformation'', 1, 0, NULL),
        (4, N''Required'',     N''BOOLEAN'', N''AdvancedInformation'', 0, 1, N''false''),
        (5, N''Visible'',      N''BOOLEAN'', N''ExtraAttributes'',     0, 1, N''true''),
        (6, N''Editable'',     N''BOOLEAN'', N''ExtraAttributes'',     0, 1, N''true'');

    IF EXISTS (SELECT 1 FROM #SeedStringTextboxSettings s
        OUTER APPLY (SELECT COUNT(*) AS Cnt FROM dbo.SycEntityObjectTypes t
            WHERE t.ObjectId = @fieldObjectId AND t.ParentId = @fieldRootId
              AND t.Code = s.TypeCode AND t.IsDeleted = 0) matches
        WHERE matches.Cnt <> 1)
        THROW 51204, ''A setting field data type is missing or duplicated.'', 1;

    IF EXISTS (SELECT 1 FROM #SeedStringTextboxSettings s
        JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @fieldObjectId
            AND t.ParentId = @fieldRootId AND t.Code = s.TypeCode AND t.IsDeleted = 0
        JOIN dbo.AppFields f ON f.SycObjectId = @fieldObjectId
            AND f.TenantId IS NULL AND f.FieldName = s.FieldName
            AND f.FieldTypeId = t.Id AND f.EntitySycObjectId = @stringTypeId
            AND f.IsDeleted = 0
        WHERE f.FieldLevelCode NOT IN (N''System'', N''Application'')
           OR f.IsStandard <> 1 OR f.IsExtraField <> 0)
        THROW 51205, ''An existing Field Manager setting definition conflicts with the seed.'', 1;

    ;WITH Missing AS
    (
        SELECT s.Ordinal, s.FieldName, s.TypeCode, s.[Section],
               s.AllowNull, s.Required, s.DefaultValue, t.Id AS FieldTypeId,
               ROW_NUMBER() OVER (PARTITION BY t.Id ORDER BY s.Ordinal) AS NewOrdinal
        FROM #SeedStringTextboxSettings s
        JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @fieldObjectId
            AND t.ParentId = @fieldRootId AND t.Code = s.TypeCode AND t.IsDeleted = 0
        WHERE NOT EXISTS (SELECT 1 FROM dbo.AppFields f
            WHERE f.SycObjectId = @fieldObjectId AND f.TenantId IS NULL
              AND f.FieldName = s.FieldName AND f.FieldTypeId = t.Id
              AND f.EntitySycObjectId = @stringTypeId AND f.IsDeleted = 0)
    )
    SELECT m.*,
           COALESCE((SELECT MAX(TRY_CONVERT(int, RIGHT(f.FieldCode, 4)))
               FROM dbo.AppFields f WHERE f.FieldTypeId = m.FieldTypeId
                 AND LEN(f.FieldCode) = 11
                 AND SUBSTRING(f.FieldCode, 3, 1) IN (N''S'', N''A'', N''T'')), 0)
               + m.NewOrdinal AS NextSequence
    INTO #MissingStringTextboxSettings
    FROM Missing m;

    IF EXISTS (SELECT 1 FROM #MissingStringTextboxSettings WHERE NextSequence > 9999)
        THROW 51206, ''A setting field type has exhausted its four-digit code sequence.'', 1;

    INSERT dbo.AppFields
        (TenantId, SourceFieldId, SycObjectId, EntitySycObjectId, FieldCode, FieldName,
         Description, FieldTypeId, WidgetTypeId, FieldLevelId, FieldStatusId,
         FieldLevelCode, FieldStatusCode, TrackingNo, CurrentRevisionNo,
         IsStandard, IsExtraField, IsHidden, AllowNull, [Length], Decimals,
         DefaultValue, DateFormat, TimeFormat, AllowMultiSelect, Required, Visible,
         Editable, Usage, CreationTime, CreatorUserId, LastModificationTime,
         LastModifierUserId, IsDeleted, DeleterUserId, DeletionTime)
    SELECT NULL, NULL, @fieldObjectId, @stringTypeId,
           LEFT(m.TypeCode, 2) + N''S'' + LEFT(UPPER(m.FieldName) + N''____'', 4)
               + RIGHT(N''0000'' + CONVERT(nvarchar(10), m.NextSequence), 4),
           m.FieldName, N''Field Manager String--Textbox '' + m.[Section] + N'' setting'',
           m.FieldTypeId, NULL, NULL, NULL, N''System'', N''Active'', NULL, N''00'',
           1, 0, 0, m.AllowNull, NULL, NULL, m.DefaultValue,
           NULL, NULL, 0, m.Required, 1, 1, N''FieldManager.'' + m.[Section],
           SYSUTCDATETIME(), NULL, NULL, NULL, 0, NULL, NULL
    FROM #MissingStringTextboxSettings m;

    IF EXISTS (SELECT 1 FROM #SeedStringTextboxSettings s
        JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @fieldObjectId
            AND t.ParentId = @fieldRootId AND t.Code = s.TypeCode AND t.IsDeleted = 0
        OUTER APPLY (SELECT COUNT(*) AS Cnt FROM dbo.AppFields f
            WHERE f.SycObjectId = @fieldObjectId AND f.TenantId IS NULL
              AND f.FieldName = s.FieldName AND f.FieldTypeId = t.Id
              AND f.EntitySycObjectId = @stringTypeId AND f.IsDeleted = 0) matches
        WHERE matches.Cnt <> 1)
        THROW 51207, ''Expected one active Field Manager definition per String--Textbox setting.'', 1;

    IF EXISTS (SELECT 1 FROM #SeedStringTextboxSettings s
        JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @fieldObjectId
            AND t.ParentId = @fieldRootId AND t.Code = s.TypeCode AND t.IsDeleted = 0
        JOIN dbo.AppFields f ON f.SycObjectId = @fieldObjectId
            AND f.TenantId IS NULL AND f.FieldName = s.FieldName
            AND f.FieldTypeId = t.Id AND f.EntitySycObjectId = @stringTypeId
            AND f.IsDeleted = 0
        JOIN dbo.AppTableFields a ON a.SycObjectId = @fieldObjectId
            AND a.SycEntityObjectTypeId = @stringTypeId AND a.TenantId IS NULL
            AND a.FieldName = s.FieldName
        WHERE a.FieldDefinitionKey <> f.FieldDefinitionKey)
        THROW 51208, ''A String--Textbox setting is linked to a different field definition.'', 1;

    INSERT dbo.AppTableFields
        (TenantId, FieldDefinitionKey, FieldCode, AppliedRevisionNo, SycObjectId,
         SycEntityObjectTypeId, SourceAppFieldId, FieldTenantId, SourceFieldId,
         DefinitionSycObjectId, EntitySycObjectId, FieldName, Description,
         FieldTypeId, WidgetTypeId, FieldLevelId, FieldStatusId, FieldLevelCode,
         FieldStatusCode, TrackingNo, IsStandard, IsExtraField, IsHidden,
         AllowNull, [Length], Decimals, DefaultValue, DateFormat, TimeFormat,
         AllowMultiSelect, Required, Visible, Editable, SourceAttributeId,
         SourceDataType, SourceEntityObjectTypeId, EntityObjectTypeCode, Usage,
         IsLookup, IsVariation, IsAdvancedSearch, AcceptMultipleValues, AllowAddNew,
         FieldCreationTime, FieldCreatorUserId, FieldLastModificationTime,
         FieldLastModifierUserId, FieldIsDeleted, FieldDeleterUserId,
         FieldDeletionTime, CreationTime, CreatorUserId)
    SELECT f.TenantId, f.FieldDefinitionKey, f.FieldCode, f.CurrentRevisionNo,
           @fieldObjectId, @stringTypeId, f.Id, f.TenantId, f.SourceFieldId,
           f.SycObjectId, f.EntitySycObjectId, f.FieldName, f.Description,
           f.FieldTypeId, f.WidgetTypeId, f.FieldLevelId, f.FieldStatusId,
           f.FieldLevelCode, f.FieldStatusCode, f.TrackingNo, f.IsStandard,
           f.IsExtraField, f.IsHidden, f.AllowNull, f.[Length],
           f.Decimals, f.DefaultValue, f.DateFormat, f.TimeFormat,
           f.AllowMultiSelect, f.Required, f.Visible, f.Editable,
           f.SourceAttributeId, f.SourceDataType, f.SourceEntityObjectTypeId,
           f.EntityObjectTypeCode, f.Usage, f.IsLookup, f.IsVariation,
           f.IsAdvancedSearch, f.AcceptMultipleValues, f.AllowAddNew,
           f.CreationTime, f.CreatorUserId, f.LastModificationTime,
           f.LastModifierUserId, f.IsDeleted, f.DeleterUserId, f.DeletionTime,
           SYSUTCDATETIME(), NULL
    FROM #SeedStringTextboxSettings s
    JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @fieldObjectId
        AND t.ParentId = @fieldRootId AND t.Code = s.TypeCode AND t.IsDeleted = 0
    JOIN dbo.AppFields f ON f.SycObjectId = @fieldObjectId
        AND f.TenantId IS NULL AND f.FieldName = s.FieldName
        AND f.FieldTypeId = t.Id AND f.EntitySycObjectId = @stringTypeId
        AND f.IsDeleted = 0
    WHERE NOT EXISTS (SELECT 1 FROM dbo.AppTableFields a
        WHERE a.TenantId IS NULL AND a.FieldDefinitionKey = f.FieldDefinitionKey
          AND a.SycObjectId = @fieldObjectId AND a.SycEntityObjectTypeId = @stringTypeId);

    IF EXISTS (SELECT 1 FROM #SeedStringTextboxSettings s
        OUTER APPLY (SELECT COUNT(*) AS Cnt FROM dbo.AppTableFields a
            WHERE a.TenantId IS NULL AND a.SycObjectId = @fieldObjectId
              AND a.SycEntityObjectTypeId = @stringTypeId
              AND a.FieldName = s.FieldName) matches
        WHERE matches.Cnt <> 1)
        THROW 51209, ''Expected one String--Textbox assignment per setting.'', 1;

    DECLARE @historyColumns nvarchar(max);
    DECLARE @historyValues nvarchar(max);
    DECLARE @historySql nvarchar(max);
    SELECT @historyColumns = STRING_AGG(CAST(QUOTENAME(c.name) AS nvarchar(max)), N'','')
            WITHIN GROUP (ORDER BY c.column_id),
           @historyValues = STRING_AGG(CAST(N''f.'' + QUOTENAME(c.name) AS nvarchar(max)), N'','')
            WITHIN GROUP (ORDER BY c.column_id)
    FROM sys.columns c
    JOIN sys.columns h ON h.object_id = OBJECT_ID(N''dbo.AppFieldsHistory'')
        AND h.name = c.name
    WHERE c.object_id = OBJECT_ID(N''dbo.AppFields'') AND c.name <> N''Id'';

    SET @historySql = N''INSERT dbo.AppFieldsHistory
        (AppFieldId, RevisionNo, ChangeType, ChangedAt, '' + @historyColumns + N'')
    SELECT f.Id, f.CurrentRevisionNo, N''''Create'''', SYSUTCDATETIME(), ''
        + @historyValues + N''
    FROM dbo.AppFields f JOIN #SeedStringTextboxSettings s ON s.FieldName = f.FieldName
    JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @objectId
        AND t.Code = s.TypeCode AND t.Id = f.FieldTypeId AND t.IsDeleted = 0
    WHERE f.SycObjectId = @objectId AND f.EntitySycObjectId = @typeId
      AND f.TenantId IS NULL AND f.IsDeleted = 0
      AND NOT EXISTS (SELECT 1 FROM dbo.AppFieldsHistory h
          WHERE h.AppFieldId = f.Id AND h.RevisionNo = f.CurrentRevisionNo);'';
    EXEC sys.sp_executesql @historySql,
        N''@objectId bigint, @typeId bigint'',
        @objectId = @fieldObjectId, @typeId = @stringTypeId;

    DROP TABLE #MissingStringTextboxSettings;
    DROP TABLE #SeedStringTextboxSettings;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT (SELECT COUNT(*) FROM dbo.AppFields f
        JOIN dbo.SydObjects o ON o.Id = f.SycObjectId
        JOIN dbo.SycEntityObjectTypes t ON t.Id = f.FieldTypeId
        JOIN (VALUES (N''AllowNull'',N''BOOLEAN''), (N''Length'',N''IN''),
                     (N''DefaultValue'',N''ST''), (N''Required'',N''BOOLEAN''),
                     (N''Visible'',N''BOOLEAN''), (N''Editable'',N''BOOLEAN'')) s(FieldName,TypeCode)
          ON s.FieldName = f.FieldName AND s.TypeCode = t.Code
        WHERE o.Code = N''FIELD'' AND f.EntitySycObjectId =
            (SELECT Id FROM dbo.SycEntityObjectTypes WHERE ObjectId = o.Id
             AND Code = N''ST'' AND Name = N''String--Textbox'' AND IsDeleted = 0)
          AND f.TenantId IS NULL AND f.IsDeleted = 0)
          AS SettingDefinitions,
       (SELECT COUNT(*) FROM dbo.AppTableFields a JOIN dbo.SydObjects o ON o.Id = a.SycObjectId
        JOIN dbo.SycEntityObjectTypes t ON t.Id = a.SycEntityObjectTypeId
        WHERE o.Code = N''FIELD'' AND t.Code = N''ST'' AND a.TenantId IS NULL
          AND a.FieldName IN (N''AllowNull'', N''Length'', N''DefaultValue'', N''Required'', N''Visible'', N''Editable''))
          AS StringTextboxAssignments;
';
    PRINT N'Running 20261020_SeedStringDropdownDateFormat.sql';
    EXEC sys.sp_executesql N'-- Add the combined String--dropDownList Field type and move the DateFormat
-- setting to it. Existing field codes and earlier revisions remain stable.
-- This script is rerunnable and does not hard-code database identity values.
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N''dbo.AppFields'', N''U'') IS NULL
        OR OBJECT_ID(N''dbo.AppFieldsHistory'', N''U'') IS NULL
        OR OBJECT_ID(N''dbo.AppTableFields'', N''U'') IS NULL
        THROW 51600, ''Apply the Field Manager schema before seeding String--dropDownList.'', 1;

    -- On a new database, migrations can run before the host object/type seeder.
    -- The host seeder runs this same script after creating those prerequisites.
    IF NOT EXISTS (SELECT 1 FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0)
    BEGIN
        COMMIT TRANSACTION;
        RETURN;
    END;

    IF (SELECT COUNT(*) FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0) <> 1
        THROW 51601, ''Expected one active Field object.'', 1;
    DECLARE @fieldObjectId bigint = (SELECT Id FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0);

    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND TenantId IS NULL AND IsDeleted = 0) <> 1
        THROW 51602, ''Expected one active Field type root.'', 1;
    DECLARE @fieldRootId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND TenantId IS NULL AND IsDeleted = 0);

    -- The replacement type has already been consolidated. Do not recreate SD
    -- during later host-seeder runs.
    IF EXISTS (SELECT 1 FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''LD'' AND Name = N''String--Dropdown''
          AND TenantId IS NULL AND IsDeleted = 0)
    BEGIN
        COMMIT TRANSACTION;
        RETURN;
    END;

    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''ST'' AND TenantId IS NULL AND IsDeleted = 0) <> 1
        THROW 51603, ''String--Textbox must exist before String--dropDownList.'', 1;
    DECLARE @stringTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''ST'' AND TenantId IS NULL AND IsDeleted = 0);

    IF EXISTS (SELECT 1 FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND (Code = N''SD'' OR Name = N''String--dropDownList'')
          AND (Code <> N''SD'' OR Name <> N''String--dropDownList''
               OR ParentId <> @fieldRootId OR TenantId IS NOT NULL OR IsDeleted <> 0))
        THROW 51604, ''A conflicting String--dropDownList type exists.'', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''SD''
          AND ParentId = @fieldRootId AND TenantId IS NULL AND IsDeleted = 0)
        INSERT dbo.SycEntityObjectTypes
            (CreationTime, IsDeleted, Code, Name, ParentId, ObjectId,
             ObjectCode, ParentCode, TenantId, Hidden, IsDefault)
        VALUES (SYSUTCDATETIME(), 0, N''SD'', N''String--dropDownList'',
                @fieldRootId, @fieldObjectId, N''FIELD'', N''FIELD'', NULL, 0, 0);
    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''SD''
          AND ParentId = @fieldRootId AND TenantId IS NULL AND IsDeleted = 0) <> 1
        THROW 51605, ''Expected one String--dropDownList type.'', 1;
    DECLARE @dropdownTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''SD''
          AND ParentId = @fieldRootId AND TenantId IS NULL AND IsDeleted = 0);

    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''DP''
          AND ParentId = @fieldRootId AND TenantId IS NULL AND IsDeleted = 0) <> 1
        THROW 51606, ''Expected one Date--Date picker type.'', 1;
    DECLARE @dateTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''DP''
          AND ParentId = @fieldRootId AND TenantId IS NULL AND IsDeleted = 0);

    IF (SELECT COUNT(*) FROM dbo.AppFields
        WHERE SycObjectId = @fieldObjectId AND EntitySycObjectId = @dateTypeId
          AND FieldName = N''DateFormat'' AND TenantId IS NULL AND IsDeleted = 0) > 1
        THROW 51607, ''Multiple DateFormat setting definitions exist.'', 1;
    IF EXISTS (SELECT 1 FROM dbo.AppFields
        WHERE SycObjectId = @fieldObjectId AND EntitySycObjectId = @dateTypeId
          AND FieldName = N''DateFormat'' AND TenantId IS NULL AND IsDeleted = 0
          AND FieldTypeId NOT IN (@stringTypeId, @dropdownTypeId))
        THROW 51608, ''DateFormat has an unexpected field type.'', 1;

    CREATE TABLE #ChangedDateFormat
    (
        AppFieldId bigint NOT NULL PRIMARY KEY,
        RevisionNo nvarchar(10) COLLATE DATABASE_DEFAULT NOT NULL
    );
    IF EXISTS (SELECT 1 FROM dbo.AppFields
        WHERE SycObjectId = @fieldObjectId AND EntitySycObjectId = @dateTypeId
          AND FieldName = N''DateFormat'' AND TenantId IS NULL AND IsDeleted = 0
          AND (FieldTypeId <> @dropdownTypeId
               OR ISNULL(SourceDataType, N'''') <> N''dropDownList'')
          AND (TRY_CONVERT(int, CurrentRevisionNo) IS NULL
               OR TRY_CONVERT(int, CurrentRevisionNo) >= 999999999))
        THROW 51609, ''DateFormat has an invalid or exhausted revision number.'', 1;
    IF EXISTS (SELECT 1 FROM dbo.AppFields f
        JOIN dbo.AppFieldsHistory h ON h.AppFieldId = f.Id
        WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @dateTypeId
          AND f.FieldName = N''DateFormat'' AND f.TenantId IS NULL AND f.IsDeleted = 0
          AND (f.FieldTypeId <> @dropdownTypeId
               OR ISNULL(f.SourceDataType, N'''') <> N''dropDownList'')
          AND h.RevisionNo = CASE
              WHEN TRY_CONVERT(int, f.CurrentRevisionNo) + 1 < 10 THEN N''0''
              ELSE N'''' END + CONVERT(nvarchar(10), TRY_CONVERT(int, f.CurrentRevisionNo) + 1))
        THROW 51610, ''The next DateFormat revision already exists.'', 1;

    UPDATE f SET
        FieldTypeId = @dropdownTypeId,
        SourceDataType = N''dropDownList'',
        CurrentRevisionNo = CASE
            WHEN TRY_CONVERT(int, f.CurrentRevisionNo) + 1 < 10 THEN N''0''
            ELSE N'''' END + CONVERT(nvarchar(10), TRY_CONVERT(int, f.CurrentRevisionNo) + 1),
        LastModificationTime = SYSUTCDATETIME()
    OUTPUT inserted.Id, inserted.CurrentRevisionNo
        INTO #ChangedDateFormat(AppFieldId, RevisionNo)
    FROM dbo.AppFields AS f
    WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @dateTypeId
      AND f.FieldName = N''DateFormat'' AND f.TenantId IS NULL AND f.IsDeleted = 0
      AND (f.FieldTypeId <> @dropdownTypeId
           OR ISNULL(f.SourceDataType, N'''') <> N''dropDownList'');

    -- Match RecordHistory''s typed snapshot without replacing older revisions.
    IF EXISTS (SELECT 1 FROM #ChangedDateFormat)
    BEGIN
        DECLARE @historyColumns nvarchar(max);
        DECLARE @historyValues nvarchar(max);
        DECLARE @historySql nvarchar(max);
        SELECT @historyColumns = STRING_AGG(CAST(QUOTENAME(c.name) AS nvarchar(max)), N'','')
                WITHIN GROUP (ORDER BY c.column_id),
               @historyValues = STRING_AGG(CAST(N''f.'' + QUOTENAME(c.name) AS nvarchar(max)), N'','')
                WITHIN GROUP (ORDER BY c.column_id)
        FROM sys.columns c
        JOIN sys.columns h ON h.object_id = OBJECT_ID(N''dbo.AppFieldsHistory'')
            AND h.name = c.name
        WHERE c.object_id = OBJECT_ID(N''dbo.AppFields'') AND c.name <> N''Id'';

        SET @historySql = N''INSERT dbo.AppFieldsHistory
            (AppFieldId, RevisionNo, ChangeType, ChangedAt, ''
            + @historyColumns + N'')
        SELECT f.Id, f.CurrentRevisionNo, N''''Edit'''', SYSUTCDATETIME(), ''
            + @historyValues + N''
        FROM dbo.AppFields f JOIN #ChangedDateFormat c ON c.AppFieldId = f.Id
        WHERE NOT EXISTS (SELECT 1 FROM dbo.AppFieldsHistory h
            WHERE h.AppFieldId = f.Id AND h.RevisionNo = f.CurrentRevisionNo);'';
        EXEC sys.sp_executesql @historySql;

        INSERT dbo.AppFieldHistorySettingValues
            (AppFieldHistoryId, SettingFieldId, SettingFieldCode, SettingFieldName, [Value])
        SELECT h.Id, v.SettingFieldId, v.SettingFieldCode, v.SettingFieldName, v.[Value]
        FROM #ChangedDateFormat c
        JOIN dbo.AppFieldsHistory h ON h.AppFieldId = c.AppFieldId AND h.RevisionNo = c.RevisionNo
        JOIN dbo.AppFieldSettingValues v ON v.AppFieldId = c.AppFieldId
        WHERE NOT EXISTS (SELECT 1 FROM dbo.AppFieldHistorySettingValues old
            WHERE old.AppFieldHistoryId = h.Id AND old.SettingFieldId = v.SettingFieldId);
    END;

    UPDATE a SET
        FieldTypeId = @dropdownTypeId,
        SourceDataType = N''dropDownList'',
        ValidEntries = f.ValidEntries,
        AppliedRevisionNo = f.CurrentRevisionNo
    FROM dbo.AppTableFields a
    JOIN dbo.AppFields f ON f.FieldDefinitionKey = a.FieldDefinitionKey
    WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @dateTypeId
      AND f.FieldName = N''DateFormat'' AND f.TenantId IS NULL AND f.IsDeleted = 0
      AND a.SycObjectId = @fieldObjectId AND a.SycEntityObjectTypeId = @dateTypeId
      AND a.TenantId IS NULL
      AND (a.FieldTypeId <> @dropdownTypeId
           OR ISNULL(a.SourceDataType, N'''') <> N''dropDownList''
           OR ISNULL(a.ValidEntries, N'''') <> ISNULL(f.ValidEntries, N'''')
           OR a.AppliedRevisionNo <> f.CurrentRevisionNo);

    -- Keep the legacy XML definition consistent with the Field Manager rows.
    DECLARE @attributes xml = (SELECT TRY_CONVERT(xml, ExtraAttributes)
        FROM dbo.SycEntityObjectTypes WHERE Id = @dateTypeId);
    IF @attributes IS NOT NULL
       AND @attributes.exist(''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute[Code="DateFormat"]/DataType'') = 1
    BEGIN
        SET @attributes.modify(''replace value of
            (/ItemExtraAttributes/ExtraAttributes/ExtraAttribute[Code="DateFormat"]/DataType/text())[1]
            with "dropDownList"'');
        UPDATE dbo.SycEntityObjectTypes
        SET ExtraAttributes = CONVERT(nvarchar(max), @attributes)
        WHERE Id = @dateTypeId;
    END;

    DROP TABLE #ChangedDateFormat;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
';
    PRINT N'Running 20261016_SeedDatePickerSettings.sql';
    EXEC sys.sp_executesql N'-- Field Manager metadata for the Date--Date picker field type.
-- Five Date picker-owned definitions and five AppTableFields snapshots.
-- Ordinary field values are backfilled into AppFieldSettingValues by the dynamic settings migration/seed.
-- Rerunnable: existing definitions, revisions, and applied snapshots are preserved.
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
SET XACT_ABORT ON;
BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N''dbo.AppFields'', N''U'') IS NULL
        OR OBJECT_ID(N''dbo.AppFieldsHistory'', N''U'') IS NULL
        OR OBJECT_ID(N''dbo.AppTableFields'', N''U'') IS NULL
        OR COL_LENGTH(N''dbo.AppFields'', N''FieldDefinitionKey'') IS NULL
        OR COL_LENGTH(N''dbo.AppTableFields'', N''SourceAppFieldId'') IS NULL
        OR COL_LENGTH(N''dbo.AppFieldsHistory'', N''FieldDefinitionKey'') IS NULL
        THROW 51300, ''Apply the current Field Manager schema before seeding Date--Date picker settings.'', 1;

    IF (SELECT COUNT(*) FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0) <> 1
        THROW 51301, ''Expected one active Field object.'', 1;
    DECLARE @fieldObjectId bigint = (SELECT Id FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0);

    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND IsDeleted = 0) <> 1
        THROW 51302, ''Expected one Field type root.'', 1;
    DECLARE @fieldRootId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND IsDeleted = 0);

    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''DP'' AND Name = N''Date--Date picker'' AND IsDeleted = 0) <> 1
        THROW 51303, ''Expected one Date--Date picker field type.'', 1;
    DECLARE @dateTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''DP'' AND Name = N''Date--Date picker'' AND IsDeleted = 0);
    DECLARE @dateFormatTypeCode nvarchar(50) = CASE WHEN EXISTS (
        SELECT 1 FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''SD'' AND IsDeleted = 0) THEN N''SD'' ELSE N''LD'' END;

    -- DateFormat and the date-typed DefaultValue were previously seeded with
    -- no owning type. The Boolean settings were shared with String--Textbox;
    -- those receive independent Date picker definitions below.
    UPDATE f SET EntitySycObjectId = @dateTypeId
    FROM dbo.AppFields AS f
    JOIN dbo.AppTableFields AS a ON a.SourceAppFieldId = f.Id
    WHERE a.SycObjectId = @fieldObjectId
      AND a.SycEntityObjectTypeId = @dateTypeId
      AND a.FieldName IN (N''DateFormat'', N''DefaultValue'')
      AND f.SycObjectId = @fieldObjectId AND f.TenantId IS NULL
      AND f.EntitySycObjectId IS NULL AND f.IsDeleted = 0;

    UPDATE h SET EntitySycObjectId = @dateTypeId
    FROM dbo.AppFieldsHistory AS h
    JOIN dbo.AppFields AS f ON f.Id = h.AppFieldId
    WHERE f.SycObjectId = @fieldObjectId
      AND f.EntitySycObjectId = @dateTypeId
      AND f.FieldName IN (N''DateFormat'', N''DefaultValue'')
      AND h.EntitySycObjectId IS NULL;

    UPDATE a SET EntitySycObjectId = @dateTypeId
    FROM dbo.AppTableFields AS a
    WHERE a.SycObjectId = @fieldObjectId
      AND a.SycEntityObjectTypeId = @dateTypeId
      AND a.FieldName IN (N''DateFormat'', N''DefaultValue'')
      AND a.EntitySycObjectId IS NULL;

    CREATE TABLE #SeedDatePickerSettings
    (
        Ordinal int NOT NULL PRIMARY KEY,
        FieldName nvarchar(250) COLLATE DATABASE_DEFAULT NOT NULL UNIQUE,
        TypeCode nvarchar(50) COLLATE DATABASE_DEFAULT NOT NULL,
        [Section] nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL,
        AllowNull bit NOT NULL,
        Required bit NOT NULL,
        DefaultValue nvarchar(2000) COLLATE DATABASE_DEFAULT NULL
    );
    INSERT #SeedDatePickerSettings (Ordinal, FieldName, TypeCode, [Section], AllowNull, Required, DefaultValue)
    VALUES
        (1, N''AllowNull'',    N''BOOLEAN'', N''AdvancedInformation'', 0, 1, N''false''),
        (2, N''DateFormat'',   @dateFormatTypeCode, N''AdvancedInformation'', 1, 0, NULL),
        (3, N''DefaultValue'', N''DP'',      N''AdvancedInformation'', 1, 0, NULL),
        (4, N''Required'',     N''BOOLEAN'', N''AdvancedInformation'', 0, 1, N''false''),
        (5, N''Visible'',      N''BOOLEAN'', N''ExtraAttributes'',     0, 1, N''true'');

    IF EXISTS (SELECT 1 FROM #SeedDatePickerSettings s
        OUTER APPLY (SELECT COUNT(*) AS Cnt FROM dbo.SycEntityObjectTypes t
            WHERE t.ObjectId = @fieldObjectId AND t.ParentId = @fieldRootId
              AND t.Code = s.TypeCode AND t.IsDeleted = 0) matches
        WHERE matches.Cnt <> 1)
        THROW 51304, ''A setting field data type is missing or duplicated.'', 1;

    IF EXISTS (SELECT 1 FROM #SeedDatePickerSettings s
        JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @fieldObjectId
            AND t.ParentId = @fieldRootId AND t.Code = s.TypeCode AND t.IsDeleted = 0
        JOIN dbo.AppFields f ON f.SycObjectId = @fieldObjectId
            AND f.TenantId IS NULL AND f.FieldName = s.FieldName
            AND f.FieldTypeId = t.Id AND f.EntitySycObjectId = @dateTypeId
            AND f.IsDeleted = 0
        WHERE f.FieldLevelCode NOT IN (N''System'', N''Application'')
           OR f.IsStandard <> 1 OR f.IsExtraField <> 0)
        THROW 51305, ''An existing Field Manager setting definition conflicts with the seed.'', 1;

    ;WITH Missing AS
    (
        SELECT s.Ordinal, s.FieldName, s.TypeCode, s.[Section],
               s.AllowNull, s.Required, s.DefaultValue, t.Id AS FieldTypeId,
               ROW_NUMBER() OVER (PARTITION BY t.Id ORDER BY s.Ordinal) AS NewOrdinal
        FROM #SeedDatePickerSettings s
        JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @fieldObjectId
            AND t.ParentId = @fieldRootId AND t.Code = s.TypeCode AND t.IsDeleted = 0
        WHERE NOT EXISTS (SELECT 1 FROM dbo.AppFields f
            WHERE f.SycObjectId = @fieldObjectId AND f.TenantId IS NULL
              AND f.FieldName = s.FieldName AND f.FieldTypeId = t.Id
              AND f.EntitySycObjectId = @dateTypeId AND f.IsDeleted = 0)
    )
    SELECT m.*,
           COALESCE((SELECT MAX(TRY_CONVERT(int, RIGHT(f.FieldCode, 4)))
               FROM dbo.AppFields f WHERE f.FieldTypeId = m.FieldTypeId
                 AND LEN(f.FieldCode) = 11
                 AND SUBSTRING(f.FieldCode, 3, 1) IN (N''S'', N''A'', N''T'')), 0)
               + m.NewOrdinal AS NextSequence
    INTO #MissingDatePickerSettings
    FROM Missing m;

    IF EXISTS (SELECT 1 FROM #MissingDatePickerSettings WHERE NextSequence > 9999)
        THROW 51306, ''A setting field type has exhausted its four-digit code sequence.'', 1;

    INSERT dbo.AppFields
        (TenantId, SourceFieldId, SycObjectId, EntitySycObjectId, FieldCode, FieldName,
         Description, FieldTypeId, WidgetTypeId, FieldLevelId, FieldStatusId,
         FieldLevelCode, FieldStatusCode, TrackingNo, CurrentRevisionNo,
         IsStandard, IsExtraField, IsHidden, AllowNull, [Length], Decimals,
         DefaultValue, DateFormat, TimeFormat, AllowMultiSelect, Required, Visible,
         Editable, SourceDataType, Usage, CreationTime, CreatorUserId, LastModificationTime,
         LastModifierUserId, IsDeleted, DeleterUserId, DeletionTime)
    SELECT NULL, NULL, @fieldObjectId, @dateTypeId,
           LEFT(m.TypeCode, 2) + N''S'' + LEFT(UPPER(m.FieldName) + N''____'', 4)
               + RIGHT(N''0000'' + CONVERT(nvarchar(10), m.NextSequence), 4),
           m.FieldName, N''Field Manager Date--Date picker '' + m.[Section] + N'' setting'',
           m.FieldTypeId, NULL, NULL, NULL, N''System'', N''Active'', NULL, N''00'',
           1, 0, 0, m.AllowNull, NULL, NULL, m.DefaultValue,
           NULL, NULL, 0, m.Required, 1, 1,
           CASE WHEN m.FieldName = N''DateFormat'' THEN N''dropDownList'' ELSE NULL END,
           N''FieldManager.'' + m.[Section],
           SYSUTCDATETIME(), NULL, NULL, NULL, 0, NULL, NULL
    FROM #MissingDatePickerSettings m;

    IF EXISTS (SELECT 1 FROM #SeedDatePickerSettings s
        JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @fieldObjectId
            AND t.ParentId = @fieldRootId AND t.Code = s.TypeCode AND t.IsDeleted = 0
        OUTER APPLY (SELECT COUNT(*) AS Cnt FROM dbo.AppFields f
            WHERE f.SycObjectId = @fieldObjectId AND f.TenantId IS NULL
              AND f.FieldName = s.FieldName AND f.FieldTypeId = t.Id
              AND f.EntitySycObjectId = @dateTypeId AND f.IsDeleted = 0) matches
        WHERE matches.Cnt <> 1)
        THROW 51307, ''Expected one active Field Manager definition per Date--Date picker setting.'', 1;

    -- Move only the Date picker assignments away from the old shared Boolean
    -- definitions. String--Textbox keeps its original fields and snapshots.
    UPDATE a SET
        FieldDefinitionKey = f.FieldDefinitionKey,
        FieldCode = f.FieldCode,
        AppliedRevisionNo = f.CurrentRevisionNo,
        SourceAppFieldId = f.Id,
        FieldTenantId = f.TenantId,
        SourceFieldId = f.SourceFieldId,
        DefinitionSycObjectId = f.SycObjectId,
        EntitySycObjectId = f.EntitySycObjectId,
        Description = f.Description,
        FieldCreationTime = f.CreationTime,
        FieldCreatorUserId = f.CreatorUserId,
        FieldLastModificationTime = f.LastModificationTime,
        FieldLastModifierUserId = f.LastModifierUserId,
        FieldIsDeleted = f.IsDeleted,
        FieldDeleterUserId = f.DeleterUserId,
        FieldDeletionTime = f.DeletionTime
    FROM dbo.AppTableFields AS a
    JOIN #SeedDatePickerSettings AS s ON s.FieldName = a.FieldName
    JOIN dbo.SycEntityObjectTypes AS t ON t.ObjectId = @fieldObjectId
        AND t.ParentId = @fieldRootId AND t.Code = s.TypeCode AND t.IsDeleted = 0
    JOIN dbo.AppFields AS f ON f.SycObjectId = @fieldObjectId
        AND f.EntitySycObjectId = @dateTypeId AND f.TenantId IS NULL
        AND f.FieldName = s.FieldName AND f.FieldTypeId = t.Id AND f.IsDeleted = 0
    WHERE a.SycObjectId = @fieldObjectId
      AND a.SycEntityObjectTypeId = @dateTypeId AND a.TenantId IS NULL
      AND a.FieldDefinitionKey <> f.FieldDefinitionKey;

    IF EXISTS (SELECT 1 FROM #SeedDatePickerSettings s
        JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @fieldObjectId
            AND t.ParentId = @fieldRootId AND t.Code = s.TypeCode AND t.IsDeleted = 0
        JOIN dbo.AppFields f ON f.SycObjectId = @fieldObjectId
            AND f.TenantId IS NULL AND f.FieldName = s.FieldName
            AND f.FieldTypeId = t.Id AND f.EntitySycObjectId = @dateTypeId
            AND f.IsDeleted = 0
        JOIN dbo.AppTableFields a ON a.SycObjectId = @fieldObjectId
            AND a.SycEntityObjectTypeId = @dateTypeId AND a.TenantId IS NULL
            AND a.FieldName = s.FieldName
        WHERE a.FieldDefinitionKey <> f.FieldDefinitionKey)
        THROW 51308, ''A Date--Date picker setting is linked to a different field definition.'', 1;

    INSERT dbo.AppTableFields
        (TenantId, FieldDefinitionKey, FieldCode, AppliedRevisionNo, SycObjectId,
         SycEntityObjectTypeId, SourceAppFieldId, FieldTenantId, SourceFieldId,
         DefinitionSycObjectId, EntitySycObjectId, FieldName, Description,
         FieldTypeId, WidgetTypeId, FieldLevelId, FieldStatusId, FieldLevelCode,
         FieldStatusCode, TrackingNo, IsStandard, IsExtraField, IsHidden,
         AllowNull, [Length], Decimals, DefaultValue, DateFormat, TimeFormat,
         AllowMultiSelect, Required, Visible, Editable, SourceAttributeId,
         SourceDataType, SourceEntityObjectTypeId, EntityObjectTypeCode, Usage,
         IsLookup, IsVariation, IsAdvancedSearch, AcceptMultipleValues, AllowAddNew,
         FieldCreationTime, FieldCreatorUserId, FieldLastModificationTime,
         FieldLastModifierUserId, FieldIsDeleted, FieldDeleterUserId,
         FieldDeletionTime, CreationTime, CreatorUserId)
    SELECT f.TenantId, f.FieldDefinitionKey, f.FieldCode, f.CurrentRevisionNo,
           @fieldObjectId, @dateTypeId, f.Id, f.TenantId, f.SourceFieldId,
           f.SycObjectId, f.EntitySycObjectId, f.FieldName, f.Description,
           f.FieldTypeId, f.WidgetTypeId, f.FieldLevelId, f.FieldStatusId,
           f.FieldLevelCode, f.FieldStatusCode, f.TrackingNo, f.IsStandard,
           f.IsExtraField, f.IsHidden, f.AllowNull, f.[Length],
           f.Decimals, f.DefaultValue, f.DateFormat, f.TimeFormat,
           f.AllowMultiSelect, f.Required, f.Visible, f.Editable,
           f.SourceAttributeId, f.SourceDataType, f.SourceEntityObjectTypeId,
           f.EntityObjectTypeCode, f.Usage, f.IsLookup, f.IsVariation,
           f.IsAdvancedSearch, f.AcceptMultipleValues, f.AllowAddNew,
           f.CreationTime, f.CreatorUserId, f.LastModificationTime,
           f.LastModifierUserId, f.IsDeleted, f.DeleterUserId, f.DeletionTime,
           SYSUTCDATETIME(), NULL
    FROM #SeedDatePickerSettings s
    JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @fieldObjectId
        AND t.ParentId = @fieldRootId AND t.Code = s.TypeCode AND t.IsDeleted = 0
    JOIN dbo.AppFields f ON f.SycObjectId = @fieldObjectId
        AND f.TenantId IS NULL AND f.FieldName = s.FieldName
        AND f.FieldTypeId = t.Id AND f.EntitySycObjectId = @dateTypeId
        AND f.IsDeleted = 0
    WHERE NOT EXISTS (SELECT 1 FROM dbo.AppTableFields a
        WHERE a.TenantId IS NULL AND a.FieldDefinitionKey = f.FieldDefinitionKey
          AND a.SycObjectId = @fieldObjectId AND a.SycEntityObjectTypeId = @dateTypeId);

    IF EXISTS (SELECT 1 FROM #SeedDatePickerSettings s
        OUTER APPLY (SELECT COUNT(*) AS Cnt FROM dbo.AppTableFields a
            WHERE a.TenantId IS NULL AND a.SycObjectId = @fieldObjectId
              AND a.SycEntityObjectTypeId = @dateTypeId
              AND a.FieldName = s.FieldName) matches
        WHERE matches.Cnt <> 1)
        THROW 51309, ''Expected one Date--Date picker assignment per setting.'', 1;

    DECLARE @historyColumns nvarchar(max);
    DECLARE @historyValues nvarchar(max);
    DECLARE @historySql nvarchar(max);
    SELECT @historyColumns = STRING_AGG(CAST(QUOTENAME(c.name) AS nvarchar(max)), N'','')
            WITHIN GROUP (ORDER BY c.column_id),
           @historyValues = STRING_AGG(CAST(N''f.'' + QUOTENAME(c.name) AS nvarchar(max)), N'','')
            WITHIN GROUP (ORDER BY c.column_id)
    FROM sys.columns c
    JOIN sys.columns h ON h.object_id = OBJECT_ID(N''dbo.AppFieldsHistory'')
        AND h.name = c.name
    WHERE c.object_id = OBJECT_ID(N''dbo.AppFields'') AND c.name <> N''Id'';

    SET @historySql = N''INSERT dbo.AppFieldsHistory
        (AppFieldId, RevisionNo, ChangeType, ChangedAt, '' + @historyColumns + N'')
    SELECT f.Id, f.CurrentRevisionNo, N''''Create'''', SYSUTCDATETIME(), ''
        + @historyValues + N''
    FROM dbo.AppFields f JOIN #SeedDatePickerSettings s ON s.FieldName = f.FieldName
    JOIN dbo.SycEntityObjectTypes t ON t.ObjectId = @objectId
        AND t.Code = s.TypeCode AND t.Id = f.FieldTypeId AND t.IsDeleted = 0
    WHERE f.SycObjectId = @objectId AND f.EntitySycObjectId = @typeId
      AND f.TenantId IS NULL AND f.IsDeleted = 0
      AND NOT EXISTS (SELECT 1 FROM dbo.AppFieldsHistory h
          WHERE h.AppFieldId = f.Id AND h.RevisionNo = f.CurrentRevisionNo);'';
    EXEC sys.sp_executesql @historySql,
        N''@objectId bigint, @typeId bigint'',
        @objectId = @fieldObjectId, @typeId = @dateTypeId;

    DROP TABLE #MissingDatePickerSettings;
    DROP TABLE #SeedDatePickerSettings;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT (SELECT COUNT(*) FROM dbo.AppFields f
        JOIN dbo.SydObjects o ON o.Id = f.SycObjectId
        JOIN dbo.SycEntityObjectTypes t ON t.Id = f.FieldTypeId
        JOIN (VALUES (N''AllowNull'',N''BOOLEAN''), (N''DateFormat'',@dateFormatTypeCode),
                     (N''DefaultValue'',N''DP''), (N''Required'',N''BOOLEAN''),
                     (N''Visible'',N''BOOLEAN'')) s(FieldName,TypeCode)
          ON s.FieldName = f.FieldName AND s.TypeCode = t.Code
        WHERE o.Code = N''FIELD'' AND f.EntitySycObjectId =
            (SELECT Id FROM dbo.SycEntityObjectTypes WHERE ObjectId = o.Id
             AND Code = N''DP'' AND Name = N''Date--Date picker'' AND IsDeleted = 0)
          AND f.TenantId IS NULL AND f.IsDeleted = 0)
          AS SettingDefinitions,
       (SELECT COUNT(*) FROM dbo.AppTableFields a
        JOIN dbo.SydObjects o ON o.Id = a.SycObjectId
        JOIN dbo.SycEntityObjectTypes t ON t.Id = a.SycEntityObjectTypeId
        WHERE o.Code = N''FIELD'' AND t.Code = N''DP'' AND a.TenantId IS NULL
          AND a.FieldName IN (N''AllowNull'', N''DateFormat'', N''DefaultValue'', N''Required'', N''Visible''))
          AS DatePickerAssignments;
';
    PRINT N'Running 20261016_SetDatePickerExtraAttributes.sql';
    EXEC sys.sp_executesql N'-- Replace the Date--Date picker type''s XML with the five settings in the design.
-- AppFields definitions and assignments are separate and are not changed here.
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @dateTypeId bigint;
    SELECT @dateTypeId = t.Id
    FROM dbo.SycEntityObjectTypes AS t WITH (UPDLOCK, HOLDLOCK)
    JOIN dbo.SydObjects AS o ON o.Id = t.ObjectId
    WHERE o.Code = N''FIELD'' AND o.ObjectTypeCode = N''ENTITY''
      AND o.IsDeleted = 0 AND t.Code = N''DP''
      AND t.Name = N''Date--Date picker'' AND t.IsDeleted = 0;

    IF @dateTypeId IS NULL
        THROW 51360, ''The Field / Date--Date picker object type was not found.'', 1;

    DECLARE @oldAttributes xml;
    SELECT @oldAttributes = TRY_CONVERT(xml, ExtraAttributes)
    FROM dbo.SycEntityObjectTypes WHERE Id = @dateTypeId;

    IF EXISTS (SELECT 1 FROM dbo.SycEntityObjectTypes
               WHERE Id = @dateTypeId AND ExtraAttributes IS NOT NULL)
       AND @oldAttributes IS NULL
        THROW 51361, ''The Date--Date picker ExtraAttributes value is not valid XML.'', 1;

    IF @oldAttributes IS NOT NULL
       AND @oldAttributes.exist(''/ItemExtraAttributes/ExtraAttributes'') <> 1
        THROW 51362, ''The Date--Date picker ExtraAttributes XML has an unexpected structure.'', 1;

    CREATE TABLE #DatePickerAttributes
    (
        Ordinal int NOT NULL PRIMARY KEY,
        AttributeId bigint NULL,
        Code nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL UNIQUE,
        Name nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL,
        DataType nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL,
        DefaultValue nvarchar(100) COLLATE DATABASE_DEFAULT NULL,
        Usage nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL
    );

    INSERT #DatePickerAttributes
        (Ordinal, Code, Name, DataType, DefaultValue, Usage)
    VALUES
        (1, N''AllowNull'',    N''Allow Null'',    N''boolean'',  N''false'', N''FieldManager.AdvancedInformation''),
        (2, N''DateFormat'',   N''Date Format'',   N''dropDownList'', NULL, N''FieldManager.AdvancedInformation''),
        (3, N''DefaultValue'', N''Default Value'', N''Datetime'', NULL,     N''FieldManager.AdvancedInformation''),
        (4, N''Required'',     N''Required'',      N''boolean'',  N''false'', N''FieldManager.AdvancedInformation''),
        (5, N''Visible'',      N''Visible'',       N''boolean'',  N''true'',  N''FieldManager.ExtraAttributes'');

    IF @oldAttributes IS NOT NULL AND EXISTS
    (
        SELECT 1
        FROM @oldAttributes.nodes(''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute'') AS A(Node)
        JOIN #DatePickerAttributes AS d
          ON LOWER(A.Node.value(''(Code/text())[1]'', ''nvarchar(100)'')) = LOWER(d.Code)
        GROUP BY d.Code HAVING COUNT(*) > 1
    )
        THROW 51363, ''The Date--Date picker XML contains duplicate setting codes.'', 1;

    IF @oldAttributes IS NOT NULL
        UPDATE d SET AttributeId = A.Node.value(''(AttributeId/text())[1]'', ''bigint'')
        FROM #DatePickerAttributes AS d
        JOIN @oldAttributes.nodes(''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute'') AS A(Node)
          ON LOWER(A.Node.value(''(Code/text())[1]'', ''nvarchar(100)'')) = LOWER(d.Code);

    DECLARE @lastAttributeId bigint;
    ;WITH Parsed AS
    (
        SELECT TRY_CONVERT(xml, ExtraAttributes) AS AttributesXml
        FROM dbo.SycEntityObjectTypes WHERE ExtraAttributes IS NOT NULL
    )
    SELECT @lastAttributeId = COALESCE(MAX(
        A.Node.value(''(AttributeId/text())[1]'', ''bigint'')), 0)
    FROM Parsed
    CROSS APPLY AttributesXml.nodes(
        ''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute'') AS A(Node);

    ;WITH Missing AS
    (
        SELECT Ordinal, ROW_NUMBER() OVER (ORDER BY Ordinal) AS SequenceNo
        FROM #DatePickerAttributes WHERE AttributeId IS NULL
    )
    UPDATE d SET AttributeId = @lastAttributeId + m.SequenceNo
    FROM #DatePickerAttributes AS d JOIN Missing AS m ON m.Ordinal = d.Ordinal;

    DECLARE @newAttributes xml;
    SELECT @newAttributes =
    (
        SELECT
        (
            SELECT AttributeId, Code, Name, Name AS Description, DataType,
                   N'''' AS Width, 0 AS Decimals,
                   COALESCE(DefaultValue, N'''') AS DefaultValue,
                   Usage, N''false'' AS IsLookup,
                   N'''' AS EntityObjectTypeCode,
                   N''false'' AS AllowAddNew,
                   N''false'' AS AcceptMultipleValues,
                   N'''' AS ValidEntries,
                   N''false'' AS IsVariation,
                   N''false'' AS IsAdvancedSearch
            FROM #DatePickerAttributes ORDER BY Ordinal
            FOR XML PATH(''ExtraAttribute''), TYPE
        )
        FOR XML PATH(''ExtraAttributes''), ROOT(''ItemExtraAttributes''), TYPE
    );

    UPDATE dbo.SycEntityObjectTypes
    SET ExtraAttributes = CONVERT(nvarchar(max), @newAttributes)
    WHERE Id = @dateTypeId;

    DROP TABLE #DatePickerAttributes;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
';
    PRINT N'Running 20261016_SeedRemainingFieldTypeSettings.sql';
    EXEC sys.sp_executesql N'-- Field Manager settings for Numeric input, Currency, Dropdown and Checkbox.
-- Each field type owns independent AppFields definitions and AppTableFields snapshots.
-- The type XML is replaced with the settings in the Iteration 51 design.
-- Safe to rerun: existing definitions, revisions and matching snapshots are kept.
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N''dbo.AppFields'', N''U'') IS NULL
        OR OBJECT_ID(N''dbo.AppFieldsHistory'', N''U'') IS NULL
        OR OBJECT_ID(N''dbo.AppTableFields'', N''U'') IS NULL
        OR COL_LENGTH(N''dbo.AppFields'', N''FieldDefinitionKey'') IS NULL
        OR COL_LENGTH(N''dbo.AppFields'', N''EntitySycObjectId'') IS NULL
        OR COL_LENGTH(N''dbo.AppTableFields'', N''SourceAppFieldId'') IS NULL
        OR COL_LENGTH(N''dbo.AppFieldsHistory'', N''FieldDefinitionKey'') IS NULL
        THROW 51400, ''Apply the current Field Manager schema before seeding field type settings.'', 1;

    IF (SELECT COUNT(*) FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0) <> 1
        THROW 51401, ''Expected one active Field object.'', 1;
    DECLARE @fieldObjectId bigint = (SELECT Id FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0);

    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND IsDeleted = 0) <> 1
        THROW 51402, ''Expected one active Field type root.'', 1;
    DECLARE @fieldRootId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND IsDeleted = 0);
    -- This older cumulative script also runs after the later String--Chips
    -- correction. Accept that promoted value type on subsequent seed runs.
    DECLARE @chipsTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''SC'' AND TenantId IS NULL AND IsDeleted = 0);

    CREATE TABLE #OwnerTypes
    (
        TypeCode nvarchar(50) COLLATE DATABASE_DEFAULT NOT NULL PRIMARY KEY,
        TypeName nvarchar(250) COLLATE DATABASE_DEFAULT NOT NULL,
        TypeId bigint NULL
    );
    INSERT #OwnerTypes (TypeCode, TypeName) VALUES
        (N''IN'', N''Integer--Numeric input''),
        (N''IC'', N''Integer--Currency''),
        (N''LD'', N''String--Dropdown''),
        (N''BOOLEAN'', N''Boolean--Checkbox'');

    UPDATE o SET TypeId = t.Id
    FROM #OwnerTypes AS o
    JOIN dbo.SycEntityObjectTypes AS t ON t.ObjectId = @fieldObjectId
        AND t.ParentId = @fieldRootId AND t.Code = o.TypeCode
        AND (t.Name = o.TypeName OR (o.TypeCode = N''LD'' AND t.Name = N''List--Dropdown'')) AND t.IsDeleted = 0;
    IF EXISTS (SELECT 1 FROM #OwnerTypes WHERE TypeId IS NULL)
       OR EXISTS (SELECT 1 FROM #OwnerTypes o JOIN dbo.SycEntityObjectTypes t
          ON t.ObjectId = @fieldObjectId AND t.ParentId = @fieldRootId
         AND t.Code = o.TypeCode AND (t.Name = o.TypeName OR (o.TypeCode = N''LD'' AND t.Name = N''List--Dropdown'')) AND t.IsDeleted = 0
          GROUP BY o.TypeCode HAVING COUNT(*) <> 1)
        THROW 51403, ''A required Field Manager field type is missing or duplicated.'', 1;

    CREATE TABLE #Settings
    (
        OwnerCode nvarchar(50) COLLATE DATABASE_DEFAULT NOT NULL,
        Ordinal int NOT NULL,
        FieldName nvarchar(250) COLLATE DATABASE_DEFAULT NOT NULL,
        XmlName nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL,
        SettingTypeCode nvarchar(50) COLLATE DATABASE_DEFAULT NOT NULL,
        XmlDataType nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL,
        [Section] nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL,
        DefaultValue nvarchar(2000) COLLATE DATABASE_DEFAULT NULL,
        AllowNull bit NOT NULL,
        Required bit NOT NULL,
        OwnerTypeId bigint NULL,
        FieldTypeId bigint NULL,
        AttributeId bigint NULL,
        CONSTRAINT PK_SeedRemainingSettings PRIMARY KEY (OwnerCode, Ordinal),
        CONSTRAINT UQ_SeedRemainingSettings UNIQUE (OwnerCode, FieldName)
    );
    INSERT #Settings (OwnerCode, Ordinal, FieldName, XmlName,
        SettingTypeCode, XmlDataType, [Section], DefaultValue, AllowNull, Required)
    VALUES
        (N''IN'', 1, N''AllowNull'', N''Allow Null'', N''BOOLEAN'', N''boolean'', N''AdvancedInformation'', N''false'', 0, 1),
        (N''IN'', 2, N''Decimals'', N''Decimals'', N''IN'', N''Numeric'', N''AdvancedInformation'', N''0'', 1, 0),
        (N''IN'', 3, N''DefaultValue'', N''Default Value'', N''IN'', N''Numeric'', N''AdvancedInformation'', NULL, 1, 0),
        (N''IN'', 4, N''Required'', N''Required'', N''BOOLEAN'', N''boolean'', N''AdvancedInformation'', N''false'', 0, 1),
        (N''IN'', 5, N''Visible'', N''Visible'', N''BOOLEAN'', N''boolean'', N''ExtraAttributes'', N''true'', 0, 1),
        (N''IN'', 6, N''Editable'', N''Editable'', N''BOOLEAN'', N''boolean'', N''ExtraAttributes'', N''true'', 0, 1),
        (N''IC'', 1, N''AllowNull'', N''Allow Null'', N''BOOLEAN'', N''boolean'', N''AdvancedInformation'', N''false'', 0, 1),
        (N''IC'', 2, N''Decimals'', N''Decimals'', N''IN'', N''Numeric'', N''AdvancedInformation'', N''2'', 1, 0),
        (N''IC'', 3, N''DefaultValue'', N''Default Value'', N''IC'', N''Numeric'', N''AdvancedInformation'', NULL, 1, 0),
        (N''IC'', 4, N''Required'', N''Required'', N''BOOLEAN'', N''boolean'', N''AdvancedInformation'', N''false'', 0, 1),
        (N''IC'', 5, N''Visible'', N''Visible'', N''BOOLEAN'', N''boolean'', N''ExtraAttributes'', N''true'', 0, 1),
        (N''IC'', 6, N''Editable'', N''Editable'', N''BOOLEAN'', N''boolean'', N''ExtraAttributes'', N''true'', 0, 1),
        (N''LD'', 1, N''AllowNull'', N''Allow Null'', N''BOOLEAN'', N''boolean'', N''AdvancedInformation'', N''false'', 0, 1),
        (N''LD'', 2, N''AllowMultiSelect'', N''Multi-Select'', N''BOOLEAN'', N''boolean'', N''AdvancedInformation'', N''false'', 0, 1),
        -- The later cumulative seed promotes this setting to String--Chips,
        -- which does not exist yet when this migration first runs.
        (N''LD'', 3, N''DropdownOptions'', N''Dropdown Options'', N''LD'', N''chips'', N''AdvancedInformation'', NULL, 1, 0),
        (N''LD'', 4, N''Required'', N''Required'', N''BOOLEAN'', N''boolean'', N''AdvancedInformation'', N''false'', 0, 1),
        (N''LD'', 5, N''Visible'', N''Visible'', N''BOOLEAN'', N''boolean'', N''ExtraAttributes'', N''true'', 0, 1),
        (N''BOOLEAN'', 1, N''DefaultValue'', N''Default Value'', N''BOOLEAN'', N''boolean'', N''AdvancedInformation'', N''false'', 1, 0),
        (N''BOOLEAN'', 2, N''Required'', N''Required'', N''BOOLEAN'', N''boolean'', N''AdvancedInformation'', N''false'', 0, 1),
        (N''BOOLEAN'', 3, N''Visible'', N''Visible'', N''BOOLEAN'', N''boolean'', N''ExtraAttributes'', N''true'', 0, 1);

    UPDATE s SET OwnerTypeId = o.TypeId, FieldTypeId = t.Id
    FROM #Settings AS s
    JOIN #OwnerTypes AS o ON o.TypeCode = s.OwnerCode
    LEFT JOIN dbo.SycEntityObjectTypes AS t ON t.ObjectId = @fieldObjectId
        AND t.ParentId = @fieldRootId AND t.Code = s.SettingTypeCode
        AND t.IsDeleted = 0;
    IF EXISTS (SELECT 1 FROM #Settings WHERE FieldTypeId IS NULL)
       OR EXISTS (SELECT 1 FROM #Settings s JOIN dbo.SycEntityObjectTypes t
          ON t.ObjectId = @fieldObjectId AND t.ParentId = @fieldRootId
         AND t.Code = s.SettingTypeCode AND t.IsDeleted = 0
          GROUP BY s.OwnerCode, s.Ordinal HAVING COUNT(*) <> 1)
        THROW 51404, ''A setting value type is missing or duplicated.'', 1;

    IF EXISTS (SELECT 1 FROM #Settings s JOIN dbo.AppFields f
        ON f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = s.OwnerTypeId
       AND f.TenantId IS NULL AND f.FieldName = s.FieldName AND f.IsDeleted = 0
        WHERE (f.FieldTypeId <> s.FieldTypeId
           AND NOT (s.OwnerCode = N''LD'' AND s.FieldName = N''DropdownOptions''
                    AND f.FieldTypeId = @chipsTypeId))
           OR f.FieldLevelCode NOT IN (N''System'', N''Application'')
           OR f.IsStandard <> 1 OR f.IsExtraField <> 0)
        THROW 51405, ''An existing setting definition conflicts with the seed.'', 1;
    IF EXISTS (SELECT 1 FROM #Settings s JOIN dbo.AppFields f
        ON f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = s.OwnerTypeId
       AND f.TenantId IS NULL AND f.FieldName = s.FieldName AND f.IsDeleted = 0
        GROUP BY s.OwnerCode, s.FieldName HAVING COUNT(*) > 1)
        THROW 51406, ''A field type has duplicate active setting definitions.'', 1;

    ;WITH Missing AS
    (
        SELECT s.*, ROW_NUMBER() OVER (PARTITION BY s.FieldTypeId
            ORDER BY s.OwnerCode, s.Ordinal) AS NewOrdinal
        FROM #Settings AS s
        WHERE NOT EXISTS (SELECT 1 FROM dbo.AppFields f
            WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = s.OwnerTypeId
              AND f.TenantId IS NULL AND f.FieldName = s.FieldName AND f.IsDeleted = 0)
    )
    SELECT m.OwnerCode, m.Ordinal, m.FieldName, m.SettingTypeCode,
           m.[Section], m.DefaultValue, m.AllowNull, m.Required,
           m.OwnerTypeId, m.FieldTypeId,
           COALESCE((SELECT MAX(TRY_CONVERT(int, RIGHT(f.FieldCode, 4)))
               FROM dbo.AppFields f WHERE f.FieldTypeId = m.FieldTypeId
                 AND LEN(f.FieldCode) = 11
                 AND SUBSTRING(f.FieldCode, 3, 1) IN (N''S'', N''A'', N''T'')), 0)
               + m.NewOrdinal AS NextSequence
    INTO #MissingSettings FROM Missing AS m;
    IF EXISTS (SELECT 1 FROM #MissingSettings WHERE NextSequence > 9999)
        THROW 51407, ''A setting value type has exhausted its four-digit code sequence.'', 1;

    INSERT dbo.AppFields
        (TenantId, SourceFieldId, SycObjectId, EntitySycObjectId, FieldCode, FieldName,
         Description, FieldTypeId, WidgetTypeId, FieldLevelId, FieldStatusId,
         FieldLevelCode, FieldStatusCode, TrackingNo, CurrentRevisionNo,
         IsStandard, IsExtraField, IsHidden, AllowNull, [Length], Decimals,
         DefaultValue, DateFormat, TimeFormat, AllowMultiSelect, Required, Visible,
         Editable, Usage, CreationTime, CreatorUserId, LastModificationTime,
         LastModifierUserId, IsDeleted, DeleterUserId, DeletionTime)
    SELECT NULL, NULL, @fieldObjectId, m.OwnerTypeId,
           LEFT(m.SettingTypeCode, 2) + N''S'' + LEFT(UPPER(m.FieldName) + N''____'', 4)
               + RIGHT(N''0000'' + CONVERT(nvarchar(10), m.NextSequence), 4),
           m.FieldName, N''Field Manager '' + o.TypeName + N'' '' + m.[Section] + N'' setting'',
           m.FieldTypeId, NULL, NULL, NULL, N''System'', N''Active'', NULL, N''00'',
           1, 0, 0, m.AllowNull, NULL, NULL, m.DefaultValue,
           NULL, NULL, CASE WHEN m.FieldName = N''DropdownOptions'' THEN 1 ELSE 0 END,
           m.Required, 1, 1, N''FieldManager.'' + m.[Section],
           SYSUTCDATETIME(), NULL, NULL, NULL, 0, NULL, NULL
    FROM #MissingSettings AS m JOIN #OwnerTypes AS o ON o.TypeId = m.OwnerTypeId;

    IF EXISTS (SELECT 1 FROM #Settings s OUTER APPLY
        (SELECT COUNT(*) AS Cnt FROM dbo.AppFields f
         WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = s.OwnerTypeId
           AND f.TenantId IS NULL AND f.FieldName = s.FieldName
            AND (f.FieldTypeId = s.FieldTypeId
                 OR (s.OwnerCode = N''LD'' AND s.FieldName = N''DropdownOptions''
                     AND f.FieldTypeId = @chipsTypeId))
            AND f.IsDeleted = 0) matches
        WHERE matches.Cnt <> 1)
        THROW 51408, ''Expected one active definition per field type setting.'', 1;

    -- Only a legacy assignment pointing at another definition is repointed.
    -- Matching snapshots retain their applied revision and values.
    UPDATE a SET
        FieldDefinitionKey = f.FieldDefinitionKey,
        FieldCode = f.FieldCode,
        AppliedRevisionNo = f.CurrentRevisionNo,
        SourceAppFieldId = f.Id,
        FieldTenantId = f.TenantId,
        SourceFieldId = f.SourceFieldId,
        DefinitionSycObjectId = f.SycObjectId,
        EntitySycObjectId = f.EntitySycObjectId,
        Description = f.Description,
        FieldTypeId = f.FieldTypeId,
        WidgetTypeId = f.WidgetTypeId,
        FieldLevelId = f.FieldLevelId,
        FieldStatusId = f.FieldStatusId,
        FieldLevelCode = f.FieldLevelCode,
        FieldStatusCode = f.FieldStatusCode,
        TrackingNo = f.TrackingNo,
        IsStandard = f.IsStandard,
        IsExtraField = f.IsExtraField,
        IsHidden = f.IsHidden,
        AllowNull = f.AllowNull,
        [Length] = f.[Length],
        Decimals = f.Decimals,
        DefaultValue = f.DefaultValue,
        DateFormat = f.DateFormat,
        TimeFormat = f.TimeFormat,
        AllowMultiSelect = f.AllowMultiSelect,
        Required = f.Required,
        Visible = f.Visible,
        Editable = f.Editable,
        SourceAttributeId = f.SourceAttributeId,
        SourceDataType = f.SourceDataType,
        SourceEntityObjectTypeId = f.SourceEntityObjectTypeId,
        EntityObjectTypeCode = f.EntityObjectTypeCode,
        Usage = f.Usage,
        IsLookup = f.IsLookup,
        IsVariation = f.IsVariation,
        IsAdvancedSearch = f.IsAdvancedSearch,
        AcceptMultipleValues = f.AcceptMultipleValues,
        AllowAddNew = f.AllowAddNew,
        FieldCreationTime = f.CreationTime,
        FieldCreatorUserId = f.CreatorUserId,
        FieldLastModificationTime = f.LastModificationTime,
        FieldLastModifierUserId = f.LastModifierUserId,
        FieldIsDeleted = f.IsDeleted,
        FieldDeleterUserId = f.DeleterUserId,
        FieldDeletionTime = f.DeletionTime
    FROM dbo.AppTableFields AS a
    JOIN #Settings AS s ON s.OwnerTypeId = a.SycEntityObjectTypeId
        AND s.FieldName = a.FieldName
    JOIN dbo.AppFields AS f ON f.SycObjectId = @fieldObjectId
        AND f.EntitySycObjectId = s.OwnerTypeId AND f.TenantId IS NULL
        AND f.FieldName = s.FieldName AND f.IsDeleted = 0
        AND (f.FieldTypeId = s.FieldTypeId
             OR (s.OwnerCode = N''LD'' AND s.FieldName = N''DropdownOptions''
                 AND f.FieldTypeId = @chipsTypeId))
    WHERE a.SycObjectId = @fieldObjectId AND a.TenantId IS NULL
      AND a.FieldDefinitionKey <> f.FieldDefinitionKey;

    INSERT dbo.AppTableFields
        (TenantId, FieldDefinitionKey, FieldCode, AppliedRevisionNo, SycObjectId,
         SycEntityObjectTypeId, SourceAppFieldId, FieldTenantId, SourceFieldId,
         DefinitionSycObjectId, EntitySycObjectId, FieldName, Description,
         FieldTypeId, WidgetTypeId, FieldLevelId, FieldStatusId, FieldLevelCode,
         FieldStatusCode, TrackingNo, IsStandard, IsExtraField, IsHidden,
         AllowNull, [Length], Decimals, DefaultValue, DateFormat, TimeFormat,
         AllowMultiSelect, Required, Visible, Editable, SourceAttributeId,
         SourceDataType, SourceEntityObjectTypeId, EntityObjectTypeCode, Usage,
         IsLookup, IsVariation, IsAdvancedSearch, AcceptMultipleValues, AllowAddNew,
         FieldCreationTime, FieldCreatorUserId, FieldLastModificationTime,
         FieldLastModifierUserId, FieldIsDeleted, FieldDeleterUserId,
         FieldDeletionTime, CreationTime, CreatorUserId)
    SELECT f.TenantId, f.FieldDefinitionKey, f.FieldCode, f.CurrentRevisionNo,
           @fieldObjectId, s.OwnerTypeId, f.Id, f.TenantId, f.SourceFieldId,
           f.SycObjectId, f.EntitySycObjectId, f.FieldName, f.Description,
           f.FieldTypeId, f.WidgetTypeId, f.FieldLevelId, f.FieldStatusId,
           f.FieldLevelCode, f.FieldStatusCode, f.TrackingNo, f.IsStandard,
           f.IsExtraField, f.IsHidden, f.AllowNull, f.[Length], f.Decimals,
           f.DefaultValue, f.DateFormat, f.TimeFormat, f.AllowMultiSelect,
           f.Required, f.Visible, f.Editable, f.SourceAttributeId,
           f.SourceDataType, f.SourceEntityObjectTypeId, f.EntityObjectTypeCode,
           f.Usage, f.IsLookup, f.IsVariation, f.IsAdvancedSearch,
           f.AcceptMultipleValues, f.AllowAddNew, f.CreationTime, f.CreatorUserId,
           f.LastModificationTime, f.LastModifierUserId, f.IsDeleted,
           f.DeleterUserId, f.DeletionTime, SYSUTCDATETIME(), NULL
    FROM #Settings AS s
    JOIN dbo.AppFields AS f ON f.SycObjectId = @fieldObjectId
        AND f.EntitySycObjectId = s.OwnerTypeId AND f.TenantId IS NULL
        AND f.FieldName = s.FieldName AND f.IsDeleted = 0
        AND (f.FieldTypeId = s.FieldTypeId
             OR (s.OwnerCode = N''LD'' AND s.FieldName = N''DropdownOptions''
                 AND f.FieldTypeId = @chipsTypeId))
    WHERE NOT EXISTS (SELECT 1 FROM dbo.AppTableFields a
        WHERE a.TenantId IS NULL AND a.SycObjectId = @fieldObjectId
          AND a.SycEntityObjectTypeId = s.OwnerTypeId AND a.FieldName = s.FieldName);

    IF EXISTS (SELECT 1 FROM #Settings s OUTER APPLY
        (SELECT COUNT(*) AS Cnt FROM dbo.AppTableFields a
         WHERE a.TenantId IS NULL AND a.SycObjectId = @fieldObjectId
           AND a.SycEntityObjectTypeId = s.OwnerTypeId
           AND a.FieldName = s.FieldName) matches
        WHERE matches.Cnt <> 1)
        THROW 51409, ''Expected one assignment per field type setting.'', 1;
    IF EXISTS (SELECT 1 FROM #Settings s JOIN dbo.AppFields f
        ON f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = s.OwnerTypeId
       AND f.TenantId IS NULL AND f.FieldName = s.FieldName AND f.IsDeleted = 0
        JOIN dbo.AppTableFields a ON a.SycObjectId = @fieldObjectId
       AND a.SycEntityObjectTypeId = s.OwnerTypeId AND a.TenantId IS NULL
       AND a.FieldName = s.FieldName
        WHERE a.FieldDefinitionKey <> f.FieldDefinitionKey)
        THROW 51410, ''A setting assignment points to a different definition.'', 1;

    DECLARE @historyColumns nvarchar(max), @historyValues nvarchar(max), @historySql nvarchar(max);
    SELECT @historyColumns = STRING_AGG(CAST(QUOTENAME(c.name) AS nvarchar(max)), N'','')
            WITHIN GROUP (ORDER BY c.column_id),
           @historyValues = STRING_AGG(CAST(N''f.'' + QUOTENAME(c.name) AS nvarchar(max)), N'','')
            WITHIN GROUP (ORDER BY c.column_id)
    FROM sys.columns c
    JOIN sys.columns h ON h.object_id = OBJECT_ID(N''dbo.AppFieldsHistory'')
        AND h.name = c.name
    WHERE c.object_id = OBJECT_ID(N''dbo.AppFields'') AND c.name <> N''Id'';
    SET @historySql = N''INSERT dbo.AppFieldsHistory
        (AppFieldId, RevisionNo, ChangeType, ChangedAt, '' + @historyColumns + N'')
    SELECT f.Id, f.CurrentRevisionNo, N''''Create'''', SYSUTCDATETIME(), ''
        + @historyValues + N''
    FROM dbo.AppFields f JOIN #Settings s
      ON s.OwnerTypeId = f.EntitySycObjectId AND s.FieldName = f.FieldName
     AND (s.FieldTypeId = f.FieldTypeId
          OR (s.OwnerCode = N''''LD'''' AND s.FieldName = N''''DropdownOptions''''
              AND f.FieldTypeId = @chipsTypeId))
    WHERE f.SycObjectId = @objectId AND f.TenantId IS NULL AND f.IsDeleted = 0
      AND NOT EXISTS (SELECT 1 FROM dbo.AppFieldsHistory h
          WHERE h.AppFieldId = f.Id AND h.RevisionNo = f.CurrentRevisionNo);'';
    EXEC sys.sp_executesql @historySql,
        N''@objectId bigint, @chipsTypeId bigint'',
        @objectId = @fieldObjectId, @chipsTypeId = @chipsTypeId;

    -- Preserve attribute IDs for matching codes, including the old typo
    -- NoOfDecmials -> Decimals on Numeric input. Allocate new IDs globally.
    DECLARE @lastAttributeId bigint;
    ;WITH Parsed AS
    (
        SELECT TRY_CONVERT(xml, ExtraAttributes) AS AttributesXml
        FROM dbo.SycEntityObjectTypes WHERE ExtraAttributes IS NOT NULL
    )
    SELECT @lastAttributeId = COALESCE(MAX(
        A.Node.value(''(AttributeId/text())[1]'', ''bigint'')), 0)
    FROM Parsed
    CROSS APPLY AttributesXml.nodes(
        ''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute'') AS A(Node);

    DECLARE @ownerCode nvarchar(50), @ownerTypeId bigint;
    DECLARE @oldAttributes xml, @newAttributes xml;
    DECLARE owner_cursor CURSOR LOCAL FAST_FORWARD FOR
        SELECT TypeCode, TypeId FROM #OwnerTypes ORDER BY TypeCode;
    OPEN owner_cursor;
    FETCH NEXT FROM owner_cursor INTO @ownerCode, @ownerTypeId;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        SELECT @oldAttributes = TRY_CONVERT(xml, ExtraAttributes)
        FROM dbo.SycEntityObjectTypes WITH (UPDLOCK, HOLDLOCK) WHERE Id = @ownerTypeId;
        IF EXISTS (SELECT 1 FROM dbo.SycEntityObjectTypes
            WHERE Id = @ownerTypeId AND ExtraAttributes IS NOT NULL)
            AND @oldAttributes IS NULL
            THROW 51411, ''A field type has invalid ExtraAttributes XML.'', 1;
        IF @oldAttributes IS NOT NULL
           AND @oldAttributes.exist(''/ItemExtraAttributes/ExtraAttributes'') <> 1
            THROW 51412, ''A field type has an unexpected ExtraAttributes XML structure.'', 1;

        IF @oldAttributes IS NOT NULL
        BEGIN
            IF EXISTS
            (
                SELECT s.FieldName
                FROM #Settings AS s
                JOIN @oldAttributes.nodes(''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute'') AS A(Node)
                  ON LOWER(A.Node.value(''(Code/text())[1]'', ''nvarchar(100)'')) = LOWER(s.FieldName)
                  OR (s.OwnerCode = N''IN'' AND s.FieldName = N''Decimals''
                      AND LOWER(A.Node.value(''(Code/text())[1]'', ''nvarchar(100)'')) = N''noofdecmials'')
                WHERE s.OwnerCode = @ownerCode
                GROUP BY s.FieldName HAVING COUNT(*) > 1
            ) THROW 51413, ''A field type XML contains duplicate setting codes.'', 1;

            UPDATE s SET AttributeId = A.Node.value(''(AttributeId/text())[1]'', ''bigint'')
            FROM #Settings AS s
            JOIN @oldAttributes.nodes(''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute'') AS A(Node)
              ON LOWER(A.Node.value(''(Code/text())[1]'', ''nvarchar(100)'')) = LOWER(s.FieldName)
              OR (s.OwnerCode = N''IN'' AND s.FieldName = N''Decimals''
                  AND LOWER(A.Node.value(''(Code/text())[1]'', ''nvarchar(100)'')) = N''noofdecmials'')
            WHERE s.OwnerCode = @ownerCode;
        END;

        ;WITH Missing AS
        (
            SELECT OwnerCode, Ordinal, ROW_NUMBER() OVER (ORDER BY Ordinal) AS SequenceNo
            FROM #Settings WHERE OwnerCode = @ownerCode AND AttributeId IS NULL
        )
        UPDATE s SET AttributeId = @lastAttributeId + m.SequenceNo
        FROM #Settings AS s JOIN Missing AS m
            ON m.OwnerCode = s.OwnerCode AND m.Ordinal = s.Ordinal;
        SELECT @lastAttributeId = CASE WHEN MAX(AttributeId) > @lastAttributeId
            THEN MAX(AttributeId) ELSE @lastAttributeId END
        FROM #Settings WHERE OwnerCode = @ownerCode;

        SELECT @newAttributes =
        (
            SELECT
            (
                SELECT AttributeId, FieldName AS Code, XmlName AS Name,
                       XmlName AS Description, XmlDataType AS DataType,
                       N'''' AS Width,
                       CASE WHEN OwnerCode = N''IC'' AND FieldName = N''DefaultValue''
                            THEN 2 ELSE 0 END AS Decimals,
                       COALESCE(DefaultValue, N'''') AS DefaultValue,
                       N''FieldManager.'' + [Section] AS Usage,
                       N''false'' AS IsLookup,
                       N'''' AS EntityObjectTypeCode,
                       N''false'' AS AllowAddNew,
                       N''false'' AS AcceptMultipleValues,
                       N'''' AS ValidEntries,
                       N''false'' AS IsVariation,
                       N''false'' AS IsAdvancedSearch
                FROM #Settings WHERE OwnerCode = @ownerCode ORDER BY Ordinal
                FOR XML PATH(''ExtraAttribute''), TYPE
            )
            FOR XML PATH(''ExtraAttributes''), ROOT(''ItemExtraAttributes''), TYPE
        );
        UPDATE dbo.SycEntityObjectTypes
        SET ExtraAttributes = CONVERT(nvarchar(max), @newAttributes)
        WHERE Id = @ownerTypeId;

        FETCH NEXT FROM owner_cursor INTO @ownerCode, @ownerTypeId;
    END;
    CLOSE owner_cursor;
    DEALLOCATE owner_cursor;

    DROP TABLE #MissingSettings;
    DROP TABLE #Settings;
    DROP TABLE #OwnerTypes;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
';
    PRINT N'Running 20261018_SeedSingleValueFieldSettings.sql';
    EXEC sys.sp_executesql N'-- Run after FieldValidEntries. This is an idempotent host seed script;
-- the 20261016 migration resources remain unchanged for migration replay.
IF COL_LENGTH(N''dbo.AppFieldSettingValues'', N''Value'') IS NULL
   OR COL_LENGTH(N''dbo.AppFieldHistorySettingValues'', N''Value'') IS NULL
   OR COL_LENGTH(N''dbo.AppTableFieldSettingValues'', N''Value'') IS NULL
    THROW 51131, ''Apply the single setting Value migration before seeding.'', 1;

INSERT dbo.AppFieldSettingValues
    (TenantId, AppFieldId, SettingFieldId, SettingFieldCode, SettingFieldName, [Value])
SELECT f.TenantId, f.Id, s.Id, s.FieldCode, s.FieldName, v.[Value]
FROM dbo.AppFields AS f
CROSS APPLY (VALUES
    (N''DefaultValue'', f.DefaultValue),
    (N''DateFormat'', f.DateFormat),
    (N''TimeFormat'', f.TimeFormat),
    (N''Length'', CONVERT(nvarchar(2000), f.[Length])),
    (N''Decimals'', CONVERT(nvarchar(2000), f.Decimals)),
    (N''AllowNull'', CASE WHEN f.AllowNull = 1 THEN N''true'' ELSE N''false'' END),
    (N''AllowMultiSelect'', CASE WHEN f.AllowMultiSelect = 1 THEN N''true'' ELSE N''false'' END),
    (N''Required'', CASE WHEN f.Required = 1 THEN N''true'' ELSE N''false'' END),
    (N''Visible'', CASE WHEN f.Visible = 1 THEN N''true'' ELSE N''false'' END),
    (N''Editable'', CASE WHEN f.Editable = 1 THEN N''true'' ELSE N''false'' END)
) AS v(FieldName, [Value])
JOIN dbo.AppFields AS s ON s.EntitySycObjectId = f.FieldTypeId
    AND s.SycObjectId IS NOT NULL AND s.TenantId IS NULL AND s.IsDeleted = 0
    AND s.FieldName = v.FieldName
WHERE f.SycObjectId IS NULL AND v.[Value] IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM dbo.AppFieldSettingValues AS old
      WHERE old.AppFieldId = f.Id AND old.SettingFieldId = s.Id);

INSERT dbo.AppFieldHistorySettingValues
    (AppFieldHistoryId, SettingFieldId, SettingFieldCode, SettingFieldName, [Value])
SELECT h.Id, s.Id, s.FieldCode, s.FieldName, v.[Value]
FROM dbo.AppFieldsHistory AS h
CROSS APPLY (VALUES
    (N''DefaultValue'', h.DefaultValue),
    (N''DateFormat'', h.DateFormat),
    (N''TimeFormat'', h.TimeFormat),
    (N''Length'', CONVERT(nvarchar(2000), h.[Length])),
    (N''Decimals'', CONVERT(nvarchar(2000), h.Decimals)),
    (N''AllowNull'', CASE WHEN h.AllowNull = 1 THEN N''true'' ELSE N''false'' END),
    (N''AllowMultiSelect'', CASE WHEN h.AllowMultiSelect = 1 THEN N''true'' ELSE N''false'' END),
    (N''Required'', CASE WHEN h.Required = 1 THEN N''true'' ELSE N''false'' END),
    (N''Visible'', CASE WHEN h.Visible = 1 THEN N''true'' ELSE N''false'' END),
    (N''Editable'', CASE WHEN h.Editable = 1 THEN N''true'' ELSE N''false'' END)
) AS v(FieldName, [Value])
JOIN dbo.AppFields AS s ON s.EntitySycObjectId = h.FieldTypeId
    AND s.SycObjectId IS NOT NULL AND s.TenantId IS NULL AND s.IsDeleted = 0
    AND s.FieldName = v.FieldName
WHERE h.SycObjectId IS NULL AND v.[Value] IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM dbo.AppFieldHistorySettingValues AS old
      WHERE old.AppFieldHistoryId = h.Id AND old.SettingFieldId = s.Id);

INSERT dbo.AppTableFieldSettingValues
    (AppTableFieldId, SettingFieldId, SettingFieldCode, SettingFieldName, [Value])
SELECT a.Id, s.Id, s.FieldCode, s.FieldName, v.[Value]
FROM dbo.AppTableFields AS a
CROSS APPLY (VALUES
    (N''DefaultValue'', a.DefaultValue),
    (N''DateFormat'', a.DateFormat),
    (N''TimeFormat'', a.TimeFormat),
    (N''Length'', CONVERT(nvarchar(2000), a.[Length])),
    (N''Decimals'', CONVERT(nvarchar(2000), a.Decimals)),
    (N''AllowNull'', CASE WHEN a.AllowNull = 1 THEN N''true'' ELSE N''false'' END),
    (N''AllowMultiSelect'', CASE WHEN a.AllowMultiSelect = 1 THEN N''true'' ELSE N''false'' END),
    (N''Required'', CASE WHEN a.Required = 1 THEN N''true'' ELSE N''false'' END),
    (N''Visible'', CASE WHEN a.Visible = 1 THEN N''true'' ELSE N''false'' END),
    (N''Editable'', CASE WHEN a.Editable = 1 THEN N''true'' ELSE N''false'' END)
) AS v(FieldName, [Value])
JOIN dbo.AppFields AS s ON s.EntitySycObjectId = a.FieldTypeId
    AND s.SycObjectId IS NOT NULL AND s.TenantId IS NULL AND s.IsDeleted = 0
    AND s.FieldName = v.FieldName
WHERE a.DefinitionSycObjectId IS NULL AND v.[Value] IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM dbo.AppTableFieldSettingValues AS old
      WHERE old.AppTableFieldId = a.Id AND old.SettingFieldId = s.Id);

UPDATE setting
SET setting.ValidEntries = N''yyyy-MM-dd|MM/dd/yyyy|dd/MM/yyyy''
FROM dbo.AppFields AS setting
JOIN dbo.SycEntityObjectTypes AS fieldType ON fieldType.Id = setting.EntitySycObjectId
JOIN dbo.SydObjects AS fieldObject ON fieldObject.Id = setting.SycObjectId
WHERE fieldType.Code = N''DP'' AND fieldObject.Code = N''FIELD''
  AND setting.FieldName = N''DateFormat'' AND setting.TenantId IS NULL
  AND setting.IsDeleted = 0 AND setting.ValidEntries IS NULL;

-- Keep the applied Field Manager definition self-contained for extra-attribute APIs.
UPDATE assignment
SET assignment.ValidEntries = setting.ValidEntries,
    assignment.SourceDataType = N''dropDownList''
FROM dbo.AppTableFields AS assignment
JOIN dbo.AppFields AS setting
  ON setting.FieldDefinitionKey = assignment.FieldDefinitionKey
JOIN dbo.SycEntityObjectTypes AS ownerType
  ON ownerType.Id = setting.EntitySycObjectId
JOIN dbo.SydObjects AS fieldObject ON fieldObject.Id = setting.SycObjectId
WHERE ownerType.Code = N''DP'' AND fieldObject.Code = N''FIELD''
  AND setting.FieldName = N''DateFormat'' AND setting.TenantId IS NULL
  AND setting.IsDeleted = 0 AND assignment.TenantId IS NULL
  AND (ISNULL(assignment.ValidEntries, N'''') <> ISNULL(setting.ValidEntries, N'''')
       OR ISNULL(assignment.SourceDataType, N'''') <> N''dropDownList'');
';
    PRINT N'Running 20261019_SeedStringChipsSettings.sql';
    EXEC sys.sp_executesql N'-- Add the String--Chips Field Manager type and its two type-owned settings.
-- Rerunnable: existing definitions, revisions and applied snapshots are preserved.
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N''dbo.AppFields'', N''U'') IS NULL
        OR OBJECT_ID(N''dbo.AppFieldsHistory'', N''U'') IS NULL
        OR OBJECT_ID(N''dbo.AppTableFields'', N''U'') IS NULL
        THROW 51500, ''Apply the Field Manager schema before seeding String--Chips.'', 1;

    IF (SELECT COUNT(*) FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0) <> 1
        THROW 51501, ''Expected one active Field object.'', 1;
    DECLARE @fieldObjectId bigint = (SELECT Id FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0);

    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND TenantId IS NULL AND IsDeleted = 0) <> 1
        THROW 51502, ''Expected one active Field type root.'', 1;
    DECLARE @fieldRootId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND TenantId IS NULL AND IsDeleted = 0);

    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''BOOLEAN'' AND TenantId IS NULL AND IsDeleted = 0) <> 1
        OR (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''ST'' AND TenantId IS NULL AND IsDeleted = 0) <> 1
        THROW 51503, ''Boolean and String--Textbox value types are required.'', 1;
    DECLARE @booleanTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''BOOLEAN'' AND TenantId IS NULL AND IsDeleted = 0);
    DECLARE @stringTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''ST'' AND TenantId IS NULL AND IsDeleted = 0);

    IF EXISTS (SELECT 1 FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''SC''
          AND (ParentId <> @fieldRootId OR Name <> N''String--Chips'' OR IsDeleted <> 0))
        THROW 51504, ''An existing SC object type conflicts with String--Chips.'', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''SC'' AND Name = N''String--Chips''
          AND TenantId IS NULL AND IsDeleted = 0)
    BEGIN
        INSERT dbo.SycEntityObjectTypes
            (CreationTime, IsDeleted, Code, Name, ParentId, ObjectId,
             ObjectCode, ParentCode, TenantId, Hidden, IsDefault)
        VALUES
            (SYSUTCDATETIME(), 0, N''SC'', N''String--Chips'', @fieldRootId,
             @fieldObjectId, N''FIELD'', N''FIELD'', NULL, 0, 0);
    END;
    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''SC'' AND Name = N''String--Chips''
          AND TenantId IS NULL AND IsDeleted = 0) <> 1
        THROW 51505, ''Expected one active String--Chips type.'', 1;
    DECLARE @chipsTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''SC'' AND Name = N''String--Chips''
          AND TenantId IS NULL AND IsDeleted = 0);

    CREATE TABLE #ChipsSettings
    (
        Ordinal int NOT NULL PRIMARY KEY,
        FieldName nvarchar(250) COLLATE DATABASE_DEFAULT NOT NULL UNIQUE,
        TypeCode nvarchar(50) COLLATE DATABASE_DEFAULT NOT NULL,
        FieldTypeId bigint NOT NULL,
        XmlDataType nvarchar(50) COLLATE DATABASE_DEFAULT NOT NULL,
        DefaultValue nvarchar(2000) COLLATE DATABASE_DEFAULT NULL,
        AllowNull bit NOT NULL,
        Required bit NOT NULL,
        AttributeId bigint NULL
    );
    INSERT #ChipsSettings
        (Ordinal, FieldName, TypeCode, FieldTypeId, XmlDataType,
         DefaultValue, AllowNull, Required)
    VALUES
        (1, N''hasOptions'', N''BOOLEAN'', @booleanTypeId, N''boolean'', N''false'', 0, 1),
        (2, N''OptionsList'', N''SC'', @chipsTypeId, N''chips'', NULL, 1, 0);

    IF EXISTS (SELECT 1 FROM #ChipsSettings s JOIN dbo.AppFields f
        ON f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @chipsTypeId
       AND f.TenantId IS NULL AND f.FieldName = s.FieldName AND f.IsDeleted = 0
        WHERE (f.FieldTypeId <> s.FieldTypeId
           AND NOT (s.FieldName = N''OptionsList'' AND f.FieldTypeId = @stringTypeId))
           OR f.FieldLevelCode NOT IN (N''System'', N''Application'')
           OR f.IsStandard <> 1 OR f.IsExtraField <> 0)
        THROW 51506, ''An existing String--Chips setting definition conflicts with the seed.'', 1;
    IF EXISTS (SELECT 1 FROM #ChipsSettings s JOIN dbo.AppFields f
        ON f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @chipsTypeId
       AND f.TenantId IS NULL AND f.FieldName = s.FieldName AND f.IsDeleted = 0
        GROUP BY s.FieldName HAVING COUNT(*) > 1)
        THROW 51507, ''String--Chips has duplicate active setting definitions.'', 1;

    -- Existing databases seeded OptionsList as String--Textbox. Promote that
    -- definition to String--Chips as a new revision without changing its code.
    CREATE TABLE #ChangedChipsSettings
    (
        AppFieldId bigint NOT NULL PRIMARY KEY,
        RevisionNo nvarchar(10) COLLATE DATABASE_DEFAULT NOT NULL
    );
    IF EXISTS (SELECT 1 FROM dbo.AppFields f
        WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @chipsTypeId
          AND f.TenantId IS NULL AND f.FieldName = N''OptionsList''
          AND f.FieldTypeId = @stringTypeId AND f.IsDeleted = 0
          AND (TRY_CONVERT(int, f.CurrentRevisionNo) IS NULL
               OR TRY_CONVERT(int, f.CurrentRevisionNo) >= 999999999))
        THROW 51515, ''OptionsList has an invalid or exhausted revision number.'', 1;
    IF EXISTS (SELECT 1 FROM dbo.AppFields f
        JOIN dbo.AppFieldsHistory h ON h.AppFieldId = f.Id
        WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @chipsTypeId
          AND f.TenantId IS NULL AND f.FieldName = N''OptionsList''
          AND f.FieldTypeId = @stringTypeId AND f.IsDeleted = 0
          AND h.RevisionNo = CASE
              WHEN TRY_CONVERT(int, f.CurrentRevisionNo) + 1 < 10 THEN N''0''
              ELSE N'''' END + CONVERT(nvarchar(10), TRY_CONVERT(int, f.CurrentRevisionNo) + 1))
        THROW 51516, ''The next OptionsList revision already exists.'', 1;

    UPDATE f SET
        FieldTypeId = @chipsTypeId,
        CurrentRevisionNo = CASE
            WHEN TRY_CONVERT(int, f.CurrentRevisionNo) + 1 < 10 THEN N''0''
            ELSE N'''' END + CONVERT(nvarchar(10), TRY_CONVERT(int, f.CurrentRevisionNo) + 1),
        LastModificationTime = SYSUTCDATETIME()
    OUTPUT inserted.Id, inserted.CurrentRevisionNo
        INTO #ChangedChipsSettings(AppFieldId, RevisionNo)
    FROM dbo.AppFields AS f
    WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @chipsTypeId
      AND f.TenantId IS NULL AND f.FieldName = N''OptionsList''
      AND f.FieldTypeId = @stringTypeId AND f.IsDeleted = 0;

    ;WITH Missing AS
    (
        SELECT s.*, ROW_NUMBER() OVER (PARTITION BY s.FieldTypeId ORDER BY s.Ordinal) AS NewOrdinal
        FROM #ChipsSettings s
        WHERE NOT EXISTS (SELECT 1 FROM dbo.AppFields f
            WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @chipsTypeId
              AND f.TenantId IS NULL AND f.FieldName = s.FieldName AND f.IsDeleted = 0)
    )
    SELECT m.*, COALESCE((SELECT MAX(TRY_CONVERT(int, RIGHT(f.FieldCode, 4)))
        FROM dbo.AppFields f WHERE f.FieldTypeId = m.FieldTypeId
          AND LEN(f.FieldCode) = 11
          AND SUBSTRING(f.FieldCode, 3, 1) IN (N''S'', N''A'', N''T'')), 0)
          + m.NewOrdinal AS NextSequence
    INTO #MissingChipsSettings FROM Missing m;
    IF EXISTS (SELECT 1 FROM #MissingChipsSettings WHERE NextSequence > 9999)
        THROW 51508, ''A setting value type has exhausted its four-digit code sequence.'', 1;

    INSERT dbo.AppFields
        (TenantId, SourceFieldId, SycObjectId, EntitySycObjectId, FieldCode, FieldName,
         Description, FieldTypeId, WidgetTypeId, FieldLevelId, FieldStatusId,
         FieldLevelCode, FieldStatusCode, TrackingNo, CurrentRevisionNo,
         IsStandard, IsExtraField, IsHidden, AllowNull, [Length], Decimals,
         DefaultValue, DateFormat, TimeFormat, AllowMultiSelect, Required, Visible,
         Editable, Usage, SourceDataType, CreationTime, CreatorUserId, LastModificationTime,
         LastModifierUserId, IsDeleted, DeleterUserId, DeletionTime)
    SELECT NULL, NULL, @fieldObjectId, @chipsTypeId,
           LEFT(m.TypeCode, 2) + N''S'' + LEFT(UPPER(m.FieldName) + N''____'', 4)
               + RIGHT(N''0000'' + CONVERT(nvarchar(10), m.NextSequence), 4),
           m.FieldName, N''Field Manager String--Chips AdvancedInformation setting'',
           m.FieldTypeId, NULL, NULL, NULL, N''System'', N''Active'', NULL, N''00'',
           1, 0, 0, m.AllowNull, NULL, NULL, m.DefaultValue,
           NULL, NULL, 0, m.Required, 1, 1, N''FieldManager.AdvancedInformation'', m.XmlDataType,
           SYSUTCDATETIME(), NULL, NULL, NULL, 0, NULL, NULL
    FROM #MissingChipsSettings m;

    IF EXISTS (SELECT 1 FROM #ChipsSettings s OUTER APPLY
        (SELECT COUNT(*) AS Cnt FROM dbo.AppFields f
         WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @chipsTypeId
           AND f.TenantId IS NULL AND f.FieldName = s.FieldName AND f.IsDeleted = 0) matches
        WHERE matches.Cnt <> 1)
        THROW 51509, ''Expected one active definition per String--Chips setting.'', 1;
    IF EXISTS (SELECT 1 FROM #ChipsSettings s JOIN dbo.AppFields f
        ON f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @chipsTypeId
       AND f.TenantId IS NULL AND f.FieldName = s.FieldName AND f.IsDeleted = 0
        JOIN dbo.AppTableFields a ON a.SycObjectId = @fieldObjectId
       AND a.SycEntityObjectTypeId = @chipsTypeId AND a.TenantId IS NULL
       AND a.FieldName = s.FieldName
        WHERE a.FieldDefinitionKey <> f.FieldDefinitionKey)
        THROW 51510, ''A String--Chips assignment points to a different definition.'', 1;

    INSERT dbo.AppTableFields
        (TenantId, FieldDefinitionKey, FieldCode, AppliedRevisionNo, SycObjectId,
         SycEntityObjectTypeId, SourceAppFieldId, FieldTenantId, SourceFieldId,
         DefinitionSycObjectId, EntitySycObjectId, FieldName, Description,
         FieldTypeId, WidgetTypeId, FieldLevelId, FieldStatusId, FieldLevelCode,
         FieldStatusCode, TrackingNo, IsStandard, IsExtraField, IsHidden,
         AllowNull, [Length], Decimals, DefaultValue, DateFormat, TimeFormat,
         AllowMultiSelect, Required, Visible, Editable, SourceAttributeId,
         SourceDataType, SourceEntityObjectTypeId, EntityObjectTypeCode, Usage,
         IsLookup, IsVariation, IsAdvancedSearch, AcceptMultipleValues, AllowAddNew,
         FieldCreationTime, FieldCreatorUserId, FieldLastModificationTime,
         FieldLastModifierUserId, FieldIsDeleted, FieldDeleterUserId,
         FieldDeletionTime, CreationTime, CreatorUserId)
    SELECT f.TenantId, f.FieldDefinitionKey, f.FieldCode, f.CurrentRevisionNo,
           @fieldObjectId, @chipsTypeId, f.Id, f.TenantId, f.SourceFieldId,
           f.SycObjectId, f.EntitySycObjectId, f.FieldName, f.Description,
           f.FieldTypeId, f.WidgetTypeId, f.FieldLevelId, f.FieldStatusId,
           f.FieldLevelCode, f.FieldStatusCode, f.TrackingNo, f.IsStandard,
           f.IsExtraField, f.IsHidden, f.AllowNull, f.[Length], f.Decimals,
           f.DefaultValue, f.DateFormat, f.TimeFormat, f.AllowMultiSelect,
           f.Required, f.Visible, f.Editable, f.SourceAttributeId,
           f.SourceDataType, f.SourceEntityObjectTypeId, f.EntityObjectTypeCode,
           f.Usage, f.IsLookup, f.IsVariation, f.IsAdvancedSearch,
           f.AcceptMultipleValues, f.AllowAddNew, f.CreationTime, f.CreatorUserId,
           f.LastModificationTime, f.LastModifierUserId, f.IsDeleted,
           f.DeleterUserId, f.DeletionTime, SYSUTCDATETIME(), NULL
    FROM #ChipsSettings s JOIN dbo.AppFields f
      ON f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @chipsTypeId
     AND f.TenantId IS NULL AND f.FieldName = s.FieldName AND f.IsDeleted = 0
    WHERE NOT EXISTS (SELECT 1 FROM dbo.AppTableFields a
        WHERE a.TenantId IS NULL AND a.SycObjectId = @fieldObjectId
          AND a.SycEntityObjectTypeId = @chipsTypeId AND a.FieldName = s.FieldName);
    IF EXISTS (SELECT 1 FROM #ChipsSettings s OUTER APPLY
        (SELECT COUNT(*) AS Cnt FROM dbo.AppTableFields a
         WHERE a.TenantId IS NULL AND a.SycObjectId = @fieldObjectId
           AND a.SycEntityObjectTypeId = @chipsTypeId AND a.FieldName = s.FieldName) matches
        WHERE matches.Cnt <> 1)
        THROW 51511, ''Expected one String--Chips assignment per setting.'', 1;

    UPDATE a SET
        FieldTypeId = f.FieldTypeId,
        AppliedRevisionNo = f.CurrentRevisionNo
    FROM dbo.AppTableFields a
    JOIN dbo.AppFields f ON f.FieldDefinitionKey = a.FieldDefinitionKey
    WHERE a.TenantId IS NULL AND a.SycObjectId = @fieldObjectId
      AND a.SycEntityObjectTypeId = @chipsTypeId
      AND f.TenantId IS NULL AND f.SycObjectId = @fieldObjectId
      AND f.EntitySycObjectId = @chipsTypeId AND f.FieldName = N''OptionsList''
      AND f.IsDeleted = 0
      AND (a.FieldTypeId <> f.FieldTypeId
           OR a.AppliedRevisionNo <> f.CurrentRevisionNo);

    DECLARE @historyColumns nvarchar(max), @historyValues nvarchar(max), @historySql nvarchar(max);
    SELECT @historyColumns = STRING_AGG(CAST(QUOTENAME(c.name) AS nvarchar(max)), N'','')
               WITHIN GROUP (ORDER BY c.column_id),
           @historyValues = STRING_AGG(CAST(N''f.'' + QUOTENAME(c.name) AS nvarchar(max)), N'','')
               WITHIN GROUP (ORDER BY c.column_id)
    FROM sys.columns c JOIN sys.columns h
      ON h.object_id = OBJECT_ID(N''dbo.AppFieldsHistory'') AND h.name = c.name
    WHERE c.object_id = OBJECT_ID(N''dbo.AppFields'') AND c.name <> N''Id'';
    SET @historySql = N''INSERT dbo.AppFieldsHistory
        (AppFieldId, RevisionNo, ChangeType, ChangedAt, '' + @historyColumns + N'')
    SELECT f.Id, f.CurrentRevisionNo,
           CASE WHEN changed.AppFieldId IS NULL THEN N''''Create'''' ELSE N''''Edit'''' END,
           SYSUTCDATETIME(), '' + @historyValues + N''
    FROM dbo.AppFields f
    LEFT JOIN #ChangedChipsSettings changed ON changed.AppFieldId = f.Id
    WHERE f.SycObjectId = @objectId
      AND f.EntitySycObjectId = @typeId AND f.TenantId IS NULL AND f.IsDeleted = 0
      AND f.FieldName IN (N''''hasOptions'''', N''''OptionsList'''')
      AND NOT EXISTS (SELECT 1 FROM dbo.AppFieldsHistory h
          WHERE h.AppFieldId = f.Id AND h.RevisionNo = f.CurrentRevisionNo);'';
    EXEC sys.sp_executesql @historySql,
        N''@objectId bigint, @typeId bigint'',
        @objectId = @fieldObjectId, @typeId = @chipsTypeId;

    DECLARE @oldAttributes xml = (SELECT TRY_CONVERT(xml, ExtraAttributes)
        FROM dbo.SycEntityObjectTypes WITH (UPDLOCK, HOLDLOCK) WHERE Id = @chipsTypeId);
    IF EXISTS (SELECT 1 FROM dbo.SycEntityObjectTypes
        WHERE Id = @chipsTypeId AND ExtraAttributes IS NOT NULL)
       AND @oldAttributes IS NULL
        THROW 51512, ''String--Chips has invalid ExtraAttributes XML.'', 1;
    IF @oldAttributes IS NOT NULL
    BEGIN
        IF @oldAttributes.exist(''/ItemExtraAttributes/ExtraAttributes'') <> 1
            THROW 51513, ''String--Chips has an unexpected ExtraAttributes XML structure.'', 1;
        IF (SELECT COUNT(*) FROM @oldAttributes.nodes(
            ''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute'') AS A(Node)) <> 2
            OR @oldAttributes.exist(''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute[Code="hasOptions"]'') <> 1
            OR @oldAttributes.exist(''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute[Code="OptionsList"]'') <> 1
            THROW 51514, ''String--Chips XML conflicts with the two seeded settings.'', 1;
    END
    ELSE
    BEGIN
        DECLARE @lastAttributeId bigint;
        ;WITH Parsed AS
        (
            SELECT TRY_CONVERT(xml, ExtraAttributes) AS AttributesXml
            FROM dbo.SycEntityObjectTypes WHERE ExtraAttributes IS NOT NULL
        )
        SELECT @lastAttributeId = COALESCE(MAX(
            A.Node.value(''(AttributeId/text())[1]'', ''bigint'')), 0)
        FROM Parsed CROSS APPLY AttributesXml.nodes(
            ''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute'') AS A(Node);
        UPDATE s SET AttributeId = @lastAttributeId + s.Ordinal FROM #ChipsSettings s;

        DECLARE @newAttributes xml =
        (
            SELECT
            (
                SELECT AttributeId, FieldName AS Code,
                       CASE WHEN FieldName = N''hasOptions'' THEN N''Has Options''
                            ELSE N''Options List'' END AS Name,
                       CASE WHEN FieldName = N''hasOptions'' THEN N''Has Options''
                            ELSE N''Options List'' END AS Description,
                       XmlDataType AS DataType, N'''' AS Width, 0 AS Decimals,
                       COALESCE(DefaultValue, N'''') AS DefaultValue,
                       N''FieldManager.AdvancedInformation'' AS Usage,
                       N''false'' AS IsLookup, N'''' AS EntityObjectTypeCode,
                       N''false'' AS AllowAddNew, N''false'' AS AcceptMultipleValues,
                       N'''' AS ValidEntries, N''false'' AS IsVariation,
                       N''false'' AS IsAdvancedSearch
                FROM #ChipsSettings ORDER BY Ordinal
                FOR XML PATH(''ExtraAttribute''), TYPE
            )
            FOR XML PATH(''ExtraAttributes''), ROOT(''ItemExtraAttributes''), TYPE
        );
        UPDATE dbo.SycEntityObjectTypes
        SET ExtraAttributes = CONVERT(nvarchar(max), @newAttributes)
        WHERE Id = @chipsTypeId;
    END;

    DROP TABLE #MissingChipsSettings;
    DROP TABLE #ChangedChipsSettings;
    DROP TABLE #ChipsSettings;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
';
    PRINT N'Running 20261021_PromoteDropdownOptionsToChips.sql';
    EXEC sys.sp_executesql N'-- DropdownOptions belongs to List--Dropdown, but its value is edited as
-- String--Chips. Resolve type IDs by code; database identity values vary.
-- Rerunnable: the first promotion creates one revision, later runs do nothing.
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @fieldObjectId bigint = (SELECT Id FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0);
    IF @fieldObjectId IS NULL
        THROW 51700, ''The active FIELD object is missing.'', 1;

    DECLARE @fieldRootId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND TenantId IS NULL AND IsDeleted = 0);
    DECLARE @listTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''LD'' AND TenantId IS NULL AND IsDeleted = 0);
    DECLARE @chipsTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''SC'' AND TenantId IS NULL AND IsDeleted = 0);
    IF @listTypeId IS NULL OR @chipsTypeId IS NULL
        THROW 51701, ''List--Dropdown and String--Chips types are required.'', 1;

    IF (SELECT COUNT(*) FROM dbo.AppFields
        WHERE SycObjectId = @fieldObjectId AND EntitySycObjectId = @listTypeId
          AND TenantId IS NULL AND FieldName = N''DropdownOptions''
          AND IsDeleted = 0) <> 1
        THROW 51702, ''Expected one active DropdownOptions definition.'', 1;

    DECLARE @settingFieldId bigint, @definitionKey uniqueidentifier,
            @currentTypeId bigint, @currentRevision nvarchar(10),
            @nextRevision nvarchar(10), @historyColumns nvarchar(max),
            @historyValues nvarchar(max), @historySql nvarchar(max);
    SELECT @settingFieldId = Id, @definitionKey = FieldDefinitionKey,
           @currentTypeId = FieldTypeId, @currentRevision = CurrentRevisionNo
    FROM dbo.AppFields WITH (UPDLOCK, HOLDLOCK)
    WHERE SycObjectId = @fieldObjectId AND EntitySycObjectId = @listTypeId
      AND TenantId IS NULL AND FieldName = N''DropdownOptions'' AND IsDeleted = 0;

    IF @currentTypeId NOT IN (@listTypeId, @chipsTypeId)
        THROW 51703, ''DropdownOptions has an unexpected value type.'', 1;

    IF @currentTypeId = @listTypeId
    BEGIN
        IF TRY_CONVERT(int, @currentRevision) IS NULL
           OR TRY_CONVERT(int, @currentRevision) >= 999999999
            THROW 51704, ''DropdownOptions has an invalid or exhausted revision.'', 1;
        SET @nextRevision = CASE WHEN TRY_CONVERT(int, @currentRevision) + 1 < 10
            THEN N''0'' ELSE N'''' END
            + CONVERT(nvarchar(10), TRY_CONVERT(int, @currentRevision) + 1);
        IF EXISTS (SELECT 1 FROM dbo.AppFieldsHistory
            WHERE AppFieldId = @settingFieldId AND RevisionNo = @nextRevision)
            THROW 51705, ''The next DropdownOptions revision already exists.'', 1;

        SELECT @historyColumns = STRING_AGG(CAST(QUOTENAME(c.name) AS nvarchar(max)), N'','')
                   WITHIN GROUP (ORDER BY c.column_id),
               @historyValues = STRING_AGG(CAST(N''f.'' + QUOTENAME(c.name) AS nvarchar(max)), N'','')
                   WITHIN GROUP (ORDER BY c.column_id)
        FROM sys.columns c JOIN sys.columns h
          ON h.object_id = OBJECT_ID(N''dbo.AppFieldsHistory'') AND h.name = c.name
        WHERE c.object_id = OBJECT_ID(N''dbo.AppFields'') AND c.name <> N''Id'';

        -- Preserve the old definition even if its original history row is absent.
        SET @historySql = N''INSERT dbo.AppFieldsHistory
            (AppFieldId, RevisionNo, ChangeType, ChangedAt, '' + @historyColumns + N'')
        SELECT f.Id, f.CurrentRevisionNo,
               CASE WHEN f.CurrentRevisionNo = N''''00'''' THEN N''''Create'''' ELSE N''''Edit'''' END,
               SYSUTCDATETIME(), '' + @historyValues + N''
        FROM dbo.AppFields f WHERE f.Id = @id
          AND NOT EXISTS (SELECT 1 FROM dbo.AppFieldsHistory h
              WHERE h.AppFieldId = f.Id AND h.RevisionNo = f.CurrentRevisionNo);'';
        EXEC sys.sp_executesql @historySql, N''@id bigint'', @id = @settingFieldId;

        UPDATE dbo.AppFields SET FieldTypeId = @chipsTypeId,
            SourceDataType = N''chips'',
            CurrentRevisionNo = @nextRevision,
            LastModificationTime = SYSUTCDATETIME()
        WHERE Id = @settingFieldId AND FieldTypeId = @listTypeId;
        IF @@ROWCOUNT <> 1
            THROW 51706, ''DropdownOptions changed during promotion.'', 1;

        SET @historySql = N''INSERT dbo.AppFieldsHistory
            (AppFieldId, RevisionNo, ChangeType, ChangedAt, '' + @historyColumns + N'')
        SELECT f.Id, f.CurrentRevisionNo, N''''Edit'''', SYSUTCDATETIME(), ''
            + @historyValues + N''
        FROM dbo.AppFields f WHERE f.Id = @id;'';
        EXEC sys.sp_executesql @historySql, N''@id bigint'', @id = @settingFieldId;
    END;

    -- The applied setting definition is a snapshot, so update it explicitly.
    UPDATE a SET FieldTypeId = @chipsTypeId,
                 SourceDataType = f.SourceDataType,
                 AppliedRevisionNo = f.CurrentRevisionNo
    FROM dbo.AppTableFields a
    JOIN dbo.AppFields f ON f.Id = @settingFieldId
    WHERE a.TenantId IS NULL AND a.SycObjectId = @fieldObjectId
      AND a.SycEntityObjectTypeId = @listTypeId
      AND a.FieldName = N''DropdownOptions''
      AND a.FieldDefinitionKey = @definitionKey
      AND (a.FieldTypeId <> @chipsTypeId
           OR (f.SourceDataType = N''chips'' AND (a.SourceDataType IS NULL OR a.SourceDataType <> N''chips''))
           OR a.AppliedRevisionNo <> f.CurrentRevisionNo);

    IF (SELECT COUNT(*) FROM dbo.AppTableFields a
        WHERE a.TenantId IS NULL AND a.SycObjectId = @fieldObjectId
          AND a.SycEntityObjectTypeId = @listTypeId
          AND a.FieldName = N''DropdownOptions''
          AND a.FieldDefinitionKey = @definitionKey
          AND a.FieldTypeId = @chipsTypeId) <> 1
        THROW 51707, ''Expected one promoted DropdownOptions assignment.'', 1;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
';
    PRINT N'Running 20261025_FixOptionsListChipsDataType.sql';
    EXEC sys.sp_executesql N'-- Correct the String--Chips OptionsList control type on already seeded databases.
-- Resolve the FIELD/SC type by code because SycEntityObjectTypes IDs vary by database.
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @fieldObjectId bigint = (SELECT Id FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0);
    DECLARE @fieldRootId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD'' AND ParentId IS NULL
          AND TenantId IS NULL AND IsDeleted = 0);
    DECLARE @chipsTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''SC'' AND Name = N''String--Chips''
          AND TenantId IS NULL AND IsDeleted = 0);
    IF @chipsTypeId IS NULL
        THROW 51800, ''Seed the FIELD/String--Chips type before correcting OptionsList.'', 1;

    DECLARE @attributes xml = (SELECT TRY_CONVERT(xml, ExtraAttributes)
        FROM dbo.SycEntityObjectTypes WITH (UPDLOCK, HOLDLOCK)
        WHERE Id = @chipsTypeId);
    IF @attributes IS NULL OR
       (SELECT COUNT(*) FROM @attributes.nodes(
           ''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute[Code="OptionsList"]/DataType'') AS X(Node)) <> 1
        THROW 51801, ''String--Chips XML must have one OptionsList DataType.'', 1;
    DECLARE @xmlDataType nvarchar(50) = @attributes.value(
        ''(/ItemExtraAttributes/ExtraAttributes/ExtraAttribute[Code="OptionsList"]/DataType/text())[1]'',
        ''nvarchar(50)'');
    IF @xmlDataType NOT IN (N''string'', N''chips'')
        THROW 51802, ''OptionsList XML has an unexpected data type.'', 1;
    IF @xmlDataType = N''string''
    BEGIN
        SET @attributes.modify(''replace value of
            (/ItemExtraAttributes/ExtraAttributes/ExtraAttribute[Code="OptionsList"]/DataType/text())[1]
            with "chips"'');
        UPDATE dbo.SycEntityObjectTypes
        SET ExtraAttributes = CONVERT(nvarchar(max), @attributes),
            LastModificationTime = SYSUTCDATETIME()
        WHERE Id = @chipsTypeId;
    END;

    SELECT f.Id, f.FieldDefinitionKey, f.CurrentRevisionNo,
           CAST(CASE WHEN TRY_CONVERT(int, f.CurrentRevisionNo) + 1 < 10 THEN N''0'' ELSE N'''' END
             + CONVERT(nvarchar(10), TRY_CONVERT(int, f.CurrentRevisionNo) + 1) AS nvarchar(10))
             AS NewRevisionNo
    INTO #Target
    FROM dbo.AppFields f WITH (UPDLOCK, HOLDLOCK)
    WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @chipsTypeId
      AND f.TenantId IS NULL AND f.FieldName = N''OptionsList'' AND f.IsDeleted = 0;
    IF (SELECT COUNT(*) FROM #Target) <> 1
        THROW 51803, ''Expected one active String--Chips OptionsList definition.'', 1;
    IF EXISTS (SELECT 1 FROM dbo.AppFields f JOIN #Target t ON t.Id = f.Id
        WHERE f.SourceDataType IS NOT NULL AND f.SourceDataType NOT IN (N''string'', N''chips''))
        THROW 51804, ''OptionsList definition has an unexpected source data type.'', 1;

    SELECT t.Id, t.NewRevisionNo
    INTO #Changed FROM #Target t JOIN dbo.AppFields f ON f.Id = t.Id
    WHERE f.SourceDataType IS NULL OR f.SourceDataType <> N''chips'';
    IF EXISTS (SELECT 1 FROM #Changed c JOIN #Target t ON t.Id = c.Id
        WHERE TRY_CONVERT(int, t.CurrentRevisionNo) IS NULL
           OR TRY_CONVERT(int, t.CurrentRevisionNo) < 0
           OR TRY_CONVERT(int, t.CurrentRevisionNo) >= 999999999)
        THROW 51805, ''OptionsList has an invalid or exhausted revision number.'', 1;
    IF EXISTS (SELECT 1 FROM #Changed c JOIN dbo.AppFieldsHistory h
        ON h.AppFieldId = c.Id AND h.RevisionNo = c.NewRevisionNo)
        THROW 51806, ''The next OptionsList revision already exists.'', 1;

    CREATE TABLE #CreatedHistory (Id bigint NOT NULL, AppFieldId bigint NOT NULL);
    DECLARE @historyColumns nvarchar(max), @historyValues nvarchar(max), @historySql nvarchar(max);
    SELECT @historyColumns = STRING_AGG(CAST(QUOTENAME(c.name) AS nvarchar(max)), N'','')
               WITHIN GROUP (ORDER BY c.column_id),
           @historyValues = STRING_AGG(CAST(N''f.'' + QUOTENAME(c.name) AS nvarchar(max)), N'','')
               WITHIN GROUP (ORDER BY c.column_id)
    FROM sys.columns c JOIN sys.columns h
      ON h.object_id = OBJECT_ID(N''dbo.AppFieldsHistory'') AND h.name = c.name
    WHERE c.object_id = OBJECT_ID(N''dbo.AppFields'') AND c.name <> N''Id'';
    SET @historySql = N''TRUNCATE TABLE #CreatedHistory;
        INSERT dbo.AppFieldsHistory (AppFieldId, RevisionNo, ChangeType, ChangedAt, ''
          + @historyColumns + N'')
        OUTPUT inserted.Id, inserted.AppFieldId INTO #CreatedHistory
        SELECT f.Id, f.CurrentRevisionNo,
            CASE WHEN f.CurrentRevisionNo = N''''00'''' THEN N''''Create'''' ELSE N''''Edit'''' END,
            CASE WHEN f.CurrentRevisionNo = N''''00'''' THEN f.CreationTime
                 ELSE COALESCE(f.LastModificationTime, SYSUTCDATETIME()) END,
            '' + @historyValues + N''
        FROM dbo.AppFields f JOIN #Changed c ON c.Id = f.Id
        WHERE NOT EXISTS (SELECT 1 FROM dbo.AppFieldsHistory h
            WHERE h.AppFieldId = f.Id AND h.RevisionNo = f.CurrentRevisionNo);
        INSERT dbo.AppFieldHistorySettingValues
            (AppFieldHistoryId, SettingFieldId, SettingFieldCode, SettingFieldName, [Value])
        SELECT h.Id, v.SettingFieldId, v.SettingFieldCode, v.SettingFieldName, v.[Value]
        FROM #CreatedHistory h JOIN dbo.AppFieldSettingValues v ON v.AppFieldId = h.AppFieldId;'';
    EXEC sys.sp_executesql @historySql;

    UPDATE f SET SourceDataType = N''chips'', CurrentRevisionNo = c.NewRevisionNo,
                 LastModificationTime = SYSUTCDATETIME()
    FROM dbo.AppFields f JOIN #Changed c ON c.Id = f.Id;

    SET @historySql = N''TRUNCATE TABLE #CreatedHistory;
        INSERT dbo.AppFieldsHistory (AppFieldId, RevisionNo, ChangeType, ChangedAt, ''
          + @historyColumns + N'')
        OUTPUT inserted.Id, inserted.AppFieldId INTO #CreatedHistory
        SELECT f.Id, f.CurrentRevisionNo, N''''Edit'''', SYSUTCDATETIME(), ''
          + @historyValues + N''
        FROM dbo.AppFields f JOIN #Changed c ON c.Id = f.Id;
        INSERT dbo.AppFieldHistorySettingValues
            (AppFieldHistoryId, SettingFieldId, SettingFieldCode, SettingFieldName, [Value])
        SELECT h.Id, v.SettingFieldId, v.SettingFieldCode, v.SettingFieldName, v.[Value]
        FROM #CreatedHistory h JOIN dbo.AppFieldSettingValues v ON v.AppFieldId = h.AppFieldId;'';
    EXEC sys.sp_executesql @historySql;

    IF EXISTS (SELECT 1 FROM dbo.AppTableFields a JOIN #Target t
        ON a.FieldDefinitionKey = t.FieldDefinitionKey
        WHERE a.SycObjectId = @fieldObjectId AND a.SycEntityObjectTypeId = @chipsTypeId
          AND a.TenantId IS NULL AND a.SourceAppFieldId <> t.Id)
        THROW 51807, ''An OptionsList snapshot points to another field definition.'', 1;
    IF (SELECT COUNT(*) FROM dbo.AppTableFields a JOIN #Target t
        ON a.FieldDefinitionKey = t.FieldDefinitionKey
        WHERE a.SycObjectId = @fieldObjectId AND a.SycEntityObjectTypeId = @chipsTypeId
          AND a.TenantId IS NULL AND a.SourceAppFieldId = t.Id) <> 1
        THROW 51808, ''Expected one String--Chips OptionsList snapshot.'', 1;
    UPDATE a SET SourceDataType = f.SourceDataType,
                 AppliedRevisionNo = f.CurrentRevisionNo,
                 FieldLastModificationTime = f.LastModificationTime
    FROM dbo.AppTableFields a JOIN #Target t
      ON a.FieldDefinitionKey = t.FieldDefinitionKey AND a.SourceAppFieldId = t.Id
    JOIN dbo.AppFields f ON f.Id = t.Id
    WHERE a.SycObjectId = @fieldObjectId AND a.SycEntityObjectTypeId = @chipsTypeId
      AND a.TenantId IS NULL
      AND (a.SourceDataType IS NULL OR a.SourceDataType <> N''chips''
           OR a.AppliedRevisionNo <> f.CurrentRevisionNo);

    DROP TABLE #CreatedHistory;
    DROP TABLE #Changed;
    DROP TABLE #Target;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
';
    PRINT N'Running 20261027_FixDropdownOptionsChipsDataType.sql';
    EXEC sys.sp_executesql N'-- Correct List--Dropdown''s DropdownOptions control type after its value type was promoted to String--Chips.
-- Resolve FIELD/LD/SC by code because object type IDs vary by database.
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @fieldObjectId bigint = (SELECT Id FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0);
    DECLARE @fieldRootId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD'' AND ParentId IS NULL
          AND TenantId IS NULL AND IsDeleted = 0);
    DECLARE @listTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''LD'' AND Name IN (N''List--Dropdown'', N''String--Dropdown'')
          AND TenantId IS NULL AND IsDeleted = 0);
    DECLARE @chipsTypeId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @fieldRootId
          AND Code = N''SC'' AND Name = N''String--Chips''
          AND TenantId IS NULL AND IsDeleted = 0);
    IF @listTypeId IS NULL OR @chipsTypeId IS NULL
        THROW 52000, ''Seed the FIELD/List--Dropdown and String--Chips types first.'', 1;

    DECLARE @attributes xml = (SELECT TRY_CONVERT(xml, ExtraAttributes)
        FROM dbo.SycEntityObjectTypes WITH (UPDLOCK, HOLDLOCK)
        WHERE Id = @listTypeId);
    IF @attributes IS NULL OR
       (SELECT COUNT(*) FROM @attributes.nodes(
           ''/ItemExtraAttributes/ExtraAttributes/ExtraAttribute[Code="DropdownOptions"]/DataType'') AS X(Node)) <> 1
        THROW 52001, ''List--Dropdown XML must have one DropdownOptions DataType.'', 1;
    DECLARE @xmlDataType nvarchar(50) = @attributes.value(
        ''(/ItemExtraAttributes/ExtraAttributes/ExtraAttribute[Code="DropdownOptions"]/DataType/text())[1]'',
        ''nvarchar(50)'');
    IF @xmlDataType NOT IN (N''dropDownList'', N''string'', N''chips'')
        THROW 52002, ''DropdownOptions XML has an unexpected data type.'', 1;
    IF @xmlDataType <> N''chips''
    BEGIN
        SET @attributes.modify(''replace value of
            (/ItemExtraAttributes/ExtraAttributes/ExtraAttribute[Code="DropdownOptions"]/DataType/text())[1]
            with "chips"'');
        UPDATE dbo.SycEntityObjectTypes
        SET ExtraAttributes = CONVERT(nvarchar(max), @attributes),
            LastModificationTime = SYSUTCDATETIME()
        WHERE Id = @listTypeId;
    END;

    SELECT f.Id, f.FieldDefinitionKey, f.CurrentRevisionNo,
           CAST(CASE WHEN TRY_CONVERT(int, f.CurrentRevisionNo) + 1 < 10 THEN N''0'' ELSE N'''' END
             + CONVERT(nvarchar(10), TRY_CONVERT(int, f.CurrentRevisionNo) + 1) AS nvarchar(10))
             AS NewRevisionNo
    INTO #Target
    FROM dbo.AppFields f WITH (UPDLOCK, HOLDLOCK)
    WHERE f.SycObjectId = @fieldObjectId AND f.EntitySycObjectId = @listTypeId
      AND f.TenantId IS NULL AND f.FieldName = N''DropdownOptions'' AND f.IsDeleted = 0;
    IF (SELECT COUNT(*) FROM #Target) <> 1
        THROW 52003, ''Expected one active List--Dropdown DropdownOptions definition.'', 1;
    IF EXISTS (SELECT 1 FROM dbo.AppFields f JOIN #Target t ON t.Id = f.Id
        WHERE f.FieldTypeId <> @chipsTypeId OR
              (f.SourceDataType IS NOT NULL AND f.SourceDataType NOT IN (N''dropDownList'', N''string'', N''chips'')))
        THROW 52004, ''DropdownOptions must already use String--Chips as its value type.'', 1;

    SELECT t.Id, t.NewRevisionNo
    INTO #Changed FROM #Target t JOIN dbo.AppFields f ON f.Id = t.Id
    WHERE f.SourceDataType IS NULL OR f.SourceDataType <> N''chips'';
    IF EXISTS (SELECT 1 FROM #Changed c JOIN #Target t ON t.Id = c.Id
        WHERE TRY_CONVERT(int, t.CurrentRevisionNo) IS NULL
           OR TRY_CONVERT(int, t.CurrentRevisionNo) < 0
           OR TRY_CONVERT(int, t.CurrentRevisionNo) >= 999999999)
        THROW 52005, ''DropdownOptions has an invalid or exhausted revision number.'', 1;
    IF EXISTS (SELECT 1 FROM #Changed c JOIN dbo.AppFieldsHistory h
        ON h.AppFieldId = c.Id AND h.RevisionNo = c.NewRevisionNo)
        THROW 52006, ''The next DropdownOptions revision already exists.'', 1;

    CREATE TABLE #CreatedHistory (Id bigint NOT NULL, AppFieldId bigint NOT NULL);
    DECLARE @historyColumns nvarchar(max), @historyValues nvarchar(max), @historySql nvarchar(max);
    SELECT @historyColumns = STRING_AGG(CAST(QUOTENAME(c.name) AS nvarchar(max)), N'','')
               WITHIN GROUP (ORDER BY c.column_id),
           @historyValues = STRING_AGG(CAST(N''f.'' + QUOTENAME(c.name) AS nvarchar(max)), N'','')
               WITHIN GROUP (ORDER BY c.column_id)
    FROM sys.columns c JOIN sys.columns h
      ON h.object_id = OBJECT_ID(N''dbo.AppFieldsHistory'') AND h.name = c.name
    WHERE c.object_id = OBJECT_ID(N''dbo.AppFields'') AND c.name <> N''Id'';
    SET @historySql = N''TRUNCATE TABLE #CreatedHistory;
        INSERT dbo.AppFieldsHistory (AppFieldId, RevisionNo, ChangeType, ChangedAt, ''
          + @historyColumns + N'')
        OUTPUT inserted.Id, inserted.AppFieldId INTO #CreatedHistory
        SELECT f.Id, f.CurrentRevisionNo,
            CASE WHEN f.CurrentRevisionNo = N''''00'''' THEN N''''Create'''' ELSE N''''Edit'''' END,
            CASE WHEN f.CurrentRevisionNo = N''''00'''' THEN f.CreationTime
                 ELSE COALESCE(f.LastModificationTime, SYSUTCDATETIME()) END,
            '' + @historyValues + N''
        FROM dbo.AppFields f JOIN #Changed c ON c.Id = f.Id
        WHERE NOT EXISTS (SELECT 1 FROM dbo.AppFieldsHistory h
            WHERE h.AppFieldId = f.Id AND h.RevisionNo = f.CurrentRevisionNo);
        INSERT dbo.AppFieldHistorySettingValues
            (AppFieldHistoryId, SettingFieldId, SettingFieldCode, SettingFieldName, [Value])
        SELECT h.Id, v.SettingFieldId, v.SettingFieldCode, v.SettingFieldName, v.[Value]
        FROM #CreatedHistory h JOIN dbo.AppFieldSettingValues v ON v.AppFieldId = h.AppFieldId;'';
    EXEC sys.sp_executesql @historySql;

    UPDATE f SET SourceDataType = N''chips'', CurrentRevisionNo = c.NewRevisionNo,
                 LastModificationTime = SYSUTCDATETIME()
    FROM dbo.AppFields f JOIN #Changed c ON c.Id = f.Id;

    SET @historySql = N''TRUNCATE TABLE #CreatedHistory;
        INSERT dbo.AppFieldsHistory (AppFieldId, RevisionNo, ChangeType, ChangedAt, ''
          + @historyColumns + N'')
        OUTPUT inserted.Id, inserted.AppFieldId INTO #CreatedHistory
        SELECT f.Id, f.CurrentRevisionNo, N''''Edit'''', SYSUTCDATETIME(), ''
          + @historyValues + N''
        FROM dbo.AppFields f JOIN #Changed c ON c.Id = f.Id;
        INSERT dbo.AppFieldHistorySettingValues
            (AppFieldHistoryId, SettingFieldId, SettingFieldCode, SettingFieldName, [Value])
        SELECT h.Id, v.SettingFieldId, v.SettingFieldCode, v.SettingFieldName, v.[Value]
        FROM #CreatedHistory h JOIN dbo.AppFieldSettingValues v ON v.AppFieldId = h.AppFieldId;'';
    EXEC sys.sp_executesql @historySql;

    IF EXISTS (SELECT 1 FROM dbo.AppTableFields a JOIN #Target t
        ON a.FieldDefinitionKey = t.FieldDefinitionKey
        WHERE a.SycObjectId = @fieldObjectId AND a.SycEntityObjectTypeId = @listTypeId
          AND a.TenantId IS NULL AND a.SourceAppFieldId <> t.Id)
        THROW 52007, ''A DropdownOptions snapshot points to another field definition.'', 1;
    IF (SELECT COUNT(*) FROM dbo.AppTableFields a JOIN #Target t
        ON a.FieldDefinitionKey = t.FieldDefinitionKey
        WHERE a.SycObjectId = @fieldObjectId AND a.SycEntityObjectTypeId = @listTypeId
          AND a.TenantId IS NULL AND a.SourceAppFieldId = t.Id) <> 1
        THROW 52008, ''Expected one List--Dropdown DropdownOptions snapshot.'', 1;
    UPDATE a SET FieldTypeId = @chipsTypeId,
                 SourceDataType = f.SourceDataType,
                 AppliedRevisionNo = f.CurrentRevisionNo,
                 FieldLastModificationTime = f.LastModificationTime
    FROM dbo.AppTableFields a JOIN #Target t
      ON a.FieldDefinitionKey = t.FieldDefinitionKey AND a.SourceAppFieldId = t.Id
    JOIN dbo.AppFields f ON f.Id = t.Id
    WHERE a.SycObjectId = @fieldObjectId AND a.SycEntityObjectTypeId = @listTypeId
      AND a.TenantId IS NULL
      AND (a.FieldTypeId <> @chipsTypeId
           OR a.SourceDataType IS NULL OR a.SourceDataType <> N''chips''
           OR a.AppliedRevisionNo <> f.CurrentRevisionNo);

    DROP TABLE #CreatedHistory;
    DROP TABLE #Changed;
    DROP TABLE #Target;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
';
    PRINT N'Running 20261028_ConsolidateStringDropdown.sql';
    EXEC sys.sp_executesql N'-- Retire the duplicate String--dropDownList type. Resolve IDs by code because
-- identity values differ between databases. Safe to rerun after consolidation.
SET XACT_ABORT ON;
BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N''dbo.SydObjects'', N''U'') IS NULL
       OR OBJECT_ID(N''dbo.SycEntityObjectTypes'', N''U'') IS NULL
       OR OBJECT_ID(N''dbo.AppFields'', N''U'') IS NULL
    BEGIN
        COMMIT TRANSACTION;
        RETURN;
    END;

    DECLARE @fieldObjectId bigint = (SELECT Id FROM dbo.SydObjects
        WHERE Code = N''FIELD'' AND ObjectTypeCode = N''ENTITY'' AND IsDeleted = 0);
    IF @fieldObjectId IS NULL
    BEGIN
        -- The host object/type seeder has not run yet.
        COMMIT TRANSACTION;
        RETURN;
    END;

    DECLARE @rootId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND Code = N''FIELD''
          AND ParentId IS NULL AND TenantId IS NULL AND IsDeleted = 0);
    DECLARE @targetId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @rootId
          AND Code = N''LD'' AND TenantId IS NULL AND IsDeleted = 0);
    DECLARE @oldId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @rootId
          AND Code = N''SD'' AND TenantId IS NULL AND IsDeleted = 0);

    IF @rootId IS NULL OR @targetId IS NULL
        THROW 52100, ''Expected one active FIELD root and LD type.'', 1;
    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @rootId
          AND Code = N''LD'' AND TenantId IS NULL AND IsDeleted = 0) <> 1
        THROW 52101, ''Duplicate LD field types exist.'', 1;
    IF (SELECT COUNT(*) FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @fieldObjectId AND ParentId = @rootId
          AND Code = N''SD'' AND TenantId IS NULL AND IsDeleted = 0) > 1
        THROW 52102, ''Duplicate SD field types exist.'', 1;
    IF EXISTS (SELECT 1 FROM dbo.SycEntityObjectTypes
        WHERE Id = @targetId AND Name NOT IN (N''List--Dropdown'', N''String--Dropdown''))
        THROW 52103, ''LD has an unexpected name.'', 1;
    IF EXISTS (SELECT 1 FROM dbo.SycEntityObjectTypes
        WHERE Name = N''String--Dropdown'' AND Id <> @targetId AND IsDeleted = 0)
        THROW 52104, ''Another active type already uses String--Dropdown.'', 1;

    IF @oldId IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.SycEntityObjectTypes
            WHERE Id = @oldId AND Name <> N''String--dropDownList'')
            THROW 52105, ''SD has an unexpected name.'', 1;

        -- Remap every declared FK to the retired type, including references
        -- outside Field Manager. The three snapshot tables also contain type
        -- IDs that are not all declared as foreign keys.
        DECLARE @schema sysname, @table sysname, @column sysname, @sql nvarchar(max);
        DECLARE referencesToType CURSOR LOCAL FAST_FORWARD FOR
            SELECT OBJECT_SCHEMA_NAME(fkc.parent_object_id),
                   OBJECT_NAME(fkc.parent_object_id),
                   COL_NAME(fkc.parent_object_id, fkc.parent_column_id)
            FROM sys.foreign_key_columns AS fkc
            WHERE fkc.referenced_object_id = OBJECT_ID(N''dbo.SycEntityObjectTypes'')
              AND COL_NAME(fkc.referenced_object_id, fkc.referenced_column_id) = N''Id'';
        OPEN referencesToType;
        FETCH NEXT FROM referencesToType INTO @schema, @table, @column;
        WHILE @@FETCH_STATUS = 0
        BEGIN
            SET @sql = N''UPDATE '' + QUOTENAME(@schema) + N''.'' + QUOTENAME(@table)
                + N'' SET '' + QUOTENAME(@column) + N'' = @targetId WHERE ''
                + QUOTENAME(@column) + N'' = @oldId'';
            EXEC sys.sp_executesql @sql, N''@targetId bigint, @oldId bigint'',
                @targetId = @targetId, @oldId = @oldId;
            FETCH NEXT FROM referencesToType INTO @schema, @table, @column;
        END;
        CLOSE referencesToType;
        DEALLOCATE referencesToType;

        UPDATE dbo.AppFields SET
            EntitySycObjectId = CASE WHEN EntitySycObjectId = @oldId THEN @targetId ELSE EntitySycObjectId END,
            FieldTypeId = CASE WHEN FieldTypeId = @oldId THEN @targetId ELSE FieldTypeId END,
            WidgetTypeId = CASE WHEN WidgetTypeId = @oldId THEN @targetId ELSE WidgetTypeId END,
            SourceEntityObjectTypeId = CASE WHEN SourceEntityObjectTypeId = @oldId THEN @targetId ELSE SourceEntityObjectTypeId END
        WHERE EntitySycObjectId = @oldId OR FieldTypeId = @oldId
           OR WidgetTypeId = @oldId OR SourceEntityObjectTypeId = @oldId;
        UPDATE dbo.AppFieldsHistory SET
            EntitySycObjectId = CASE WHEN EntitySycObjectId = @oldId THEN @targetId ELSE EntitySycObjectId END,
            FieldTypeId = CASE WHEN FieldTypeId = @oldId THEN @targetId ELSE FieldTypeId END,
            WidgetTypeId = CASE WHEN WidgetTypeId = @oldId THEN @targetId ELSE WidgetTypeId END,
            SourceEntityObjectTypeId = CASE WHEN SourceEntityObjectTypeId = @oldId THEN @targetId ELSE SourceEntityObjectTypeId END
        WHERE EntitySycObjectId = @oldId OR FieldTypeId = @oldId
           OR WidgetTypeId = @oldId OR SourceEntityObjectTypeId = @oldId;
        UPDATE dbo.AppTableFields SET
            SycEntityObjectTypeId = CASE WHEN SycEntityObjectTypeId = @oldId THEN @targetId ELSE SycEntityObjectTypeId END,
            EntitySycObjectId = CASE WHEN EntitySycObjectId = @oldId THEN @targetId ELSE EntitySycObjectId END,
            FieldTypeId = CASE WHEN FieldTypeId = @oldId THEN @targetId ELSE FieldTypeId END,
            WidgetTypeId = CASE WHEN WidgetTypeId = @oldId THEN @targetId ELSE WidgetTypeId END,
            SourceEntityObjectTypeId = CASE WHEN SourceEntityObjectTypeId = @oldId THEN @targetId ELSE SourceEntityObjectTypeId END
        WHERE SycEntityObjectTypeId = @oldId OR EntitySycObjectId = @oldId
           OR FieldTypeId = @oldId OR WidgetTypeId = @oldId
           OR SourceEntityObjectTypeId = @oldId;

        DELETE FROM dbo.SycEntityObjectTypes WHERE Id = @oldId;
    END;

    UPDATE dbo.SycEntityObjectTypes
    SET Name = N''String--Dropdown'', LastModificationTime = SYSUTCDATETIME()
    WHERE Id = @targetId AND Name <> N''String--Dropdown'';

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF CURSOR_STATUS(''local'', ''referencesToType'') >= 0 CLOSE referencesToType;
    IF CURSOR_STATUS(''local'', ''referencesToType'') > -3 DEALLOCATE referencesToType;
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
';
    DECLARE @objectId bigint = (SELECT Id FROM dbo.SydObjects
        WHERE Code = N'FIELD' AND ObjectTypeCode = N'ENTITY' AND IsDeleted = 0);
    DECLARE @rootId bigint = (SELECT Id FROM dbo.SycEntityObjectTypes
        WHERE ObjectId = @objectId AND Code = N'FIELD' AND ParentId IS NULL
          AND TenantId IS NULL AND IsDeleted = 0);
    IF @rootId IS NULL THROW 53003, 'FIELD root is missing', 1;

    DECLARE @Expected TABLE (TypeCode nvarchar(50), FieldName nvarchar(250));
    INSERT @Expected VALUES
        (N'ST',N'Visible'),(N'ST',N'Editable'),
        (N'IN',N'Visible'),(N'IN',N'Editable'),
        (N'IC',N'Visible'),(N'IC',N'Editable'),
        (N'DP',N'Visible'),(N'DP',N'DateFormat'),
        (N'LD',N'Visible'),(N'LD',N'AllowMultiSelect'),
        (N'LD',N'DropdownOptions'),(N'BOOLEAN',N'Visible');
    IF EXISTS (
        SELECT 1 FROM @Expected e
        OUTER APPLY (
            SELECT COUNT(*) AS Cnt
            FROM dbo.SycEntityObjectTypes t
            JOIN dbo.AppFields f ON f.EntitySycObjectId = t.Id
            WHERE t.ObjectId = @objectId AND t.ParentId = @rootId
              AND t.Code = e.TypeCode AND t.TenantId IS NULL AND t.IsDeleted = 0
              AND f.SycObjectId = @objectId AND f.FieldName = e.FieldName
              AND f.TenantId IS NULL AND f.IsDeleted = 0
              AND f.Usage IN (N'FieldManager.AdvancedInformation',N'FieldManager.ExtraAttributes')
        ) matches WHERE matches.Cnt <> 1
    )
        THROW 53004, 'Expected exactly one valid definition per setting', 1;

    COMMIT TRANSACTION;
    SELECT N'Field Manager prerequisites repaired' AS Result;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
