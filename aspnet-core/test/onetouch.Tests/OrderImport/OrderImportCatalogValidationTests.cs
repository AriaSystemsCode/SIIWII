using System.Collections.Generic;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Newtonsoft.Json.Linq;
using onetouch.AppItems.Mcp;
using onetouch.AppSiiwiiTransaction;
using onetouch.AppSiiwiiTransaction.OrderImport;
using onetouch.Configuration;
using Xunit;

namespace onetouch.Tests.OrderImport
{
    public class OrderImportCatalogValidationTests
    {
        private sealed class Config : IAppConfigurationAccessor
        {
            public IConfigurationRoot Configuration { get; } = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string> { ["OrderImport:Provider"] = "Gemini" }).Build();
        }

        private sealed class Resolver : IOrderDocumentExtractionProviderResolver
        {
            public Task<OrderImportDraftDto> ExtractAsync(string providerKey, OrderImportFile file, CancellationToken cancellationToken = default) =>
                Task.FromResult(new OrderImportDraftDto
                {
                    CurrencyCode = "USD",
                    Items = new List<OrderImportLineDraftDto>
                    {
                        new OrderImportLineDraftDto { ItemCode = "A", Quantity = 6, UnitPrice = 2 },
                        new OrderImportLineDraftDto { ItemCode = "A", Quantity = 6, UnitPrice = 3 },
                        new OrderImportLineDraftDto { ItemCode = "unknown", Quantity = 1, UnitPrice = 1 }
                    }
                });
        }

        private sealed class Tools : ICatalogMcpToolExecutor
        {
            public int DetailCalls { get; private set; }
            public IReadOnlyList<CatalogMcpToolDefinitionDto> GetToolDefinitions() => new List<CatalogMcpToolDefinitionDto>();
            public Task<CatalogMcpToolExecutionDto> ExecuteAsync(string toolName, JObject arguments)
            {
                JObject data;
                if (toolName == "validate_product")
                {
                    var found = arguments.Value<string>("code") == "A";
                    data = JObject.FromObject(new { exactMatch = found, product = found ? new { id = 1, code = "A", name = "Product", price = 2 } : null, candidates = new object[0] });
                }
                else
                {
                    DetailCalls++;
                    data = JObject.Parse("{'id':1,'code':'A','price':2,'stockAvailability':10,'priceOptions':[{'price':2,'currencyCode':'USD','isDefault':true}]}");
                }
                return Task.FromResult(new CatalogMcpToolExecutionDto { Data = data });
            }
        }

        [Fact]
        public async Task Checks_shared_catalog_stock_and_currency_without_changing_order_prices()
        {
            var tools = new Tools();
            var service = new OrderDocumentImportAppService(new Config(), new Resolver(), tools);
            var draft = await service.ExtractAsync(new OrderImportFile { FileName = "order.pdf", Content = Encoding.ASCII.GetBytes("%PDF-1.4") });

            Assert.Equal(1, tools.DetailCalls);
            Assert.Equal("Matched", draft.Items[0].CatalogMatchStatus);
            Assert.Equal("Insufficient stock", draft.Items[0].StockStatus);
            Assert.Equal("Insufficient stock", draft.Items[1].StockStatus);
            Assert.Equal("Matches catalog", draft.Items[0].PriceStatus);
            Assert.Equal("Price differs", draft.Items[1].PriceStatus);
            Assert.Equal(3m, draft.Items[1].UnitPrice);
            Assert.Equal("No suggestion", draft.Items[2].CatalogMatchStatus);
        }
    }
}
