using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Abp.Application.Services;
using Abp.UI;
using MimeKit;
using NPOI.SS.UserModel;
using NPOI.XSSF.UserModel;
using onetouch.AppItems.Mcp;
using UglyToad.PdfPig;
using UglyToad.PdfPig.DocumentLayoutAnalysis.TextExtractor;
using onetouch.AppSiiwiiTransaction.OrderImport;
using onetouch.Configuration;

namespace onetouch.AppSiiwiiTransaction
{
    public class OrderDocumentImportAppService : ApplicationService, IOrderDocumentImportAppService
    {
        private const int MaxFileSizeBytes = 20 * 1024 * 1024;
        private readonly IAppConfigurationAccessor _configurationAccessor;
        private readonly IOrderDocumentExtractionProviderResolver _providerResolver;
        private readonly ICatalogMcpToolExecutor _catalogTools;

        public OrderDocumentImportAppService(
            IAppConfigurationAccessor configurationAccessor,
            IOrderDocumentExtractionProviderResolver providerResolver,
            ICatalogMcpToolExecutor catalogTools)
        {
            _configurationAccessor = configurationAccessor;
            _providerResolver = providerResolver;
            _catalogTools = catalogTools;
        }

        public async Task<OrderImportDraftDto> ExtractAsync(OrderImportFile file)
        {
            if (file == null || file.Content == null || file.Content.Length == 0)
            {
                throw new UserFriendlyException("Choose a PDF, XLSX, or EML order document to import.");
            }

            if (file.Content.Length > MaxFileSizeBytes)
            {
                throw new UserFriendlyException("The order file must be 20 MB or smaller.");
            }

            var extension = Path.GetExtension(file.FileName);
            var configuration = _configurationAccessor.Configuration;
            var providerKey = configuration["OrderImport:Provider"];
            if (string.IsNullOrWhiteSpace(providerKey)) providerKey = "OpenAI";
            var useGemini = string.Equals(providerKey, "Gemini", StringComparison.OrdinalIgnoreCase);
            file.Progress?.Invoke("source", "Reading the order document on the server.");
            // Only attachments decoded by the backend are accepted.
            file.PdfAttachments = new List<OrderImportPdfAttachment>();
            // Extract the order first. Catalog checks are available during review.
            file.ExtractWithoutCatalogTools = true;
            var emailWarnings = new System.Collections.Generic.List<string>();
            List<OrderImportLineDraftDto> workbookLines = null;
            string pdfTextFallback = null;
            var sourceReadTimer = Stopwatch.StartNew();
            if (string.Equals(extension, ".xlsx", StringComparison.OrdinalIgnoreCase))
            {
                file.ExtractedText = ExtractWorkbookText(file.Content);
                workbookLines = TurkishOrderWorkbookReader.Read(file.Content);
                if (workbookLines.Count > 0)
                {
                    var hints = new StringBuilder(file.ExtractedText);
                    hints.AppendLine().AppendLine("Parsed order lines (document values; itemCode may be a model-code suggestion):");
                    foreach (var line in workbookLines)
                    {
                        hints.AppendLine(System.Text.Json.JsonSerializer.Serialize(line));
                    }
                    file.ExtractedText = hints.ToString();
                }
                if (string.IsNullOrWhiteSpace(file.ExtractedText))
                {
                    throw new UserFriendlyException("No cell data was found in this workbook.");
                }
            }
            else if (string.Equals(extension, ".pdf", StringComparison.OrdinalIgnoreCase))
            {
                if (file.Content.Length < 5 || Encoding.ASCII.GetString(file.Content, 0, 5) != "%PDF-")
                    throw new UserFriendlyException("This file is not a valid PDF.");
                if (useGemini)
                {
                    file.PdfAttachments.Add(new OrderImportPdfAttachment { FileName = file.FileName, Content = file.Content });
                    file.ExtractedText = "The original order PDF is attached.";
                    // Keep a text alternative for digital PDFs if native PDF generation stalls.
                    try
                    {
                        var text = ExtractPdfText(file.Content);
                        if (!string.IsNullOrWhiteSpace(text)) pdfTextFallback = text;
                    }
                    catch (UserFriendlyException)
                    {
                        // Gemini can still read the original PDF when local parsing fails.
                    }
                }
                else
                {
                    file.ExtractedText = ExtractPdfText(file.Content);
                    if (string.IsNullOrWhiteSpace(file.ExtractedText))
                        throw new UserFriendlyException("This PDF has no selectable text. Use Gemini for scanned PDFs.");
                }
            }
            else if (string.Equals(extension, ".eml", StringComparison.OrdinalIgnoreCase))
            {
                file.ExtractedText = ExtractEmailText(file.Content, emailWarnings, file.PdfAttachments, useGemini);
                if (string.IsNullOrWhiteSpace(file.ExtractedText) && file.PdfAttachments.Count == 0)
                {
                    throw new UserFriendlyException("No readable order text was found in this email. If the order is in a PDF attachment, save and upload that PDF separately.");
                }
            }
            else
            {
                throw new UserFriendlyException("Choose a PDF, XLSX, or EML order document.");
            }
            sourceReadTimer.Stop();
            file.Progress?.Invoke("source", $"Document preparation completed in {sourceReadTimer.Elapsed.TotalSeconds:F1}s.");

            var aiExtractionTimer = Stopwatch.StartNew();
            file.Progress?.Invoke("ai", "Starting order extraction with the configured AI provider.");
            OrderImportDraftDto draft;
            try
            {
                if (pdfTextFallback != null)
                {
                    var seconds = int.TryParse(configuration["OrderImport:Gemini:PdfNativeTimeoutSeconds"], out var configuredSeconds)
                        ? Math.Clamp(configuredSeconds, 10, 180) : 35;
                    using var nativeDeadline = new CancellationTokenSource(TimeSpan.FromSeconds(seconds));
                    var retryAsText = false;
                    try
                    {
                        draft = await _providerResolver.ExtractAsync(providerKey, file, nativeDeadline.Token);
                    }
                    catch (OperationCanceledException) when (nativeDeadline.IsCancellationRequested)
                    {
                        file.Progress?.Invoke("retry", $"The original PDF request reached its {seconds}s deadline. Switching to selectable PDF text.");
                        retryAsText = true;
                        draft = null;
                    }
                    catch (GeminiUnavailableException)
                    {
                        file.Progress?.Invoke("retry", "The original PDF request was unavailable. Switching to selectable PDF text.");
                        retryAsText = true;
                        draft = null;
                    }
                    if (retryAsText)
                    {
                        file.PdfAttachments.Clear();
                        file.ExtractedText = pdfTextFallback;
                        draft = await _providerResolver.ExtractAsync(providerKey, file);
                        emailWarnings.Add("Gemini's original PDF request did not complete. The order was extracted from the PDF's selectable text. Verify the layout and values.");
                    }
                }
                else
                {
                    draft = await _providerResolver.ExtractAsync(providerKey, file);
                }
            }
            catch (GeminiUnavailableException exception)
            {
                // Keep the Gemini attempt first. Use only a recognized, fully parsed
                // workbook layout as a fallback and make the source visible to reviewers.
                draft = string.Equals(extension, ".xlsx", StringComparison.OrdinalIgnoreCase)
                    ? TurkishOrderWorkbookReader.TryReadDraft(file.Content) : null;
                if (draft == null) throw new UserFriendlyException(exception.Message + " Please retry later.");
                file.Progress?.Invoke("retry", "AI was unavailable. Using the recognized Excel layout as a fallback.");
                draft.Warnings.Add(exception.Message + " This draft was read directly from Excel. Review all fields and validate products before continuing.");
            }
            aiExtractionTimer.Stop();
            file.Progress?.Invoke("ai", $"Order extraction finished in {aiExtractionTimer.Elapsed.TotalSeconds:F1}s.");
            if (workbookLines?.Count > 0)
            {
                // Keep spreadsheet values intact even if the model reformats or omits them.
                var suggestions = draft.Items ?? new List<OrderImportLineDraftDto>();
                foreach (var line in workbookLines)
                {
                    var matching = suggestions.Where(item =>
                        item.Quantity == line.Quantity && item.UnitPrice == line.UnitPrice &&
                        string.Equals(item.Description?.Trim(), line.Description, StringComparison.OrdinalIgnoreCase)).ToList();
                    if (matching.Count == 1)
                    {
                        var suggestion = matching[0];
                        line.CatalogItemId = suggestion.CatalogItemId;
                        line.CatalogItemCode = suggestion.CatalogItemCode;
                        line.CatalogItemName = suggestion.CatalogItemName;
                        line.CatalogItemPrice = suggestion.CatalogItemPrice;
                        line.CatalogMatchStatus = suggestion.CatalogMatchStatus;
                    }
                    else
                    {
                        line.CatalogMatchStatus = "Not checked";
                    }
                }
                draft.Items = workbookLines;
                if (workbookLines.Any(line => !string.IsNullOrEmpty(line.ItemCode)))
                {
                    emailWarnings.Add("The item code was inferred from the beginning of Stok Tanımı. Verify it against the shared catalog; it may identify a product family.");
                }
            }
            draft.SourceReadDurationSeconds = sourceReadTimer.Elapsed.TotalSeconds;
            draft.AiExtractionDurationSeconds = aiExtractionTimer.Elapsed.TotalSeconds;
            draft.Warnings ??= new System.Collections.Generic.List<string>();
            draft.Warnings.AddRange(emailWarnings);
            var catalogTimer = Stopwatch.StartNew();
            file.Progress?.Invoke("catalog", "Checking shared products, stock and prices.");
            await OrderImportCatalogValidator.ValidateAsync(draft, _catalogTools, file.Progress);
            catalogTimer.Stop();
            file.Progress?.Invoke("catalog", $"Catalog checks finished in {catalogTimer.Elapsed.TotalSeconds:F1}s.");
            draft.CatalogValidationDurationSeconds = catalogTimer.Elapsed.TotalSeconds;
            return draft;
        }

