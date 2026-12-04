import { Component } from "@angular/core";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf";
import { finalize } from "rxjs/operators";
import { OrderDocumentImportService } from "./order-document-import.service";
import { OrderImportDraft } from "./order-document-import.models";

@Component({
    selector: "app-order-document-import",
    templateUrl: "./order-document-import.component.html",
    styleUrls: ["./order-document-import.component.scss"]
})
export class OrderDocumentImportComponent {
    selectedFile: File | null = null;
    draft: OrderImportDraft | null = null;
    isExtracting = false;
    errorMessage = "";
    validationMessages: string[] = [];

    constructor(private readonly importService: OrderDocumentImportService) {}

    onFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files && input.files.length ? input.files[0] : null;
        this.errorMessage = "";
        this.validationMessages = [];
        this.draft = null;

        if (file && !file.name.toLowerCase().endsWith(".pdf")) {
            this.selectedFile = null;
            this.errorMessage = "Choose a PDF file.";
            input.value = "";
            return;
        }

        if (file && file.size > 20 * 1024 * 1024) {
            this.selectedFile = null;
            this.errorMessage = "The PDF must be 20 MB or smaller.";
            input.value = "";
            return;
        }

        this.selectedFile = file;
    }

    extractOrder(): void {
        if (!this.selectedFile || this.isExtracting) {
            return;
        }

        this.errorMessage = "";
        this.validationMessages = [];
        this.isExtracting = true;
        this.readPdfText(this.selectedFile)
            .then(extractedText => this.importService.extract(this.selectedFile!, extractedText)
                .pipe(finalize(() => this.isExtracting = false))
                .subscribe({
                    next: draft => {
                        const hasOrderContent = !!(
                            draft.orderNumber || draft.orderDate || draft.buyerCompanyName ||
                            draft.sellerCompanyName || draft.reference || draft.items?.length
                        );
                        this.draft = {
                            ...draft,
                            uncertainFields: draft.uncertainFields || [],
                            warnings: draft.warnings || [],
                            items: (draft.items || []).map(item => ({
                                ...item,
                                amount: item.amount ?? this.calculateAmount(item)
                            }))
                        };
                        if (!hasOrderContent) {
                            this.draft.warnings.unshift("The local model returned no order fields. Check that the PDF text is readable, then try again or enter the draft manually.");
                        }
                    },
                    error: error => {
                        this.errorMessage = error?.error?.error?.message || error?.error?.message || "Could not extract the order. Check that the configured local model is running.";
                    }
                }))
            .catch(error => {
                this.isExtracting = false;
                this.errorMessage = error?.message || "Could not read the PDF text.";
            });
    }

    private async readPdfText(file: File): Promise<string> {
        (pdfjsLib as any).GlobalWorkerOptions.workerSrc = "/assets/pdfjs/pdf.worker.min.mjs";
        const loadingTask = (pdfjsLib as any).getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
        const pdf = await loadingTask.promise;
        const pages: string[] = [];

        try {
            for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
                const page = await pdf.getPage(pageNumber);
                const content = await page.getTextContent();
                const rows: Array<{ y: number; cells: Array<{ x: number; text: string }> }> = [];
                content.items.forEach((item: any) => {
                    const text = (item.str || "").trim();
                    if (!text) {
                        return;
                    }

                    const x = Number(item.transform?.[4] || 0);
                    const y = Number(item.transform?.[5] || 0);
                    let row = rows.find(candidate => Math.abs(candidate.y - y) <= 1.5);
                    if (!row) {
                        row = { y, cells: [] };
                        rows.push(row);
                    }
                    row.cells.push({ x, text });
                });

                const pageText = rows
                    .sort((left, right) => right.y - left.y)
                    .map(row => row.cells.sort((left, right) => left.x - right.x).map(cell => cell.text).join(" | "))
                    .join("\n");
                pages.push(`PAGE ${pageNumber}\n${pageText}`);
            }
        } finally {
            await pdf.destroy();
        }

        return pages.join("\n").trim();
    }

    addLine(): void {
        if (this.draft) {
            this.draft.items.push({ itemCode: "", description: "", quantity: 1, unitPrice: 0, discount: 0, amount: 0 });
        }
    }

    removeLine(index: number): void {
        this.draft?.items.splice(index, 1);
    }

    validateDraft(): void {
        this.validationMessages = [];
        if (!this.draft) {
            return;
        }

        if (!this.draft.buyerCompanyName?.trim()) {
            this.validationMessages.push("Buyer company name is missing.");
        }
        if (!this.draft.sellerCompanyName?.trim()) {
            this.validationMessages.push("Seller company name is missing.");
        }
        if (!this.draft.items.length) {
            this.validationMessages.push("Add at least one order line.");
        }

        this.draft.items.forEach((item, index) => {
            if (!item.description?.trim() && !item.itemCode?.trim()) {
                this.validationMessages.push(`Line ${index + 1} needs an item code or description.`);
            }
            if (item.quantity == null || item.quantity <= 0) {
                this.validationMessages.push(`Line ${index + 1} must have a quantity greater than zero.`);
            }
            if (item.unitPrice == null || item.unitPrice < 0) {
                this.validationMessages.push(`Line ${index + 1} must have a valid unit price.`);
            }
            item.amount = this.calculateAmount(item);
        });

        if (!this.validationMessages.length) {
            this.validationMessages.push("Basic draft checks passed. Database matching and transaction creation are not part of this extraction step yet.");
        }
    }

    calculateAmount(item: OrderImportDraft["items"][number]): number | null {
        if (item.quantity == null || item.unitPrice == null) {
            return null;
        }

        const gross = item.quantity * item.unitPrice;
        const discount = item.discount || 0;
        return Math.round((gross - discount) * 1000) / 1000;
    }

    get totalAmount(): number {
        return this.draft?.items.reduce((total, item) => total + (item.amount || 0), 0) || 0;
    }
}
