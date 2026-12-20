-- Read-only verification against 20241204142941_addAppEntityRatings.
-- Later migrations may have intentionally changed these definitions.
SET NOCOUNT ON;

DECLARE @Columns TABLE (
    TableName sysname, ColumnName sysname, TypeName sysname,
    MaxLength smallint, IsNullable bit, IsIdentity bit
);
INSERT INTO @Columns VALUES
('AppEntityRatings','Id','bigint',0,0,1),
('AppEntityRatings','EntityId','bigint',0,0,0),
('AppEntityRatings','UserSSIN','nvarchar',100,1,0),
('AppEntityRatings','EntitySSIN','nvarchar',100,1,0),
('AppEntityRatings','Rating','int',0,0,0),
('AppEntityRatings','EntityObjectTypeId','bigint',0,0,0),
('AppEntityRatings','EntityObjectTypeCode','nvarchar',-1,1,0),
('AppEntityRatings','ObjectCode','nvarchar',-1,1,0),
('AppEntityRatings','ObjectId','bigint',0,0,0),
('AppMarketplaceAddresses','Id','bigint',0,0,1),
('AppMarketplaceAddresses','AccountId','bigint',0,0,0),
('AppMarketplaceAddresses','TenantId','int',0,1,0),
('AppMarketplaceAddresses','Code','nvarchar',100,1,0),
('AppMarketplaceAddresses','Name','nvarchar',500,1,0),
('AppMarketplaceAddresses','AddressLine1','nvarchar',500,1,0),
('AppMarketplaceAddresses','AddressLine2','nvarchar',500,1,0),
('AppMarketplaceAddresses','City','nvarchar',100,1,0),
('AppMarketplaceAddresses','State','nvarchar',40,1,0),
('AppMarketplaceAddresses','PostalCode','nvarchar',40,1,0),
('AppMarketplaceAddresses','CountryId','bigint',0,0,0),
('AppMarketplaceAddresses','CountryCode','nvarchar',100,1,0),
('AppMarketplaceAddresses','TimeStamp','datetime2',0,0,0),
('AppMarketplaceAddresses','CreationTime','datetime2',0,0,0),
('AppMarketplaceAddresses','CreatorUserId','bigint',0,1,0),
('AppMarketplaceAddresses','LastModificationTime','datetime2',0,1,0),
('AppMarketplaceAddresses','LastModifierUserId','bigint',0,1,0),
('AppMarketplaceAddresses','IsDeleted','bit',0,0,0),
('AppMarketplaceAddresses','DeleterUserId','bigint',0,1,0),
('AppMarketplaceAddresses','DeletionTime','datetime2',0,1,0),
('AppMarketplaceContacts','Id','bigint',0,0,0),
('AppMarketplaceContacts','OwnerId','int',0,1,0),
('AppMarketplaceContacts','TradeName','nvarchar',500,0,0),
('AppMarketplaceContacts','LanguageId','bigint',0,1,0),
('AppMarketplaceContacts','LanguageCode','nvarchar',100,1,0),
('AppMarketplaceContacts','CurrencyId','bigint',0,1,0),
('AppMarketplaceContacts','CurrencyCode','nvarchar',100,1,0),
('AppMarketplaceContacts','EMailAddress','nvarchar',200,1,0),
('AppMarketplaceContacts','Website','nvarchar',200,1,0),
('AppMarketplaceContacts','AccountId','bigint',0,1,0),
('AppMarketplaceContacts','ParentId','bigint',0,1,0),
('AppMarketplaceContacts','ParentCode','nvarchar',100,1,0),
('AppMarketplaceContacts','AccountType','nvarchar',100,1,0),
('AppMarketplaceContacts','AccountTypeId','bigint',0,0,0),
('AppMarketplaceContacts','TimeStamp','datetime2',0,0,0),
('AppMarketplaceContacts','IsProfileData','bit',0,0,0),
('AppMarketplaceContacts','IsHidden','bit',0,0,0),
('AppMarketplaceContacts','Phone1TypeId','bigint',0,1,0),
('AppMarketplaceContacts','Phone1TypeName','nvarchar',500,1,0),
('AppMarketplaceContacts','Phone1CountryKey','nvarchar',20,1,0),
('AppMarketplaceContacts','Phone1Number','nvarchar',40,1,0),
('AppMarketplaceContacts','Phone1Ext','nvarchar',20,1,0),
('AppMarketplaceContacts','Phone2TypeId','bigint',0,1,0),
('AppMarketplaceContacts','Phone2TypeName','nvarchar',500,1,0),
('AppMarketplaceContacts','Phone2CountryKey','nvarchar',20,1,0),
('AppMarketplaceContacts','Phone2Number','nvarchar',40,1,0),
('AppMarketplaceContacts','Phone2Ext','nvarchar',20,1,0),
('AppMarketplaceContacts','Phone3TypeId','bigint',0,1,0),
('AppMarketplaceContacts','Phone3TypeName','nvarchar',500,1,0),
('AppMarketplaceContacts','Phone3CountryKey','nvarchar',20,1,0),
('AppMarketplaceContacts','Phone3Number','nvarchar',40,1,0),
('AppMarketplaceContacts','Phone3Ext','nvarchar',20,1,0),
('AppMarketplaceContacts','AppMarketplaceContactId','bigint',0,1,0),
('AppMarketplaceContactAddresses','Id','bigint',0,0,1),
('AppMarketplaceContactAddresses','ContactId','bigint',0,0,0),
('AppMarketplaceContactAddresses','ContactCode','nvarchar',100,1,0),
('AppMarketplaceContactAddresses','AddressTypeId','bigint',0,0,0),
('AppMarketplaceContactAddresses','AddressTypeCode','nvarchar',100,1,0),
('AppMarketplaceContactAddresses','AddressId','bigint',0,0,0),
('AppMarketplaceContactAddresses','AddressCode','nvarchar',100,1,0),
('AppMarketplaceContactAddresses','TimeStamp','datetime2',0,0,0);

