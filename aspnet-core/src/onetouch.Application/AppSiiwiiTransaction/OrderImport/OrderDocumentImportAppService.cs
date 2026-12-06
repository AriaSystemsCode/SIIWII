using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Abp.Application.Services;
using Abp.UI;
using MimeKit;
using NPOI.SS.UserModel;
using NPOI.XSSF.UserModel;
using onetouch.AppSiiwiiTransaction.OrderImport;
using onetouch.Configuration;

namespace onetouch.AppSiiwiiTransaction
{
    public class OrderDocumentImportAppService : ApplicationService, IOrderDocumentImportAppService
    {
        private const int MaxFileSizeBytes = 20 * 1024 * 1024;
        private readonly IAppConfigurationAccessor _configurationAccessor;
        private readonly IOrderDocumentExtractionProviderResolver _providerResolver;

        public OrderDocumentImportAppService(
            IAppConfigurationAccessor configurationAccessor,
            IOrderDocumentExtractionProviderResolver providerResolver)
        {
            _configurationAccessor = configurationAccessor;
            _providerResolver = providerResolver;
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
            var emailWarnings = new System.Collections.Generic.List<string>();
            var sourceReadTimer = Stopwatch.StartNew();
            if (string.Equals(extension, ".xlsx", StringComparison.OrdinalIgnoreCase))
            {
                file.ExtractedText = ExtractWorkbookText(file.Content);
                if (string.IsNullOrWhiteSpace(file.ExtractedText))
                {
                    throw new UserFriendlyException("No cell data was found in this workbook.");
                }
            }
            else if (string.Equals(extension, ".pdf", StringComparison.OrdinalIgnoreCase))
            {
                if (string.IsNullOrWhiteSpace(file.ExtractedText))
                {
                    throw new UserFriendlyException("No selectable text was found in this PDF. Scanned PDFs need OCR before local extraction.");
                }
            }
            else if (string.Equals(extension, ".eml", StringComparison.OrdinalIgnoreCase))
            {
                file.ExtractedText = ExtractEmailText(file.Content, emailWarnings);
                if (string.IsNullOrWhiteSpace(file.ExtractedText))
                {
                    throw new UserFriendlyException("No readable order text was found in this email. If the order is in a PDF attachment, save and upload that PDF separately.");
                }
            }
            else
            {
                throw new UserFriendlyException("Choose a PDF, XLSX, or EML order document.");
            }
            sourceReadTimer.Stop();

            var configuration = _configurationAccessor.Configuration;
            var providerKey = configuration["OrderImport:Provider"];
            if (string.IsNullOrWhiteSpace(providerKey))
            {
                providerKey = "OpenAI";
            }

            var aiExtractionTimer = Stopwatch.StartNew();
            var draft = await _providerResolver.ExtractAsync(providerKey, file);
            aiExtractionTimer.Stop();
            draft.SourceReadDurationSeconds = string.Equals(extension, ".pdf", StringComparison.OrdinalIgnoreCase)
                ? null
                : sourceReadTimer.Elapsed.TotalSeconds;
            draft.AiExtractionDurationSeconds = aiExtractionTimer.Elapsed.TotalSeconds;
            draft.Warnings ??= new System.Collections.Generic.List<string>();
            draft.Warnings.AddRange(emailWarnings);
            return draft;
        }

        private static string ExtractEmailText(byte[] content, System.Collections.Generic.ICollection<string> warnings)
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
                var fileName = mimePart?.FileName;
                if (mimePart == null || string.IsNullOrWhiteSpace(fileName))
                {
                    continue;
                }

                var attachmentExtension = Path.GetExtension(fileName);
                using (var attachmentStream = new MemoryStream())
                {
                    mimePart.Content?.DecodeTo(attachmentStream);
                    var attachmentBytes = attachmentStream.ToArray();
                    if (string.Equals(attachmentExtension, ".xlsx", StringComparison.OrdinalIgnoreCase))
                    {
                        var workbookText = ExtractWorkbookText(attachmentBytes);
                        if (!string.IsNullOrWhiteSpace(workbookText))
                        {
                            output.AppendLine().AppendLine("ORDER ATTACHMENT: " + fileName).AppendLine(workbookText);
                        }
                    }
                    else if (string.Equals(attachmentExtension, ".txt", StringComparison.OrdinalIgnoreCase) ||
                             string.Equals(attachmentExtension, ".csv", StringComparison.OrdinalIgnoreCase))
                    {
                        var attachmentText = Encoding.UTF8.GetString(attachmentBytes).Trim();
                        if (!string.IsNullOrWhiteSpace(attachmentText))
                        {
                            output.AppendLine().AppendLine("ORDER ATTACHMENT: " + fileName).AppendLine(attachmentText);
                        }
                    }
                    else if (string.Equals(attachmentExtension, ".pdf", StringComparison.OrdinalIgnoreCase))
                    {
                        warnings.Add("This email has a PDF attachment that was not read. Save the attachment and upload the PDF directly.");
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
