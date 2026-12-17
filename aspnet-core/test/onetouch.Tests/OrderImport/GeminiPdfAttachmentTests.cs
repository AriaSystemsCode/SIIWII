using System;
using System.Collections.Generic;
using System.Reflection;
using System.Text;
using System.Text.Json;
using onetouch.AppSiiwiiTransaction;
using onetouch.AppSiiwiiTransaction.OrderImport;
using Xunit;

namespace onetouch.Tests.OrderImport
{
    public class GeminiPdfAttachmentTests
    {
        [Fact]
        public void Email_pdf_is_included_as_a_gemini_document_part()
        {
            var pdf = Encoding.ASCII.GetBytes("%PDF-1.4\nTest");
            var eml = Encoding.ASCII.GetBytes(
                "From: buyer@example.com\r\nSubject: Order\r\nMIME-Version: 1.0\r\n" +
                "Content-Type: multipart/mixed; boundary=order-boundary\r\n\r\n" +
                "--order-boundary\r\nContent-Type: text/plain\r\n\r\nPlease see attached.\r\n" +
                "--order-boundary\r\nContent-Type: application/pdf; name=order.pdf\r\n" +
                "Content-Disposition: attachment; filename=order.pdf\r\nContent-Transfer-Encoding: base64\r\n\r\n" +
                Convert.ToBase64String(pdf) + "\r\n--order-boundary--\r\n");
            var extract = typeof(OrderDocumentImportAppService).GetMethod("ExtractEmailText", BindingFlags.NonPublic | BindingFlags.Static);
            var warnings = new List<string>();
            var attachments = new List<OrderImportPdfAttachment>();
            var text = (string)extract.Invoke(null, new object[] { eml, warnings, attachments, true });
            Assert.Contains("Please see attached", text);
            Assert.Empty(warnings);
            Assert.Equal(pdf, Assert.Single(attachments).Content);

            var content = typeof(GeminiOrderDocumentExtractionProvider).GetMethod("OrderContent", BindingFlags.NonPublic | BindingFlags.Static);
            var body = content.Invoke(null, new object[] { text, attachments });
            using var json = JsonDocument.Parse(JsonSerializer.Serialize(body));
            var inline = json.RootElement.GetProperty("parts")[1].GetProperty("inlineData");
            Assert.Equal("application/pdf", inline.GetProperty("mimeType").GetString());
            Assert.Equal(Convert.ToBase64String(pdf), inline.GetProperty("data").GetString());
        }
    }
}