SELECT e.TableName, e.ColumnName, e.TypeName AS ExpectedType,
       e.MaxLength AS ExpectedMaxLength, e.IsNullable AS ExpectedNullable,
       e.IsIdentity AS ExpectedIdentity, ty.name AS ActualType,
       c.max_length AS ActualMaxLength, c.is_nullable AS ActualNullable,
       c.is_identity AS ActualIdentity
FROM @Columns e
LEFT JOIN sys.tables t ON t.object_id = OBJECT_ID(N'dbo.' + e.TableName, N'U')
LEFT JOIN sys.columns c ON c.object_id = t.object_id AND c.name = e.ColumnName
LEFT JOIN sys.types ty ON ty.user_type_id = c.user_type_id
WHERE c.column_id IS NULL OR ty.name <> e.TypeName
   OR (e.TypeName = N'nvarchar' AND c.max_length <> e.MaxLength)
   OR c.is_nullable <> e.IsNullable OR c.is_identity <> e.IsIdentity
ORDER BY e.TableName, e.ColumnName;

DECLARE @Indexes TABLE (TableName sysname, IndexName sysname, ColumnName sysname);
INSERT INTO @Indexes VALUES
('AppEntityRatings','IX_AppEntityRatings_EntityId','EntityId'),
('AppEntityRatings','IX_AppEntityRatings_EntityObjectTypeId','EntityObjectTypeId'),
('AppEntityRatings','IX_AppEntityRatings_ObjectId','ObjectId'),
('AppMarketplaceAddresses','IX_AppMarketplaceAddresses_CountryId','CountryId'),
('AppMarketplaceContactAddresses','IX_AppMarketplaceContactAddresses_AddressId','AddressId'),
('AppMarketplaceContactAddresses','IX_AppMarketplaceContactAddresses_AddressTypeId','AddressTypeId'),
('AppMarketplaceContactAddresses','IX_AppMarketplaceContactAddresses_ContactId','ContactId'),
('AppMarketplaceContacts','IX_AppMarketplaceContacts_AppMarketplaceContactId','AppMarketplaceContactId'),
('AppMarketplaceContacts','IX_AppMarketplaceContacts_CurrencyId','CurrencyId'),
('AppMarketplaceContacts','IX_AppMarketplaceContacts_LanguageId','LanguageId'),
('AppMarketplaceContacts','IX_AppMarketplaceContacts_ParentId','ParentId'),
('AppMarketplaceContacts','IX_AppMarketplaceContacts_Phone1TypeId','Phone1TypeId'),
('AppMarketplaceContacts','IX_AppMarketplaceContacts_Phone2TypeId','Phone2TypeId'),
('AppMarketplaceContacts','IX_AppMarketplaceContacts_Phone3TypeId','Phone3TypeId');

SELECT e.TableName, e.IndexName, e.ColumnName
FROM @Indexes e
WHERE NOT EXISTS (
    SELECT 1
    FROM sys.indexes i
    JOIN sys.index_columns k ON k.object_id = i.object_id AND k.index_id = i.index_id
    JOIN sys.columns c ON c.object_id = k.object_id AND c.column_id = k.column_id
    WHERE i.object_id = OBJECT_ID(N'dbo.' + e.TableName)
      AND i.name = e.IndexName AND i.is_disabled = 0
      AND i.is_unique = 0 AND i.has_filter = 0
      AND k.key_ordinal = 1 AND c.name = e.ColumnName
      AND NOT EXISTS (
          SELECT 1 FROM sys.index_columns k2
          WHERE k2.object_id = i.object_id AND k2.index_id = i.index_id
            AND k2.key_ordinal > 1
      )
);

SELECT DB_NAME() AS DatabaseName, MigrationId, ProductVersion
FROM dbo.__EFMigrationsHistory
WHERE MigrationId = N'20241204142941_addAppEntityRatings';
