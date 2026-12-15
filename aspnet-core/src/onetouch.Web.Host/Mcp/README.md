# SIIWII product catalog MCP endpoint

The Web.Host exposes a read-only MCP endpoint at `POST /mcp`. It uses the existing authenticated SIIWII session, tenant resolution, and `IAppItemsAppService`; it does not create or change products.

The in-app Ollama order extractor is also connected to the same read-only product tools using Ollama's function-tool calling API. It can search the authenticated user's catalog while preparing a draft. Catalog matches appear as suggestions in the draft, and the purchase-order's item code and price remain as extracted until the user changes them. Ollama's API uses function-tool calls rather than the MCP wire protocol; both entry points share the same catalog tool definitions and executor.

## Tools

- `search_products` searches only partner-shared products available to the authenticated tenant by code, manufacturer code, name, or description. It returns up to 20 matches with catalog price, categories, and classifications.
- `get_product_details` accepts a product code returned from search and returns shared-product details, including stock availability, price options, and structured attributes. Resolving the code through the tenant-scoped shared-product search first avoids loading another tenant's item by a guessed database id.
- `validate_product` checks an order line against products shared with the authenticated tenant. Exact item or manufacturer code matches are marked valid; description results are returned as suggestions that require user review.

## Authentication

Requests must carry a valid SIIWII bearer access token. Include the normal `Abp.TenantId` header when the token/session does not already resolve its tenant. Use HTTPS outside local development. This endpoint intentionally inherits SIIWII authentication rather than exposing a public catalog.

## Current MCP protocol (2026-07-28)

Send JSON-RPC over HTTP POST. Modern requests include `MCP-Protocol-Version`, `Mcp-Method`, and, for `tools/call`, `Mcp-Name` headers. The same version is carried in the request metadata.

Example discovery request:

```http
POST /mcp
Content-Type: application/json
Accept: application/json, text/event-stream
MCP-Protocol-Version: 2026-07-28
Mcp-Method: server/discover

{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"catalog-client","version":"1.0.0"}}}}
```

Example tool discovery request:

```http
POST /mcp
Content-Type: application/json
Accept: application/json, text/event-stream
MCP-Protocol-Version: 2026-07-28
Mcp-Method: tools/list

{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"catalog-client","version":"1.0.0"}}}}
```

Example product search:

```http
POST /mcp
Content-Type: application/json
Accept: application/json, text/event-stream
MCP-Protocol-Version: 2026-07-28
Mcp-Method: tools/call
Mcp-Name: search_products

{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_products","arguments":{"query":"M850008","limit":10},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"catalog-client","version":"1.0.0"}}}}
```

The endpoint also accepts legacy MCP clients that begin with `initialize` (protocol revisions through `2025-11-25`). It does not assign session IDs, so subsequent calls are stateless. Keep secrets such as bearer tokens out of source control and MCP client configuration files that may be shared.
