using System.Drawing;
using System.Linq;
using DevExpress.DataAccess;
using DevExpress.DataAccess.Sql;
using DevExpress.XtraPrinting;
using DevExpress.XtraReports.UI;

namespace onetouch.Web.PredefinedReports.OrderConfirmation
{
    public partial class OrderConfirmationForm1
    {
        public OrderConfirmationForm1()
        {
            InitializeComponent();
            AddCharges(this);
        }

        // Saved tenant layouts bypass the report constructor. Apply the same bindings to both layouts.
        internal static void AddCharges(XtraReport report)
        {
            const string queryName = "OrderCharges";
            if (report.DataSource is not SqlDataSource source || source.Queries.Any(q => q.Name == queryName) ||
                report.FindControl("DetailReport", true) is not DetailReportBand products ||
                products.Bands[BandKind.ReportFooter] is not ReportFooterBand footer ||
                report.FindControl("label35", true) is not XRLabel amount ||
                report.FindControl("label34", true) is not XRLabel quantity)
                return;

            // Keep charges out of the product grouping and quantity summaries.
            var query = new CustomSqlQuery(queryName, @"
                SELECT e.Name, SUM(d.Amount) AS Amount, h.CurrencyCode,
                       SUM(SUM(d.Amount)) OVER () AS TotalCharges,
                       CAST(h.TotalAmount AS decimal(19, 3)) - SUM(SUM(d.Amount)) OVER () AS OrderAmount
                FROM dbo.AppTransactionDetails d
                JOIN dbo.AppEntities e ON e.Id = d.Id AND e.IsDeleted = 0
                JOIN dbo.SycEntityObjectTypes t ON t.Id = e.EntityObjectTypeId AND t.IsDeleted = 0
                JOIN dbo.AppTransactionHeaders h ON h.Id = d.TransactionId
                WHERE d.TransactionId = @TransactionId AND t.ObjectCode = 'ITEM' AND t.Code = 'CHARGES'
                GROUP BY e.Name, h.CurrencyCode, h.TotalAmount
                ORDER BY MIN(d.[LineNo]), MIN(d.Id)");
            query.Parameters.Add(new QueryParameter("TransactionId", typeof(Expression),
                new Expression("?TransactionId", typeof(int))));
            source.Queries.Add(query);

            var charges = new DetailReportBand {
                Name = queryName, DataSource = source, DataMember = queryName,
                Level = products.Level + 1, KeepTogether = true
            };
            charges.ReportPrintOptions.PrintOnEmptyDataSource = false;
            report.Bands.Add(charges);
            var header = new ReportHeaderBand { Name = "ChargesHeader" };
            var line = new DetailBand { Name = "ChargeLine" };
            var total = new ReportFooterBand { Name = "ChargesFooter" };
            charges.Bands.AddRange(new Band[] { header, line, total });
            AddRow(header, 0, "'Order Amount (' + [CurrencyCode] + ')'", "[OrderAmount]", true);
            AddRow(header, 1, "'Additional Charges'", null, true);
            AddRow(line, 0, "[Name]", "[Amount]", false);
            AddRow(total, 0, "'Total Charges'", "[TotalCharges]", true);

            // Print notes and totals once, after both the product and charge bands.
            products.Bands.Remove(footer);
            report.Bands.Add(footer);
            BindText(quantity, "[AppTransactionHeadersAppTransactionDetails].Sum([Quantity])");
            BindText(amount, "[TotalAmount]");
        }

        private static void AddRow(Band band, int row, string caption, string value, bool bold)
        {
            const float height = 48;
            band.HeightF = (row + 1) * height;
            var label = new XRLabel {
                Dpi = band.Dpi, BoundsF = new RectangleF(665, row * height, 625, height),
                Font = new Font("Arial", 8, bold ? FontStyle.Bold : FontStyle.Regular),
                TextAlignment = TextAlignment.MiddleLeft
            };
            BindText(label, caption);
            band.Controls.Add(label);
            if (value == null)
                return;

            var number = new XRLabel {
                Dpi = band.Dpi, BoundsF = new RectangleF(1293, row * height, 310, height),
                Font = label.Font, TextAlignment = TextAlignment.MiddleCenter, TextFormatString = "{0:0.00}"
            };
            BindText(number, value);
            band.Controls.Add(number);
        }

        private static void BindText(XRLabel label, string expression)
        {
            label.Summary = new XRSummary();
            label.ExpressionBindings.Clear();
            label.ExpressionBindings.Add(new ExpressionBinding("BeforePrint", "Text", expression));
        }
    }
}
