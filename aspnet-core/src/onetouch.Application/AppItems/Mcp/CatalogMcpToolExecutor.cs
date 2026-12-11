using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Abp.Dependency;
using Newtonsoft.Json.Linq;
using onetouch.AppItems.Dtos;
using onetouch.AppItems.Mcp;

namespace onetouch.AppItems
{
    public class CatalogMcpToolExecutor : ICatalogMcpToolExecutor, ITransientDependency
    {
        private readonly IAppItemsAppService _appItemsAppService;

        public CatalogMcpToolExecutor(IAppItemsAppService appItemsAppService)
        {
            _appItemsAppService = appItemsAppService;
        }

        public IReadOnlyList<CatalogMcpToolDefinitionDto> GetToolDefinitions()
        {
            return new[]
            {
                new CatalogMcpToolDefinitionDto
                {
                    Name = "search_products",
                    Title = "Search SIIWII products",
                    Description = "Search products visible to the authenticated user's current SIIWII tenant by item code, manufacturer code, name, or description.",
                    InputSchema = new JObject
                    {
                        ["type"] = "object",
                        ["properties"] = new JObject
                        {
                            ["query"] = new JObject { ["type"] = "string", ["description"] = "Product name, item code, manufacturer code, or descriptive text." },
                            ["limit"] = new JObject { ["type"] = "integer", ["minimum"] = 1, ["maximum"] = 20, ["description"] = "Maximum products to return (default 10)." }
                        },
                        ["required"] = new JArray("query"),
                        ["additionalProperties"] = false
                    }
                },
                new CatalogMcpToolDefinitionDto
                {
                    Name = "get_product_details",
                    Title = "Get SIIWII product details",
                    Description = "Get a product's current catalog data, including price options and structured attributes. Requires the product code returned by search_products.",
                    InputSchema = new JObject
                    {
                        ["type"] = "object",
                        ["properties"] = new JObject { ["code"] = new JObject { ["type"] = "string", ["description"] = "Exact SIIWII item code or manufacturer code." } },
                        ["required"] = new JArray("code"),
                        ["additionalProperties"] = false
                    }
                }
            };
        }

        public async Task<CatalogMcpToolExecutionDto> ExecuteAsync(string toolName, JObject arguments)
        {
            arguments = arguments ?? new JObject();
            if (toolName == "search_products")
            {
                return await SearchProducts(arguments);
            }
            if (toolName == "get_product_details")
            {
                return await GetProductDetails(arguments);
            }

            return Error("Unknown catalog tool.");
        }

        private async Task<CatalogMcpToolExecutionDto> SearchProducts(JObject arguments)
        {
            var query = arguments.Value<string>("query")?.Trim();
            if (string.IsNullOrWhiteSpace(query) || query.Length > 120)
            {
                return Error("Provide a product search query of 1 to 120 characters.");
            }

            var limit = Math.Max(1, Math.Min(arguments.Value<int?>("limit") ?? 10, 20));
            var page = await _appItemsAppService.GetAll(new GetAllAppItemsInput
            {
                Filter = query,
                FilterType = ItemsFilterTypesEnum.MyItems,
                MaxResultCount = limit,
                SkipCount = 0,
                Sorting = "id asc"
            });

            var products = page.Items.Select(item => new JObject
            {
                ["id"] = item.AppItem.Id,
                ["code"] = item.AppItem.Code,
                ["name"] = item.AppItem.Name,
                ["manufacturerCode"] = item.AppItem.ManufacturerCode,
                ["description"] = item.AppItem.Description,
                ["price"] = item.AppItem.Price,
                ["categories"] = new JArray(item.EntityObjectCategoryNames ?? Array.Empty<string>()),
                ["classifications"] = new JArray(item.EntityClassificationNames ?? Array.Empty<string>())
            });

            return Success(new JObject { ["totalCount"] = page.TotalCount, ["products"] = new JArray(products) });
        }

        private async Task<CatalogMcpToolExecutionDto> GetProductDetails(JObject arguments)
        {
            var code = arguments.Value<string>("code")?.Trim();
            if (string.IsNullOrWhiteSpace(code) || code.Length > 100)
            {
                return Error("Provide a product code returned by search_products.");
            }

            // Resolve through the tenant-scoped list service before the detail service,
            // whose legacy implementation loads by id across tenant filters.
            var page = await _appItemsAppService.GetAll(new GetAllAppItemsInput
            {
                Filter = code,
                FilterType = ItemsFilterTypesEnum.MyItems,
                MaxResultCount = 20,
                SkipCount = 0,
                Sorting = "id asc"
            });
            var match = page.Items.FirstOrDefault(x => string.Equals(x.AppItem.Code, code, StringComparison.OrdinalIgnoreCase)
                || string.Equals(x.AppItem.ManufacturerCode, code, StringComparison.OrdinalIgnoreCase));
            if (match == null)
            {
                return Error("No matching product was found in the authenticated user's catalog.");
            }

            var detail = await _appItemsAppService.GetAppItemForView(new GetAppItemWithPagedAttributesForViewInput
            {
                ItemId = match.AppItem.Id,
                GetAppItemAttributesInputForCategories = new GetAppItemAttributesInput { MaxResultCount = 20 },
                GetAppItemAttributesInputForClassifications = new GetAppItemAttributesInput { MaxResultCount = 20 },
                GetAppItemAttributesInputForDepartments = new GetAppItemAttributesInput { MaxResultCount = 20 },
                GetAppItemAttributesInputForRelatedItems = new GetAppItemAttributesInput { MaxResultCount = 10 },
                GetAppItemAttributesInputForExtraData = new GetAppItemExtraAttributesInput { MaxResultCount = 50 }
            });

            var item = detail?.AppItem;
            if (item == null)
            {
                return Error("Product was not found.");
            }

            return Success(new JObject
            {
                ["id"] = item.Id,
                ["code"] = item.Code,
                ["name"] = item.Name,
                ["manufacturerCode"] = item.ManufacturerCode,
                ["description"] = item.Description,
                ["price"] = item.Price,
                ["minPrice"] = item.MinPrice,
                ["maxPrice"] = item.MaxPrice,
                ["taxRate"] = item.TaxRate,
                ["stockAvailability"] = item.StockAvailability,
                ["entityType"] = item.EntityObjectTypeName,
                ["extraData"] = JToken.FromObject(item.EntityExtraData ?? new List<onetouch.AppEntities.Dtos.AppEntityExtraDataDto>()),
                ["priceOptions"] = JToken.FromObject(item.AppItemPriceInfos ?? new List<AppItemPriceInfo>())
            });
        }

        private static CatalogMcpToolExecutionDto Success(JObject data)
        {
            return new CatalogMcpToolExecutionDto { Data = data, IsError = false };
        }

        private static CatalogMcpToolExecutionDto Error(string message)
        {
            return new CatalogMcpToolExecutionDto { Data = new JObject(), ErrorMessage = message, IsError = true };
        }
    }
}
