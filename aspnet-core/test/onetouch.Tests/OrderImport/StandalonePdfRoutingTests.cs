using System.Collections.Generic;
using System;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using onetouch.AppSiiwiiTransaction;
using onetouch.AppSiiwiiTransaction.OrderImport;
using onetouch.Configuration;
using Xunit;

namespace onetouch.Tests.OrderImport
{
    public class StandalonePdfRoutingTests
    {
        private sealed class ConfigurationAccessor : IAppConfigurationAccessor
        {
            public IConfigurationRoot Configuration { get; } = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string> { ["OrderImport:Provider"] = "Gemini" })
                .Build();
        }

        private sealed class CapturingResolver : IOrderDocumentExtractionProviderResolver
        {
            public OrderImportFile File { get; private set; }

            public Task<OrderImportDraftDto> ExtractAsync(string providerKey, OrderImportFile file, CancellationToken cancellationToken = default)
            {
                File = file;
                return Task.FromResult(new OrderImportDraftDto { OrderNumber = "123" });
            }
        }

        private sealed class FailingNativeResolver : IOrderDocumentExtractionProviderResolver
        {
            public int Calls { get; private set; }
            public string FallbackText { get; private set; }
            public bool FallbackHasPdf { get; private set; }

            public Task<OrderImportDraftDto> ExtractAsync(string providerKey, OrderImportFile file, CancellationToken cancellationToken = default)
            {
                Calls++;
                if (Calls == 1)
                {
                    var type = typeof(OrderDocumentImportAppService).Assembly.GetType("onetouch.AppSiiwiiTransaction.GeminiUnavailableException", true);
                    return Task.FromException<OrderImportDraftDto>((Exception)Activator.CreateInstance(type, new object[] { "Unavailable", null }));
                }
                FallbackText = file.ExtractedText;
                FallbackHasPdf = file.PdfAttachments.Any();
                return Task.FromResult(new OrderImportDraftDto { OrderNumber = "123" });
            }
        }

        private static byte[] TextPdf()
        {
            var content = "BT /F1 12 Tf 40 700 Td (Order number 123) Tj ET\n";
            var objects = new[]
            {
                "<< /Type /Catalog /Pages 2 0 R >>",
                "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
                "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
                "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
                "<< /Length " + content.Length + " >>\nstream\n" + content + "endstream"
            };
            var pdf = "%PDF-1.4\n";
            var offsets = new List<int>();
            for (var i = 0; i < objects.Length; i++)
            {
                offsets.Add(pdf.Length);
                pdf += (i + 1) + " 0 obj\n" + objects[i] + "\nendobj\n";
            }
            var xref = pdf.Length;
            pdf += "xref\n0 " + (objects.Length + 1) + "\n0000000000 65535 f \n";
            foreach (var offset in offsets) pdf += offset.ToString("D10") + " 00000 n \n";
            pdf += "trailer\n<< /Size " + (objects.Length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
            return Encoding.ASCII.GetBytes(pdf);
        }

        [Fact]
        public async Task Retries_with_selectable_text_when_native_pdf_is_unavailable()
        {
            var resolver = new FailingNativeResolver();
            var service = new OrderDocumentImportAppService(new ConfigurationAccessor(), resolver, new UnavailableCatalogTools());
            var draft = await service.ExtractAsync(new OrderImportFile { FileName = "order.pdf", Content = TextPdf() });

            Assert.Equal(2, resolver.Calls);
            Assert.Contains("Order number 123", resolver.FallbackText);
            Assert.False(resolver.FallbackHasPdf);
            Assert.Contains(draft.Warnings, warning => warning.Contains("selectable text"));
        }

        [Fact]
        public async Task Gemini_receives_original_pdf_without_client_extracted_text()
        {
            var content = Encoding.ASCII.GetBytes("%PDF-1.4\nexample");
            var resolver = new CapturingResolver();
            var service = new OrderDocumentImportAppService(new ConfigurationAccessor(), resolver, new UnavailableCatalogTools());

            var draft = await service.ExtractAsync(new OrderImportFile { FileName = "order.pdf", Content = content });

            Assert.Equal("123", draft.OrderNumber);
            Assert.Equal(content, Assert.Single(resolver.File.PdfAttachments).Content);
            Assert.Equal("order.pdf", resolver.File.PdfAttachments[0].FileName);
        }

        [Fact]
        public async Task Rejects_non_pdf_content_before_calling_provider()
        {
            var resolver = new CapturingResolver();
            var service = new OrderDocumentImportAppService(new ConfigurationAccessor(), resolver, new UnavailableCatalogTools());

            await Assert.ThrowsAsync<Abp.UI.UserFriendlyException>(() =>
                service.ExtractAsync(new OrderImportFile { FileName = "order.pdf", Content = Encoding.ASCII.GetBytes("invalid") }));
            Assert.Null(resolver.File);
        }
    }
}
