using System.IO;
using NPOI.XSSF.UserModel;
using onetouch.AppSiiwiiTransaction;
using Xunit;

namespace onetouch.Tests.OrderImport
{
    public class TurkishOrderWorkbookReaderTests
    {
        [Fact]
        public void Builds_structured_draft_without_an_AI_provider()
        {
            using var workbook = new XSSFWorkbook();
            var sheet = workbook.CreateSheet("Order");
            sheet.CreateRow(0).CreateCell(14).SetCellValue("16.11.2026");
            var metadata = sheet.CreateRow(3);
            metadata.CreateCell(0).SetCellValue("İşemri No");
            metadata.CreateCell(3).SetCellValue("0000645907");
            var header = sheet.CreateRow(7);
            foreach (var pair in new[] { (0, "SiparisNo"), (2, "Stok Tanımı"), (8, "Miktar"), (10, "Fiyat"), (12, "Dvz"), (16, "Musteri PO") })
                header.CreateCell(pair.Item1).SetCellValue(pair.Item2);
            var row = sheet.CreateRow(8);
            row.CreateCell(0).SetCellValue("M850008");
            row.CreateCell(2).SetCellValue("YGRC-39 12.5 CM");
            row.CreateCell(8).SetCellValue(1249);
            row.CreateCell(10).SetCellValue("0,119000");
            row.CreateCell(12).SetCellValue("USD");
            row.CreateCell(16).SetCellValue("PO 791845");
            sheet.CreateRow(17).CreateCell(0).SetCellValue("Ödeme Şekli:");
            using var stream = new MemoryStream();
            workbook.Write(stream, true);

            var draft = TurkishOrderWorkbookReader.TryReadDraft(stream.ToArray());

            Assert.NotNull(draft);
            Assert.Equal("Excel", draft.Provider);
            Assert.Equal("0000645907", draft.OrderNumber);
            Assert.Equal("2026-11-16", draft.OrderDate);
            Assert.Equal("USD", draft.CurrencyCode);
            Assert.Equal("PO 791845", draft.Reference);
            Assert.Single(draft.Items);
            Assert.Equal(0.119m, draft.Items[0].UnitPrice);
            Assert.Equal("Not checked", draft.Items[0].CatalogMatchStatus);
        }

        [Fact]
        public void Reads_stock_description_and_decimal_comma_prices_without_using_order_number_as_sku()
        {
            using var workbook = new XSSFWorkbook();
            var sheet = workbook.CreateSheet("Order");
            var header = sheet.CreateRow(3);
            header.CreateCell(0).SetCellValue("SiparisNo");
            header.CreateCell(2).SetCellValue("Stok Tanımı");
            header.CreateCell(8).SetCellValue("Miktar");
            header.CreateCell(10).SetCellValue("Fiyat");
            var first = sheet.CreateRow(4);
            first.CreateCell(0).SetCellValue("M850008");
            first.CreateCell(2).SetCellValue("YGRC-39 GSBN8 12.5 CM");
            first.CreateCell(8).SetCellValue(1249);
            first.CreateCell(10).SetCellValue("0,119000");
            var second = sheet.CreateRow(5);
            second.CreateCell(0).SetCellValue("M850008");
            second.CreateCell(2).SetCellValue("YGRC-39 GSBN8 13 CM");
            second.CreateCell(8).SetCellValue(2918);
            second.CreateCell(10).SetCellValue("0,121200");
            using var stream = new MemoryStream();
            workbook.Write(stream, true);

            var lines = TurkishOrderWorkbookReader.Read(stream.ToArray());

            Assert.Equal(2, lines.Count);
            Assert.Equal("YGRC-39", lines[0].ItemCode);
            Assert.Equal("YGRC-39 GSBN8 12.5 CM", lines[0].Description);
            Assert.Equal(1249m, lines[0].Quantity);
            Assert.Equal(0.119m, lines[0].UnitPrice);
            Assert.Equal(0.1212m, lines[1].UnitPrice);
            Assert.Null(lines[0].CatalogItemId);
        }
    }
}
