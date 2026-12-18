using System;
using System.Collections.Generic;

namespace onetouch.AppSiiwiiTransaction.OrderImport
{
    public class ImportedSalesOrderInput
    {
        public string OrderNumber { get; set; }
        public string OrderDate { get; set; }
        public string Reference { get; set; }
        public string CurrencyCode { get; set; }
        public string BuyerCompanyName { get; set; }
        public string BuyerCompanyCode { get; set; }
        public string BuyerContactName { get; set; }
        public string BuyerEmail { get; set; }
        public string SellerCompanyName { get; set; }
        public string SellerCompanyCode { get; set; }
        public string SellerContactName { get; set; }
        public string SellerEmail { get; set; }
        public List<ImportedSalesOrderLine> Items { get; set; } = new List<ImportedSalesOrderLine>();
    }

    public class ImportedSalesOrderLine
    {
        public string ItemCode { get; set; }
        public string Description { get; set; }
        public decimal Quantity { get; set; }
        public decimal UnitPrice { get; set; }
        public decimal Discount { get; set; }
        public long? VariantId { get; set; }
    }

    public class ImportedOrderApproval
    {
        public string Token { get; set; }
        public List<string> Warnings { get; set; } = new List<string>();
    }

    public class ImportedOrderCreateInput
    {
        public ImportedSalesOrderInput Order { get; set; }
        public string Token { get; set; }
    }

    public class ImportedOrderVariant
    {
        public long Id { get; set; }
        public string Code { get; set; }
        public string Name { get; set; }
        public long StockAvailability { get; set; }
    }
}