        private static string ExtractPdfText(byte[] content)
        {
            try
            {
                using var document = PdfDocument.Open(content);
                var text = new StringBuilder();
                foreach (var page in document.GetPages())
                {
                    var pageText = ContentOrderTextExtractor.GetText(page);
                    if (!string.IsNullOrWhiteSpace(pageText))
                        text.AppendLine("PAGE " + page.Number).AppendLine(pageText);
                }
                return text.ToString().Trim();
            }
            catch (Exception exception)
            {
                throw new UserFriendlyException("The PDF could not be read. Check whether it is damaged or password protected.", exception);
            }
        }

        private static string ExtractEmailText(byte[] content, ICollection<string> warnings,
            List<OrderImportPdfAttachment> pdfAttachments, bool useGemini)
        {
            MimeMessage message;
            try
            {
                using (var stream = new MemoryStream(content))
                {
                    message = MimeMessage.Load(stream);
                }
            }
            catch (Exception exception)
            {
                throw new UserFriendlyException("This EML file could not be read. Make sure it is a valid email file.", exception);
            }

            var output = new StringBuilder();
            if (!string.IsNullOrWhiteSpace(message.Subject))
            {
                output.AppendLine("EMAIL SUBJECT: " + message.Subject.Trim());
            }
            if (!string.IsNullOrWhiteSpace(message.From?.ToString()))
            {
                output.AppendLine("EMAIL FROM: " + message.From);
            }
            if (message.Date != DateTimeOffset.MinValue)
            {
                output.AppendLine("EMAIL DATE: " + message.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
            }

            var body = message.TextBody;
            if (string.IsNullOrWhiteSpace(body) && !string.IsNullOrWhiteSpace(message.HtmlBody))
            {
                body = HtmlToPlainText(message.HtmlBody);
            }
            if (!string.IsNullOrWhiteSpace(body))
            {
                output.AppendLine("EMAIL BODY:").AppendLine(body.Trim());
            }

            foreach (var attachment in message.Attachments)
            {
                var mimePart = attachment as MimePart;
                var isPdf = string.Equals(mimePart?.ContentType?.MimeType, "application/pdf", StringComparison.OrdinalIgnoreCase);
                var fileName = mimePart?.FileName;
                if (string.IsNullOrWhiteSpace(fileName) && isPdf) fileName = "attachment.pdf";
                if (mimePart == null || string.IsNullOrWhiteSpace(fileName))
                {
                    continue;
                }

                var attachmentExtension = Path.GetExtension(fileName);
                using (var attachmentStream = new MemoryStream())
                {
                    mimePart.Content?.DecodeTo(attachmentStream);
                    var attachmentBytes = attachmentStream.ToArray();
                    if (!isPdf && string.Equals(attachmentExtension, ".xlsx", StringComparison.OrdinalIgnoreCase))
                    {
                        var workbookText = ExtractWorkbookText(attachmentBytes);
                        if (!string.IsNullOrWhiteSpace(workbookText))
                        {
                            output.AppendLine().AppendLine("ORDER ATTACHMENT: " + fileName).AppendLine(workbookText);
                        }
                    }
                    else if (!isPdf && (string.Equals(attachmentExtension, ".txt", StringComparison.OrdinalIgnoreCase) ||
                             string.Equals(attachmentExtension, ".csv", StringComparison.OrdinalIgnoreCase)))
                    {
                        var attachmentText = Encoding.UTF8.GetString(attachmentBytes).Trim();
                        if (!string.IsNullOrWhiteSpace(attachmentText))
                        {
                            output.AppendLine().AppendLine("ORDER ATTACHMENT: " + fileName).AppendLine(attachmentText);
                        }
                    }
                    else if (isPdf || string.Equals(attachmentExtension, ".pdf", StringComparison.OrdinalIgnoreCase))
                    {
                        if (!useGemini)
                        {
                            warnings.Add("This email has a PDF attachment that was not read. Save the attachment and upload the PDF directly.");
                            continue;
                        }
                        if (attachmentBytes.Length < 5 || Encoding.ASCII.GetString(attachmentBytes, 0, 5) != "%PDF-")
                            throw new UserFriendlyException("An email PDF attachment is invalid.");
                        pdfAttachments.Add(new OrderImportPdfAttachment { FileName = fileName, Content = attachmentBytes });
                        output.AppendLine().AppendLine("PDF ATTACHMENT: " + fileName);
                    }
                }
            }

            return output.ToString().Trim();
        }

        private static string HtmlToPlainText(string html)
        {
            var withoutNonText = Regex.Replace(html, "<(script|style)[^>]*>.*?</\\1>", " ", RegexOptions.IgnoreCase | RegexOptions.Singleline);
            var withoutTags = Regex.Replace(withoutNonText, "<[^>]+>", " ");
            return WebUtility.HtmlDecode(withoutTags);
        }

        private static string ExtractWorkbookText(byte[] content)
        {
            var output = new StringBuilder();
            var formatter = new DataFormatter(CultureInfo.InvariantCulture);

            using (var stream = new MemoryStream(content))
            using (var workbook = new XSSFWorkbook(stream))
            {
                for (var sheetIndex = 0; sheetIndex < workbook.NumberOfSheets; sheetIndex++)
                {
                    var sheet = workbook.GetSheetAt(sheetIndex);
                    output.AppendLine("SHEET: " + sheet.SheetName);

                    var priceColumns = new System.Collections.Generic.HashSet<int>();
                    var headerLastRow = Math.Min(sheet.LastRowNum, sheet.FirstRowNum + 20);
                    for (var headerRowIndex = sheet.FirstRowNum; headerRowIndex <= headerLastRow; headerRowIndex++)
                    {
                        var headerRow = sheet.GetRow(headerRowIndex);
                        if (headerRow == null)
                        {
                            continue;
                        }

                        var firstHeaderCell = Math.Max(0, (int)headerRow.FirstCellNum);
                        var headerCellCount = Math.Max(0, (int)headerRow.LastCellNum - firstHeaderCell);
                        foreach (var columnIndex in Enumerable.Range(firstHeaderCell, headerCellCount))
                        {
                            var header = formatter.FormatCellValue(headerRow.GetCell(columnIndex)).Trim();
                            if (header.StartsWith("Fiyat", StringComparison.OrdinalIgnoreCase))
                            {
                                priceColumns.Add(columnIndex);
                            }
                        }
                    }

                    for (var rowIndex = sheet.FirstRowNum; rowIndex <= sheet.LastRowNum; rowIndex++)
                    {
                        var row = sheet.GetRow(rowIndex);
                        if (row == null)
                        {
                            continue;
                        }

                        var firstCell = Math.Max(0, (int)row.FirstCellNum);
                        var cellCount = Math.Max(0, (int)row.LastCellNum - firstCell);
                        var cells = Enumerable.Range(firstCell, cellCount)
                            .Select(columnIndex => new
                            {
                                Column = columnIndex,
                                Value = FormatWorkbookCell(row.GetCell(columnIndex), formatter, priceColumns.Contains(columnIndex))
                            })
                            .Where(cell => !string.IsNullOrWhiteSpace(cell.Value))
                            .Select(cell => $"{ColumnName(cell.Column)}: {cell.Value}")
                            .ToList();

                        if (cells.Count > 0)
                        {
                            output.Append("Row ").Append(rowIndex + 1).Append(": ")
                                .AppendLine(string.Join(" | ", cells));
                        }
                    }
                }
            }

            return output.ToString().Trim();
        }

        private static string FormatWorkbookCell(ICell cell, DataFormatter formatter, bool isPriceColumn)
        {
            if (cell == null)
            {
                return string.Empty;
            }

            var cellType = cell.CellType == CellType.Formula ? cell.CachedFormulaResultType : cell.CellType;
            if (cellType == CellType.Numeric)
            {
                if (DateUtil.IsCellDateFormatted(cell))
                {
                    return cell.DateCellValue.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                }

                var numberFormat = cell.CellStyle?.GetDataFormatString();
                if (!string.IsNullOrEmpty(numberFormat) && numberFormat.Contains("%"))
                {
                    return formatter.FormatCellValue(cell).Trim();
                }

                return cell.NumericCellValue.ToString("G", CultureInfo.InvariantCulture);
            }

            if (cellType == CellType.String)
            {
                var text = (cell.StringCellValue ?? string.Empty).Trim();
                if (isPriceColumn && Regex.IsMatch(text, @"^-?\d+(?:\.\d{3})*,\d+$|^-?\d+,\d+$"))
                {
                    return text.Replace(".", string.Empty).Replace(",", ".");
                }

                return text;
            }

            return formatter.FormatCellValue(cell).Trim();
        }

        private static string ColumnName(int zeroBasedColumn)
        {
            var column = zeroBasedColumn + 1;
            var name = string.Empty;
            while (column > 0)
            {
                var remainder = (column - 1) % 26;
                name = (char)('A' + remainder) + name;
                column = (column - 1) / 26;
            }

            return name;
        }
    }
}
