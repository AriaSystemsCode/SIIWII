using System;
using System.Linq;
using System.Threading.Tasks;
using Abp.AspNetCore.Mvc.Authorization;
using Microsoft.AspNetCore.Mvc;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using onetouch.AppItems.Mcp;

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
        private readonly ICatalogMcpToolExecutor _toolExecutor;

        public CatalogMcpController(ICatalogMcpToolExecutor toolExecutor)
        {
            _toolExecutor = toolExecutor;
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
            var execution = await _toolExecutor.ExecuteAsync(toolName, arguments);
            JObject result;
            if (execution.IsError)
            {
                result = ToolError(execution.ErrorMessage);
            }
            else
            {
                var json = execution.Data.ToString(Formatting.None);
                result = new JObject
                {
                    ["content"] = new JArray(new JObject { ["type"] = "text", ["text"] = json }),
                    ["structuredContent"] = execution.Data
                };
            }

            return JsonRpcResult(id, WithModernResultType(result, modern));
        }

        private JArray ToolDefinitions()
        {
            return new JArray(_toolExecutor.GetToolDefinitions().Select(tool => new JObject
            {
                ["name"] = tool.Name,
                ["title"] = tool.Title,
                ["description"] = tool.Description,
                ["inputSchema"] = tool.InputSchema.DeepClone(),
                ["annotations"] = new JObject { ["readOnlyHint"] = true, ["destructiveHint"] = false, ["openWorldHint"] = false }
            }));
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
