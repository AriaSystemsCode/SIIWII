using System;
using System.Linq;
using System.Threading.Tasks;
using Abp.AspNetCore.Mvc.Authorization;
using Microsoft.AspNetCore.Mvc;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using onetouch.AppItems;
using onetouch.AppItems.Dtos;

namespace onetouch.Web.Controllers
{
    /// <summary>
    /// Stateless MCP endpoint for authenticated, read-only product catalog access.
    /// Supports the current 2026-07-28 protocol and the 2025 initialize handshake.
    /// </summary>
    [AbpMvcAuthorize]
    [Route("mcp")]
    public class CatalogMcpController : Abp.AspNetCore.Mvc.Controllers.AbpController
    {
        private const string CurrentProtocolVersion = "2026-07-28";
        private const string ServerName = "siiwii-product-catalog";
        private readonly IAppItemsAppService _appItemsAppService;

        public CatalogMcpController(IAppItemsAppService appItemsAppService)
        {
            _appItemsAppService = appItemsAppService;
        }

        [HttpPost]
        [Consumes("application/json")]
        [RequestSizeLimit(1024 * 1024)]
        public async Task<IActionResult> Post([FromBody] JObject request)
        {
            if (request == null || request.Value<string>("jsonrpc") != "2.0" || request["method"] == null)
            {
                return JsonRpcError(request?["id"], -32600, "Invalid JSON-RPC request.");
            }

            var method = request.Value<string>("method");
            var id = request["id"];
            var claimedProtocolVersion = request["params"]?["_meta"]?["io.modelcontextprotocol/protocolVersion"]?.Value<string>();
            var modern = IsModernRequest(request);

            if (!string.IsNullOrWhiteSpace(claimedProtocolVersion) && claimedProtocolVersion != CurrentProtocolVersion)
            {
                return JsonRpcError(id, -32022, "Unsupported protocol version.");
            }

            if (modern && !HasValidModernHeaders(method, request))
            {
                return JsonRpcError(id, -32020, "MCP protocol headers must match the JSON-RPC request.", 400);
            }

            if (id == null)
            {
                // MCP notifications do not receive a JSON-RPC response.
                return NoContent();
            }

            try
            {
                switch (method)
                {
                    case "server/discover" when modern:
                        return JsonRpcResult(id, new JObject
                        {
                            ["resultType"] = "complete",
                            ["supportedVersions"] = new JArray(CurrentProtocolVersion),
                            ["capabilities"] = new JObject { ["tools"] = new JObject { ["listChanged"] = false } },
                            ["_meta"] = ServerInfoMeta(),
                            ["ttlMs"] = 0,
                            ["cacheScope"] = "private"
                        });

                    case "initialize":
                        return JsonRpcResult(id, new JObject
                        {
                            ["protocolVersion"] = NegotiateLegacyVersion(request),
                            ["capabilities"] = new JObject { ["tools"] = new JObject { ["listChanged"] = false } },
                            ["serverInfo"] = new JObject { ["name"] = ServerName, ["version"] = "1.0.0" }
                        });

                    case "notifications/initialized":
                        return NoContent();

                    case "ping":
                        return JsonRpcResult(id, WithModernResultType(new JObject(), modern));

                    case "tools/list":
                        return JsonRpcResult(id, WithModernResultType(new JObject { ["tools"] = ToolDefinitions() }, modern));

                    case "tools/call":
                        return await CallTool(id, request["params"] as JObject, modern);

                    default:
                        return JsonRpcError(id, -32601, "Method not found.");
                }
            }
            catch (Exception exception)
            {
                Logger.Error("MCP catalog request failed.", exception);
                if (method == "tools/call")
                {
                    return JsonRpcResult(id, WithModernResultType(ToolError("The catalog request could not be completed."), modern));
                }

                return JsonRpcError(id, -32603, "Internal error.");
            }
        }

        private async Task<IActionResult> CallTool(JToken id, JObject parameters, bool modern)
        {
            var toolName = parameters?.Value<string>("name");
            var arguments = parameters?["arguments"] as JObject ?? new JObject();
            JObject result;

            if (toolName == "search_products")
            {
                result = await SearchProducts(arguments);
            }
            else if (toolName == "get_product_details")
            {
                result = await GetProductDetails(arguments);
            }
            else
            {
                result = ToolError("Unknown catalog tool.");
            }

            if (result["isError"] == null)
            {
                var json = result.ToString(Formatting.None);
                result = new JObject
                {
                    ["content"] = new JArray(new JObject { ["type"] = "text", ["text"] = json }),
                    ["structuredContent"] = result
                };
            }

            return JsonRpcResult(id, WithModernResultType(result, modern));
        }

