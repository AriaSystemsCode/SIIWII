import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import { AppConsts } from "@shared/AppConsts";
import { OrderImportDraft } from "./order-document-import.models";

@Injectable({ providedIn: "root" })
export class OrderDocumentImportService {
    private readonly extractUrl = `${AppConsts.remoteServiceBaseUrl}/api/services/app/orderDocumentImport/extract`;

    constructor(private readonly http: HttpClient) {}

    extract(file: File, extractedText: string): Observable<OrderImportDraft> {
        const formData = new FormData();
        formData.append("file", file, file.name);
        formData.append("extractedText", extractedText);
        return this.http.post<any>(this.extractUrl, formData).pipe(
            map(response => response?.result ?? response?.Result ?? response as OrderImportDraft)
        );
    }
}
