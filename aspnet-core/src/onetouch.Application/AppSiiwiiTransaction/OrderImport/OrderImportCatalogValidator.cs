using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using onetouch.AppItems.Mcp;
using onetouch.AppSiiwiiTransaction.OrderImport;

namespace onetouch.AppSiiwiiTransaction
{
    /// <summary>Runs the same read-only catalog tools as MCP after document extraction.</summary>
    internal static class OrderImportCatalogValidator
    {
        public static async Task ValidateAsync(OrderImportDraftDto draft, ICatalogMcpToolExecutor tools,
            Action<string, string> progress = null)
        {
            draft.Warnings ??= new List<string>();
            if (string.IsNullOrWhiteSpace(draft.BuyerCompanyName)) draft.Warnings.Add("Buyer company name is missing.");
            if (string.IsNullOrWhiteSpace(draft.SellerCompanyName)) draft.Warnings.Add("Seller company name is missing.");
            if (draft.Items == null || draft.Items.Count == 0) draft.Warnings.Add("No order lines were extracted.");
            for (var i = 0; i < (draft.Items?.Count ?? 0); i++)
            {
                var line = draft.Items[i];
                if (line.Quantity == null || line.Quantity <= 0) draft.Warnings.Add($"Line {i + 1} needs a quantity greater than zero.");
                if (line.UnitPrice == null || line.UnitPrice < 0) draft.Warnings.Add($"Line {i + 1} needs a valid unit price.");
            }
            var validations = new Dictionary<string, CatalogMcpToolExecutionDto>(StringComparer.OrdinalIgnoreCase);
            var details = new Dictionary<string, CatalogMcpToolExecutionDto>(StringComparer.OrdinalIgnoreCase);
            var lineNumber = 0;
            var totalLines = draft.Items?.Count ?? 0;
            foreach (var line in draft.Items ?? new List<OrderImportLineDraftDto>())
            {
                lineNumber++;
                if (totalLines <= 20 || lineNumber == 1 || lineNumber % 10 == 0)
                    progress?.Invoke("catalog", $"Checking catalog, stock and price for line {lineNumber} of {totalLines}.");
                // Catalog fields from an AI response are never authoritative.
                line.CatalogItemId = null;
                line.CatalogItemCode = null;
                line.CatalogItemName = null;
                line.CatalogItemPrice = null;
                line.CatalogDetails = null;
                line.StockStatus = "Not checked";
                line.PriceStatus = "Not checked";
                line.CatalogMatchStatus = "Not checked";
                line.CatalogValidationMessage = null;
                var code = line.ItemCode?.Trim();
                var description = line.Description?.Trim();
                if (string.IsNullOrEmpty(code) && string.IsNullOrEmpty(description))
                {
                    line.CatalogMatchStatus = "No suggestion";
                    continue;
                }

                try
                {
                    var key = (code ?? "") + "\0" + (description ?? "");
                    if (!validations.TryGetValue(key, out var validation))
                    {
                        validation = await tools.ExecuteAsync("validate_product", new JObject
                        {
                            ["code"] = code, ["description"] = description
                        });
                        validations[key] = validation;
                    }
                    if (validation.IsError) throw new InvalidOperationException();
                    var data = validation.Data;
                    line.CatalogValidationMessage = data?.Value<string>("message");
                    var exact = data?.Value<bool?>("exactMatch") == true;
                    var product = data?["product"] as JObject;
                    if (!exact || product == null)
                    {
                        var suggestion = (data?["candidates"] as JArray)?.FirstOrDefault() as JObject;
                        if (suggestion != null)
                        {
                            SetProduct(line, suggestion);
                            line.CatalogMatchStatus = "Suggested";
                        }
                        else line.CatalogMatchStatus = "No suggestion";
                        continue;
                    }
                    SetProduct(line, product);
                    line.CatalogMatchStatus = "Matched";
                    if (string.IsNullOrWhiteSpace(line.CatalogItemCode)) continue;
                    if (!details.TryGetValue(line.CatalogItemCode, out var result))
                    {
                        result = await tools.ExecuteAsync("get_product_details", new JObject { ["code"] = line.CatalogItemCode });
                        details[line.CatalogItemCode] = result;
                    }
                    if (result.IsError || result.Data == null) throw new InvalidOperationException();
                    var detail = result.Data.ToObject<OrderImportCatalogDetailsDto>();
                    if (detail == null || detail.Id != line.CatalogItemId) throw new InvalidOperationException();
                    line.CatalogDetails = detail;
                    line.StockStatus = detail.StockAvailability == null || line.Quantity == null
                        ? "Unknown" : detail.StockAvailability >= line.Quantity ? "Available" : "Insufficient stock";
                    // Compare only when the catalog explicitly supplies a default price in the order currency.
                    var prices = (detail.PriceOptions ?? new List<OrderImportCatalogPriceDto>())
                        .Where(p => p.IsDefault && p.Price.HasValue && !string.IsNullOrWhiteSpace(p.CurrencyCode)
                            && string.Equals(p.CurrencyCode, draft.CurrencyCode, StringComparison.OrdinalIgnoreCase)).ToList();
                    line.PriceStatus = !line.UnitPrice.HasValue || prices.Count != 1 ? "Verify price and currency"
                        : line.UnitPrice.Value == prices[0].Price.Value ? "Matches catalog" : "Price differs";
                }
                catch (Exception)
                {
                    progress?.Invoke("catalog", $"Catalog check failed for line {lineNumber}. Review this line.");
                    line.CatalogValidationMessage = "Catalog validation failed. Retry the catalog check.";
                    if (line.CatalogMatchStatus != "Matched") line.CatalogMatchStatus = "Search failed";
                    line.StockStatus = "Not checked";
                    line.PriceStatus = "Not checked";
                }
            }

            // Repeated lines consume the same stock.
            foreach (var group in (draft.Items ?? new List<OrderImportLineDraftDto>())
                .Where(l => l.CatalogMatchStatus == "Matched" && l.CatalogDetails?.StockAvailability != null && l.Quantity > 0)
                .GroupBy(l => l.CatalogItemId))
            {
                var required = group.Sum(l => l.Quantity.Value);
                foreach (var line in group)
                    line.StockStatus = line.CatalogDetails.StockAvailability.Value >= required ? "Available" : "Insufficient stock";
            }
        }

        private static void SetProduct(OrderImportLineDraftDto line, JObject product)
        {
            line.CatalogItemId = product.Value<long?>("id");
            line.CatalogItemCode = product.Value<string>("code");
            line.CatalogItemName = product.Value<string>("name");
            line.CatalogItemPrice = product.Value<decimal?>("price");
        }
    }
}
