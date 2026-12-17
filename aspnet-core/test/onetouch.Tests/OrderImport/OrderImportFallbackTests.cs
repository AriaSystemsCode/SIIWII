using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using NPOI.XSSF.UserModel;
using onetouch.AppSiiwiiTransaction;
using onetouch.AppSiiwiiTransaction.OrderImport;
using onetouch.Configuration;
using Xunit;

namespace onetouch.Tests.OrderImport
{
    public class OrderImportFallbackTests
    {
        private sealed class ConfigurationAccessor : IAppConfigurationAccessor
        {
            public IConfigurationRoot Configuration { get; } = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string> { ["OrderImport:Provider"] = "Gemini" })
                .Build();
        }

        private sealed class UnavailableGemini : IOrderDocumentExtractionProviderResolver
        {
            public bool Called { get; private set; }

            public Task<OrderImportDraftDto> ExtractAsync(string providerKey, OrderImportFile file, CancellationToken cancellationToken = default)
            {
                Called = true;
                var type = typeof(OrderDocumentImportAppService).Assembly.GetType("onetouch.AppSiiwiiTransaction.GeminiUnavailableException", true);
                var exception = (Exception)Activator.CreateInstance(type, new object[] { "Gemini timed out.", null });
                return Task.FromException<OrderImportDraftDto>(exception);
            }
        }

        [Fact]
        public async Task Returns_labeled_excel_draft_after_gemini_is_unavailable()
        {
            using var workbook = new XSSFWorkbook();
            var sheet = workbook.CreateSheet("Order");
            var metadata = sheet.CreateRow(0);
            metadata.CreateCell(0).SetCellValue("İşemri No");
            metadata.CreateCell(1).SetCellValue("000123");
            var header = sheet.CreateRow(1);
            foreach (var pair in new[] { (0, "SiparisNo"), (1, "Stok Tanımı"), (2, "Miktar"), (3, "Fiyat"), (4, "Dvz") })
                header.CreateCell(pair.Item1).SetCellValue(pair.Item2);
            var row = sheet.CreateRow(2);
            row.CreateCell(0).SetCellValue("ORDER-1");
            row.CreateCell(1).SetCellValue("YGRC-39 12.5 CM");
            row.CreateCell(2).SetCellValue(5);
            row.CreateCell(3).SetCellValue("0,119");
            row.CreateCell(4).SetCellValue("USD");
            using var stream = new MemoryStream();
            workbook.Write(stream, true);
            var resolver = new UnavailableGemini();
            var service = new OrderDocumentImportAppService(new ConfigurationAccessor(), resolver, new UnavailableCatalogTools());

            var draft = await service.ExtractAsync(new OrderImportFile { FileName = "order.xlsx", Content = stream.ToArray() });

            Assert.True(resolver.Called);
            Assert.Equal("Excel", draft.Provider);
            Assert.Equal("000123", draft.OrderNumber);
            Assert.Equal(0.119m, Assert.Single(draft.Items).UnitPrice);
            Assert.Contains(draft.Warnings, warning => warning.Contains("read directly from Excel"));
        }
    }
}
