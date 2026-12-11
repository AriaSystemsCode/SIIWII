using System.Collections.Generic;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;

namespace onetouch.AppItems.Mcp
{
    public class CatalogMcpToolDefinitionDto
    {
        public string Name { get; set; }
        public string Title { get; set; }
        public string Description { get; set; }
        public JObject InputSchema { get; set; }
    }

    public class CatalogMcpToolExecutionDto
    {
        public bool IsError { get; set; }
        public JObject Data { get; set; }
        public string ErrorMessage { get; set; }
    }

    /// <summary>
    /// Shared read-only product tools used by both the MCP endpoint and in-app AI agents.
    /// </summary>
    public interface ICatalogMcpToolExecutor
    {
        IReadOnlyList<CatalogMcpToolDefinitionDto> GetToolDefinitions();
        Task<CatalogMcpToolExecutionDto> ExecuteAsync(string toolName, JObject arguments);
    }
}
