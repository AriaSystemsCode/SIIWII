using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using onetouch.EntityFrameworkCore;

namespace onetouch.Migrations
{
    [DbContext(typeof(onetouchDbContext))]
    [Migration("20261221120000_AddDiscontinuedItemStatuses")]
    public class AddDiscontinuedItemStatuses : Migration
    {
        public const string SeedSql = @"
IF (SELECT COUNT(DISTINCT Code) FROM SydObjects WHERE Code IN ('ITEM', 'ITEMS-LIST') AND IsDeleted = 0) <> 2
    THROW 50000, 'ITEM and ITEMS-LIST objects must exist before adding discontinued statuses.', 1;

INSERT INTO SycEntityObjectStatuses
    (CreationTime, IsDeleted, Code, Name, ObjectId, ObjectCode, IsDefault, TenantId)
SELECT GETDATE(), 0, 'DISCONTINUED', 'Discontinued', o.Id, o.Code, 0, NULL
FROM (SELECT Code, MIN(Id) AS Id FROM SydObjects
      WHERE Code IN ('ITEM', 'ITEMS-LIST') AND IsDeleted = 0 GROUP BY Code) o
WHERE NOT EXISTS (
    SELECT 1 FROM SycEntityObjectStatuses s
    WHERE s.ObjectId = o.Id AND s.Code = 'DISCONTINUED' AND s.TenantId IS NULL AND s.IsDeleted = 0
);";

        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(SeedSql);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Statuses can be referenced by existing entities and must be retained.
        }
    }
}
