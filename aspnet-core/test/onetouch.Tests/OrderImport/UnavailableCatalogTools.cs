using System.Collections.Generic;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using onetouch.AppItems.Mcp;

namespace onetouch.Tests.OrderImport
{
    internal class UnavailableCatalogTools : ICatalogMcpToolExecutor
    {
        public IReadOnlyList<CatalogMcpToolDefinitionDto> GetToolDefinitions() => new List<CatalogMcpToolDefinitionDto>();
        public Task<CatalogMcpToolExecutionDto> ExecuteAsync(string toolName, JObject arguments) =>
            Task.FromResult(new CatalogMcpToolExecutionDto { IsError = true });
    }
}
