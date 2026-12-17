using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using NPOI.SS.UserModel;
using NPOI.XSSF.UserModel;
using onetouch.AppSiiwiiTransaction.OrderImport;

namespace onetouch.AppSiiwiiTransaction
{
    public static class TurkishOrderWorkbookReader
    {
        public static OrderImportDraftDto TryReadDraft(byte[] content)
        {
            using var stream = new MemoryStream(content);
            using var workbook = new XSSFWorkbook(stream);
            // Ambiguous multi-sheet workbooks remain on the general extraction path.
            if (workbook.NumberOfSheets != 1) return null;
            var sheet = workbook.GetSheetAt(0);
            var formatter = new DataFormatter(CultureInfo.InvariantCulture);
            var lines = Read(content);
            if (lines.Count == 0 || lines.Any(line => !line.UnitPrice.HasValue || line.UnitPrice < 0)) return null;

            string orderNumber = null;
            string orderDate = null;
            int? currencyCol = null;
            int? referenceCol = null;
            int? orderCol = null;
            int? headerIndex = null;
            for (var rowIndex = sheet.FirstRowNum; rowIndex <= Math.Min(sheet.LastRowNum, sheet.FirstRowNum + 20); rowIndex++)
            {
                var row = sheet.GetRow(rowIndex);
                if (row == null) continue;
                for (var col = Math.Max(0, (int)row.FirstCellNum); col < row.LastCellNum; col++)
                {
                    var value = formatter.FormatCellValue(row.GetCell(col)).Trim();
                    var name = Normalize(value);
                    if (name == "isemri no" && orderNumber == null)
                    {
                        for (var next = col + 1; next <= col + 3 && next < row.LastCellNum; next++)
                        {
                            var candidate = formatter.FormatCellValue(row.GetCell(next)).Trim();
                            if (candidate.Length > 0) { orderNumber = candidate; break; }
                        }
                    }
                    if (rowIndex <= sheet.FirstRowNum + 2 && orderDate == null &&
                        DateTime.TryParseExact(value, new[] { "d.M.yyyy", "dd.MM.yyyy", "yyyy-MM-dd" },
                            CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
                        orderDate = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                    if (name == "siparisno") { orderCol = col; headerIndex = rowIndex; }
                    if (name == "dvz") currencyCol = col;
                    if (name == "musteri po") referenceCol = col;
                }
                if (headerIndex.HasValue) break;
            }
            if (string.IsNullOrWhiteSpace(orderNumber) || !headerIndex.HasValue || !orderCol.HasValue || !currencyCol.HasValue)
                return null;

            var currencies = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var references = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (var index = headerIndex.Value + 1; index <= sheet.LastRowNum; index++)
            {
                var row = sheet.GetRow(index);
                if (row == null || string.IsNullOrWhiteSpace(formatter.FormatCellValue(row.GetCell(orderCol.Value)))) continue;
                var currency = formatter.FormatCellValue(row.GetCell(currencyCol.Value)).Trim();
                if (currency.Length > 0) currencies.Add(currency.ToUpperInvariant());
                if (referenceCol.HasValue)
                {
                    var reference = formatter.FormatCellValue(row.GetCell(referenceCol.Value)).Trim();
                    if (reference.Length > 0) references.Add(reference);
                }
            }
            if (currencies.Count != 1) return null;
            var draft = new OrderImportDraftDto
            {
                Provider = "Excel",
                OrderNumber = orderNumber,
                OrderDate = orderDate,
                Reference = references.Count == 1 ? references.First() : null,
                CurrencyCode = currencies.First(),
                Items = lines
            };
            foreach (var line in lines) line.CatalogMatchStatus = "Not checked";
            draft.Warnings.Add("Review company details and validate products against the shared catalog.");
            if (lines.Any(line => !string.IsNullOrEmpty(line.ItemCode)))
                draft.Warnings.Add("Item codes are inferred from the beginning of Stok Tanımı and may identify a product family.");
            if (references.Count > 1) draft.Warnings.Add("Multiple customer PO references were found. Select the correct reference.");
            return draft;
        }

        public static List<OrderImportLineDraftDto> Read(byte[] content)
        {
            var lines = new List<OrderImportLineDraftDto>();
            var formatter = new DataFormatter(CultureInfo.InvariantCulture);
            using var stream = new MemoryStream(content);
            using var workbook = new XSSFWorkbook(stream);
            for (var sheetIndex = 0; sheetIndex < workbook.NumberOfSheets; sheetIndex++)
            {
                var sheet = workbook.GetSheetAt(sheetIndex);
                for (var rowIndex = sheet.FirstRowNum; rowIndex <= Math.Min(sheet.LastRowNum, sheet.FirstRowNum + 20); rowIndex++)
                {
                    var header = sheet.GetRow(rowIndex);
                    if (header == null) continue;
                    var columns = new Dictionary<string, int>();
                    for (var col = Math.Max(0, (int)header.FirstCellNum); col < header.LastCellNum; col++)
                    {
                        var name = Normalize(formatter.FormatCellValue(header.GetCell(col)));
                        if (!columns.ContainsKey(name)) columns[name] = col;
                    }
                    if (!columns.TryGetValue("siparisno", out var orderCol) ||
                        !columns.TryGetValue("stok tanimi", out var descriptionCol) ||
                        !columns.TryGetValue("miktar", out var quantityCol) ||
                        !columns.TryGetValue("fiyat", out var priceCol)) continue;

                    for (var index = rowIndex + 1; index <= sheet.LastRowNum; index++)
                    {
                        var row = sheet.GetRow(index);
                        if (row == null || string.IsNullOrWhiteSpace(formatter.FormatCellValue(row.GetCell(orderCol)))) continue;
                        var description = formatter.FormatCellValue(row.GetCell(descriptionCol)).Trim();
                        var quantity = ReadNumber(row.GetCell(quantityCol), formatter, true);
                        var price = ReadNumber(row.GetCell(priceCol), formatter, false);
                        // A footer can occupy the order-number column after the lines.
                        if (lines.Count > 0 && description.Length == 0 && !quantity.HasValue && !price.HasValue) break;
                        // Leave the workbook to the general extractor if a row cannot be
                        // parsed, so a partial set of lines is never treated as complete.
                        if (description.Length == 0 || !quantity.HasValue || quantity <= 0) return new List<OrderImportLineDraftDto>();
                        // SiparisNo is an order number. The leading stock-description token
                        // can be a family code and must still be checked against the catalog.
                        var code = Regex.Match(description, @"^[A-Z]{2,}[A-Z0-9]*-\d+(?=\s|$)", RegexOptions.IgnoreCase);
                        lines.Add(new OrderImportLineDraftDto
                        {
                            ItemCode = code.Success ? code.Value : null,
                            Description = description,
                            Quantity = quantity,
                            UnitPrice = price
                        });
                    }
                    break;
                }
            }
            return lines;
        }

        private static decimal? ReadNumber(ICell cell, DataFormatter formatter, bool quantity)
        {
            if (cell == null) return null;
            var type = cell.CellType == CellType.Formula ? cell.CachedFormulaResultType : cell.CellType;
            if (type == CellType.Numeric) return (decimal)cell.NumericCellValue;
            var value = formatter.FormatCellValue(cell).Trim();
            if (quantity && Regex.IsMatch(value, @"^\d{1,3}(\.\d{3})+$"))
                value = value.Replace(".", "");
            if (value.Contains(",")) value = value.Replace(".", "").Replace(",", ".");
            return decimal.TryParse(value, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint,
                CultureInfo.InvariantCulture, out var number) ? number : null;
        }

        private static string Normalize(string value)
        {
            var normalized = (value ?? "").Trim().Replace('ı', 'i').Replace('İ', 'I').Normalize(NormalizationForm.FormD);
            return new string(normalized.Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark).ToArray())
                .ToLowerInvariant();
        }
    }
}
