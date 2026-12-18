import { Injectable } from "@angular/core";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import { AppConsts } from "@shared/AppConsts";
import { CatalogProductDetails, CatalogSearchProduct, ImportedOrderApproval, ImportedOrderVariant, OrderImportDraft, OrderImportProgress } from "./order-document-import.models";

@Injectable({ providedIn: "root" })
export class OrderDocumentImportService {
    private readonly extractUrl = `${AppConsts.remoteServiceBaseUrl}/api/services/app/orderDocumentImport/extract`;
    private readonly mcpUrl = `${AppConsts.remoteServiceBaseUrl}/mcp`;

    constructor(private readonly http: HttpClient) {}

    extract(file: File, progressId: string): Observable<OrderImportDraft> {
        const formData = new FormData();
        formData.append("file", file, file.name);
        formData.append("progressId", progressId);
        return this.http.post<any>(this.extractUrl, formData).pipe(
            map(response => response?.result ?? response?.Result ?? response as OrderImportDraft)
        );
    }

    progress(id: string): Observable<OrderImportProgress | null> {
        return this.http.get<any>(`${this.extractUrl.replace(/\/extract$/, "")}/progress/${id}`).pipe(
            map(response => response && Object.prototype.hasOwnProperty.call(response, "result") ? response.result :
                response && Object.prototype.hasOwnProperty.call(response, "Result") ? response.Result : response ?? null)
        );
    }

    private get importUrl(): string {
        return this.extractUrl.replace(/\/extract$/, "");
    }

    variants(code: string): Observable<ImportedOrderVariant[]> {
        return this.http.get<any>(`${this.importUrl}/variants`, { params: { code } }).pipe(
            map(r => r?.result ?? r?.Result ?? r)
        );
    }

    approve(order: object): Observable<ImportedOrderApproval> {
        return this.http.post<any>(`${this.importUrl}/approve`, order).pipe(
            map(r => r?.result ?? r?.Result ?? r)
        );
    }

    createSalesOrder(order: object, token: string): Observable<number> {
        return this.http.post<any>(`${this.importUrl}/create-sales-order`, { order, token }).pipe(
            map(r => r?.result ?? r?.Result ?? r)
        );
    }

    searchProducts(query: string): Observable<CatalogSearchProduct[]> {
        return this.callTool("search_products", { query, limit: 10 }).pipe(
            map(data => Array.isArray(data?.products) ? data.products as CatalogSearchProduct[] : [])
        );
    }

    validateProduct(code: string, description: string): Observable<any> {
        return this.callTool("validate_product", { code, description });
    }

    getProductDetails(code: string): Observable<CatalogProductDetails> {
        return this.callTool("get_product_details", { code }) as Observable<CatalogProductDetails>;
    }

    private callTool(toolName: string, argumentsValue: any): Observable<any> {
        const method = "tools/call";
        const body = {
            jsonrpc: "2.0",
            id: Date.now(),
            method,
            params: {
                name: toolName,
                arguments: argumentsValue,
                _meta: {
                    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
                    "io.modelcontextprotocol/clientInfo": { name: "siiwii-order-import", version: "1.0.0" }
                }
            }
        };
        const headers = new HttpHeaders({
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            "MCP-Protocol-Version": "2026-07-28",
            "Mcp-Method": method,
            "Mcp-Name": toolName
        });

        return this.http.post<any>(this.mcpUrl, body, { headers }).pipe(
            map(response => {
                if (response?.error) {
                    throw new Error(response.error.message || "MCP request failed.");
                }

                const result = response?.result;
                if (result?.isError) {
                    throw new Error(result?.content?.[0]?.text || "MCP request failed.");
                }

                if (result?.structuredContent) {
                    return result.structuredContent;
                }

                const text = result?.content?.[0]?.text;
                if (text) {
                    try {
                        return JSON.parse(text);
                    } catch {
                        throw new Error("The MCP server returned an unreadable result.");
                    }
                }
                return {};
            })
        );
    }
}