        private async Task<JObject> SearchProducts(JObject arguments)
        {
            var query = arguments.Value<string>("query")?.Trim();
            if (string.IsNullOrWhiteSpace(query) || query.Length > 120)
            {
                return ToolError("Provide a product search query of 1 to 120 characters.");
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

            return new JObject
            {
                ["totalCount"] = page.TotalCount,
                ["products"] = new JArray(products)
            };
        }

        private async Task<JObject> GetProductDetails(JObject arguments)
        {
            var code = arguments.Value<string>("code")?.Trim();
            if (string.IsNullOrWhiteSpace(code) || code.Length > 100)
            {
                return ToolError("Provide a product code returned by search_products.");
            }

            // Resolve the code through the tenant-filtered list service before asking
            // the detail service, whose legacy implementation loads by id across filters.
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
                return ToolError("No matching product was found in the authenticated user's catalog.");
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
                return ToolError("Product was not found.");
            }

            return new JObject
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
                ["extraData"] = JToken.FromObject(item.EntityExtraData ?? new System.Collections.Generic.List<onetouch.AppEntities.Dtos.AppEntityExtraDataDto>()),
                ["priceOptions"] = JToken.FromObject(item.AppItemPriceInfos ?? new System.Collections.Generic.List<AppItemPriceInfo>())
            };
        }

        private static JArray ToolDefinitions()
        {
            return new JArray
            {
                new JObject
                {
                    ["name"] = "search_products",
                    ["title"] = "Search SIIWII products",
                    ["description"] = "Search products visible to the authenticated user's current SIIWII tenant by item code, manufacturer code, name, or description.",
                    ["inputSchema"] = new JObject
                    {
                        ["type"] = "object",
                        ["properties"] = new JObject
                        {
                            ["query"] = new JObject { ["type"] = "string", ["description"] = "Product name, item code, manufacturer code, or descriptive text." },
                            ["limit"] = new JObject { ["type"] = "integer", ["minimum"] = 1, ["maximum"] = 20, ["description"] = "Maximum products to return (default 10)." }
                        },
                        ["required"] = new JArray("query"),
                        ["additionalProperties"] = false
                    },
                    ["annotations"] = new JObject { ["readOnlyHint"] = true, ["destructiveHint"] = false, ["openWorldHint"] = false }
                },
                new JObject
                {
                    ["name"] = "get_product_details",
                    ["title"] = "Get SIIWII product details",
                    ["description"] = "Get a product's current catalog data, including price options and structured attributes. Requires the product code returned by search_products.",
                    ["inputSchema"] = new JObject
                    {
                        ["type"] = "object",
                        ["properties"] = new JObject { ["code"] = new JObject { ["type"] = "string", ["description"] = "Exact SIIWII item code or manufacturer code." } },
                        ["required"] = new JArray("code"),
                        ["additionalProperties"] = false
                    },
                    ["annotations"] = new JObject { ["readOnlyHint"] = true, ["destructiveHint"] = false, ["openWorldHint"] = false }
                }
            };
        }

        private static bool IsModernRequest(JObject request)
        {
            return request.Value<string>("method") == "server/discover"
                || request["params"]?["_meta"]?["io.modelcontextprotocol/protocolVersion"]?.Value<string>() == CurrentProtocolVersion;
        }

        private bool HasValidModernHeaders(string method, JObject request)
        {
            var bodyVersion = request["params"]?["_meta"]?["io.modelcontextprotocol/protocolVersion"]?.Value<string>();
            if (bodyVersion != CurrentProtocolVersion
                || Request.Headers["MCP-Protocol-Version"] != CurrentProtocolVersion
                || Request.Headers["Mcp-Method"] != method)
            {
                return false;
            }

            var methodHeaderName = Request.Headers["Mcp-Name"].ToString();
            var expectedName = method == "tools/call" ? request["params"]?["name"]?.Value<string>() : null;
            return method == "tools/call"
                ? !string.IsNullOrWhiteSpace(methodHeaderName) && methodHeaderName == expectedName
                : string.IsNullOrEmpty(methodHeaderName);
        }

        private static string NegotiateLegacyVersion(JObject request)
        {
            var requestedVersion = request["params"]?.Value<string>("protocolVersion");
            var supported = new[] { "2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05" };
            return supported.Contains(requestedVersion) ? requestedVersion : supported[0];
        }

        private static JObject ServerInfoMeta()
        {
            return new JObject
            {
                ["io.modelcontextprotocol/serverInfo"] = new JObject { ["name"] = ServerName, ["version"] = "1.0.0" }
            };
        }

        private static JObject WithModernResultType(JObject result, bool modern)
        {
            if (modern)
            {
                result["resultType"] = "complete";
                result["_meta"] = ServerInfoMeta();
            }
            return result;
        }

        private IActionResult JsonRpcResult(JToken id, JObject result)
        {
            return Content(new JObject { ["jsonrpc"] = "2.0", ["id"] = id?.DeepClone(), ["result"] = result }.ToString(Formatting.None), "application/json");
        }

        private IActionResult JsonRpcError(JToken id, int code, string message, int statusCode = 200)
        {
            var response = new JObject
            {
                ["jsonrpc"] = "2.0",
                ["id"] = id?.DeepClone() ?? JValue.CreateNull(),
                ["error"] = new JObject { ["code"] = code, ["message"] = message }
            };
            return new ContentResult { StatusCode = statusCode, ContentType = "application/json", Content = response.ToString(Formatting.None) };
        }

        private static JObject ToolError(string message)
        {
            return new JObject { ["content"] = new JArray(new JObject { ["type"] = "text", ["text"] = message }), ["isError"] = true };
        }
    }
}
