using System;
using System.Collections.Generic;

namespace onetouch.AppSiiwiiTransaction.OrderImport
{
    public class OrderImportFile
    {
        public string FileName { get; set; }
        public string ContentType { get; set; }
        public byte[] Content { get; set; }
        public string ExtractedText { get; set; }
        public bool ExtractWithoutCatalogTools { get; set; }
        [System.Text.Json.Serialization.JsonIgnore]
        [Newtonsoft.Json.JsonIgnore]
        public Action<string, string> Progress { get; set; }
        public List<OrderImportPdfAttachment> PdfAttachments { get; set; } = new List<OrderImportPdfAttachment>();
    }

    public class OrderImportProgressEventDto
    {
        public string Stage { get; set; }
        public string Message { get; set; }
        public double ElapsedSeconds { get; set; }
    }

    public class OrderImportProgressDto
    {
        public List<OrderImportProgressEventDto> Events { get; set; } = new List<OrderImportProgressEventDto>();
        public double ElapsedSeconds { get; set; }
        public double SecondsSinceLastEvent { get; set; }
        public bool Completed { get; set; }
    }

    public class OrderImportPdfAttachment
    {
        public string FileName { get; set; }
        public byte[] Content { get; set; }
    }

    public class OrderImportDraftDto
    {
        public string Provider { get; set; }
        public double? SourceReadDurationSeconds { get; set; }
        public double? AiExtractionDurationSeconds { get; set; }
        public double? CatalogValidationDurationSeconds { get; set; }
        public string OrderNumber { get; set; }
        public string OrderDate { get; set; }
        public string Reference { get; set; }
        public string BuyerCompanyName { get; set; }
        public string BuyerCompanyCode { get; set; }
        public string BuyerContactName { get; set; }
        public string BuyerEmail { get; set; }
        public string SellerCompanyName { get; set; }
        public string SellerCompanyCode { get; set; }
        public string SellerContactName { get; set; }
        public string SellerEmail { get; set; }
        public string CurrencyCode { get; set; }
        public List<string> UncertainFields { get; set; } = new List<string>();
        public List<string> Warnings { get; set; } = new List<string>();
        public List<OrderImportLineDraftDto> Items { get; set; } = new List<OrderImportLineDraftDto>();
    }

    public class OrderImportLineDraftDto
    {
        public string ItemCode { get; set; }
        public string Description { get; set; }
        public decimal? Quantity { get; set; }
        public decimal? UnitPrice { get; set; }
        public decimal? Discount { get; set; }
        public decimal? Amount { get; set; }
        public long? CatalogItemId { get; set; }
        public string CatalogItemCode { get; set; }
        public string CatalogItemName { get; set; }
        public decimal? CatalogItemPrice { get; set; }
        public string CatalogMatchStatus { get; set; }
        public string CatalogValidationMessage { get; set; }
        public OrderImportCatalogDetailsDto CatalogDetails { get; set; }
        public string StockStatus { get; set; }
        public string PriceStatus { get; set; }
    }

    public class OrderImportCatalogDetailsDto
    {
        public long Id { get; set; }
        public string Code { get; set; }
        public string Name { get; set; }
        public decimal? Price { get; set; }
        public long? StockAvailability { get; set; }
        public List<OrderImportCatalogPriceDto> PriceOptions { get; set; } = new List<OrderImportCatalogPriceDto>();
    }

    public class OrderImportCatalogPriceDto
    {
        public string Code { get; set; }
        public decimal? Price { get; set; }
        public string CurrencyCode { get; set; }
        public bool IsDefault { get; set; }
    }
}
