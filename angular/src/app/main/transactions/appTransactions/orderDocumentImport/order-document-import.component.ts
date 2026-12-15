import { Component, OnDestroy } from "@angular/core";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf";
import { forkJoin, of } from "rxjs";
import { catchError, finalize, map } from "rxjs/operators";
import { OrderDocumentImportService } from "./order-document-import.service";
import { CatalogProductDetails, CatalogSearchProduct, OrderImportDraft, OrderImportLineDraft } from "./order-document-import.models";

@Component({
    selector: "app-order-document-import",
    templateUrl: "./order-document-import.component.html",
    styleUrls: ["./order-document-import.component.scss"]
})
export class OrderDocumentImportComponent implements OnDestroy {
    selectedFile: File | null = null;
    draft: OrderImportDraft | null = null;
    isExtracting = false;
    errorMessage = "";
    validationMessages: string[] = [];
    catalogValidationMessage = "";
    isValidatingCatalog = false;
    processingState: "idle" | "processing" | "complete" | "empty" | "error" = "idle";
    processingStage = 0;
    elapsedSeconds = 0;
    processingDurationSeconds: number | null = null;
    stepDurationsSeconds: Array<number | null> = [null, null, null];
    private processingStartedAt: number | null = null;
    private currentStepStartedAt: number | null = null;
    private elapsedTimer: number | null = null;

    constructor(private readonly importService: OrderDocumentImportService) {}

    ngOnDestroy(): void {
        this.clearElapsedTimer();
    }

    get isExcelFile(): boolean {
        return !!this.selectedFile?.name.toLowerCase().endsWith(".xlsx");
    }

    get isEmailFile(): boolean {
        return !!this.selectedFile?.name.toLowerCase().endsWith(".eml");
    }

    get processingSteps(): string[] {
        if (this.isExcelFile) {
            return ["Read workbook data", "Extract with local Ollama", "Prepare draft for review"];
        }
        if (this.isEmailFile) {
            return ["Read email and attachments", "Extract with local Ollama", "Prepare draft for review"];
        }
        return ["Read PDF text", "Extract with local Ollama", "Prepare draft for review"];
    }

    onFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files && input.files.length ? input.files[0] : null;
        this.errorMessage = "";
        this.validationMessages = [];
        this.draft = null;
        if (!this.isExtracting) {
            this.processingState = "idle";
            this.processingDurationSeconds = null;
            this.elapsedSeconds = 0;
        }

        const supportedFile = file && [".pdf", ".xlsx", ".eml"].some(extension => file.name.toLowerCase().endsWith(extension));
        if (file && !supportedFile) {
            this.selectedFile = null;
            this.errorMessage = "Choose a PDF, Excel workbook (.xlsx), or email file (.eml).";
            input.value = "";
            return;
        }

        if (file && file.size > 20 * 1024 * 1024) {
            this.selectedFile = null;
            this.errorMessage = "The order file must be 20 MB or smaller.";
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
        this.startProcessingTimer();
        this.readDocumentText(this.selectedFile)
            .then(extractedText => {
                if (!this.isExcelFile && !this.isEmailFile) {
                    this.stepDurationsSeconds[0] = this.getCurrentStepElapsedSeconds();
                }
                this.processingStage = 1;
                this.currentStepStartedAt = Date.now();
                this.importService.extract(this.selectedFile!, extractedText)
                    .pipe(finalize(() => this.isExtracting = false))
                    .subscribe({
                        next: draft => {
                            if (draft.sourceReadDurationSeconds != null) {
                                this.stepDurationsSeconds[0] = draft.sourceReadDurationSeconds;
                            }
                            this.stepDurationsSeconds[1] = draft.aiExtractionDurationSeconds ?? this.getCurrentStepElapsedSeconds();
                            this.processingStage = 2;
                            this.currentStepStartedAt = Date.now();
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
                                this.draft.warnings.unshift("The local model returned no order fields. Check that the source text is readable, then try again or enter the draft manually.");
                                this.finishProcessing("empty");
                                return;
                            }

                            this.finishProcessing("complete");
                        },
                        error: error => {
                            this.errorMessage = error?.error?.error?.message || error?.error?.message || "Could not extract the order. Check that the configured local model is running.";
                            this.finishProcessing("error");
                        }
                    });
            })
            .catch(error => {
                this.errorMessage = error?.message || "Could not prepare the selected order document.";
                this.finishProcessing("error");
            });
    }

    private readDocumentText(file: File): Promise<string> {
        return file.name.toLowerCase().endsWith(".pdf") ? this.readPdfText(file) : Promise.resolve("");
    }

    private startProcessingTimer(): void {
        this.clearElapsedTimer();
        this.processingState = "processing";
        this.processingStage = 0;
        this.processingDurationSeconds = null;
        this.stepDurationsSeconds = [null, null, null];
        this.processingStartedAt = Date.now();
        this.currentStepStartedAt = this.processingStartedAt;
        this.elapsedSeconds = 0;
        this.elapsedTimer = window.setInterval(() => {
            if (this.processingStartedAt != null) {
                this.elapsedSeconds = Math.floor((Date.now() - this.processingStartedAt) / 1000);
            }
        }, 1000);
    }

    private finishProcessing(state: "complete" | "empty" | "error"): void {
        if (this.currentStepStartedAt != null && this.stepDurationsSeconds[this.processingStage] == null) {
            this.stepDurationsSeconds[this.processingStage] = this.getCurrentStepElapsedSeconds();
        }
        if (this.processingStartedAt != null) {
            this.processingDurationSeconds = Math.ceil((Date.now() - this.processingStartedAt) / 1000);
            this.elapsedSeconds = this.processingDurationSeconds;
        }
        this.processingState = state;
        this.isExtracting = false;
        this.clearElapsedTimer();
        this.processingStartedAt = null;
        this.currentStepStartedAt = null;
    }

    private clearElapsedTimer(): void {
        if (this.elapsedTimer != null) {
            window.clearInterval(this.elapsedTimer);
            this.elapsedTimer = null;
        }
    }

    get processingStatusTitle(): string {
        if (this.processingState === "complete") {
            return "Draft ready for review";
        }
        if (this.processingState === "empty") {
            return "Processing finished, but no order data was found";
        }
        if (this.processingState === "error") {
            return "Processing failed";
        }
        return this.processingStage === 0
            ? this.isEmailFile ? "Reading email" : this.isExcelFile ? "Reading workbook" : "Reading PDF text"
            : "Extracting order with local Ollama";
    }

    get processingStatusDetail(): string {
        if (this.processingState === "complete") {
            return "Check the extracted order, catalog suggestions, and source document before continuing.";
        }
        if (this.processingState === "empty") {
            return "The model finished, but it could not identify order fields. You can retry or enter the draft manually.";
        }
        if (this.processingState === "error") {
            return "See the message below for the reason and next step.";
        }
        if (this.processingStage === 0) {
            if (this.isEmailFile) {
                return "Preparing the email and supported attachments for local extraction.";
            }
            return this.isExcelFile ? "Preparing the workbook for local extraction." : "Reading selectable text from each PDF page in your browser.";
        }
        if (this.isEmailFile) {
            return "The backend is reading the email while Ollama extracts the order and checks products against your catalog. This can take a few minutes.";
        }
        return this.isExcelFile
            ? "The backend is reading workbook cells while Ollama extracts the order and checks products against your catalog. This can take a few minutes."
            : "Ollama is extracting the order and checking products against your catalog. This can take a few minutes.";
    }

    isStepComplete(index: number): boolean {
        if (this.processingState === "complete") {
            return true;
        }
        if (this.processingState === "empty") {
            return index < 2;
        }
        if (this.processingState === "error") {
            return index < this.processingStage;
        }
        return this.processingState === "processing" && index < this.processingStage;
    }

    isStepActive(index: number): boolean {
        return this.processingState === "processing" && index === this.processingStage;
    }

    isStepFailed(index: number): boolean {
        return this.processingState === "error" && index === this.processingStage;
    }

    isStepWarning(index: number): boolean {
        return this.processingState === "empty" && index === 2;
    }

    formatDuration(totalSeconds: number): string {
        const seconds = Math.max(0, Math.floor(totalSeconds));
        const minutes = Math.floor(seconds / 60);
        const remainingSeconds = seconds % 60;
        return minutes ? `${minutes}m ${remainingSeconds.toString().padStart(2, "0")}s` : `${remainingSeconds}s`;
    }

    getStepDuration(index: number): string {
        let duration = this.stepDurationsSeconds[index];
        if (duration == null && this.processingState === "processing" && index === this.processingStage) {
            duration = this.getCurrentStepElapsedSeconds();
        }
        if (duration != null) {
            return `Duration: ${this.formatStepDuration(duration)}`;
        }
        if (this.processingState === "processing" && index < this.processingStage) {
            return "Timing from server";
        }
        return this.processingState === "processing" ? "Not started" : "Not available";
    }

    private getCurrentStepElapsedSeconds(): number {
        return this.currentStepStartedAt == null ? 0 : Math.max(0, (Date.now() - this.currentStepStartedAt) / 1000);
    }

    private formatStepDuration(totalSeconds: number): string {
        if (totalSeconds < 60) {
            return `${totalSeconds.toFixed(1)}s`;
        }
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = (totalSeconds - minutes * 60).toFixed(1).padStart(4, "0");
        return `${minutes}m ${seconds}s`;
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

    useCatalogMatch(item: OrderImportDraft["items"][number]): void {
        if (item.catalogItemCode) {
            item.itemCode = item.catalogItemCode;
        }
    }

    searchCatalog(item: OrderImportLineDraft): void {
        const query = (item.itemCode || item.description || "").trim();
        if (!query || item.catalogSearching) {
            return;
        }

        item.catalogSearching = true;
        item.catalogSearchError = null;
        this.importService.searchProducts(query)
            .pipe(finalize(() => item.catalogSearching = false))
            .subscribe({
                next: products => this.applyCatalogSearchResults(item, products),
                error: error => {
                    item.catalogSearchError = this.getMcpErrorMessage(error);
                    item.catalogMatchStatus = "Search failed";
                }
            });
    }

    validateWithMcp(): void {
        if (!this.draft || this.isValidatingCatalog) {
            return;
        }

        this.validateDraft();
        this.catalogValidationMessage = "";
        this.isValidatingCatalog = true;
        const checks = this.draft.items.map(item => {
            const query = (item.itemCode || item.description || "").trim();
            if (!query) {
                return of({ item, result: null, error: "Add an item code or description first." });
            }

            item.catalogSearching = true;
            item.catalogSearchError = null;
            return this.importService.validateProduct(item.itemCode || "", item.description || "").pipe(
                map(result => ({ item, result, error: null as string })),
                catchError(error => of({ item, result: null, error: this.getMcpErrorMessage(error) })),
                finalize(() => item.catalogSearching = false)
            );
        });

        if (!checks.length) {
            this.isValidatingCatalog = false;
            this.catalogValidationMessage = "Add at least one order line before checking products against the catalog.";
            return;
        }

        forkJoin(checks).pipe(finalize(() => this.isValidatingCatalog = false)).subscribe(results => {
            let matched = 0;
            let unmatched = 0;
            let failed = 0;
            results.forEach(result => {
                if (result.error) {
                    result.item.catalogSearchError = result.error;
                    result.item.catalogMatchStatus = "Search failed";
                    failed++;
                    return;
                }

                const validation = result.result;
                const candidates: CatalogSearchProduct[] = validation?.product
                    ? [validation.product]
                    : (validation?.candidates || []);
                this.applyCatalogSearchResults(result.item, candidates);
                result.item.catalogValidationMessage = validation?.message || null;
                if (validation?.valid) {
                    matched++;
                } else {
                    unmatched++;
                }
            });

            this.catalogValidationMessage = `MCP catalog check complete: ${matched} exact match(es), ${unmatched} line(s) need review, ${failed} search failure(s).`;
        });
    }

    useCatalogProduct(item: OrderImportLineDraft, product: CatalogSearchProduct): void {
        item.itemCode = product.code || product.manufacturerCode || item.itemCode;
        item.catalogItemId = product.id;
        item.catalogItemCode = product.code;
        item.catalogItemName = product.name;
        item.catalogItemPrice = product.price;
        item.catalogMatchStatus = "Selected";
        item.catalogDetails = null;
        item.catalogDetailsError = null;
    }

    checkStockAndPrices(item: OrderImportLineDraft): void {
        const code = item.catalogItemCode || item.itemCode;
        if (!code || item.catalogDetailsLoading) {
            return;
        }

        item.catalogDetailsLoading = true;
        item.catalogDetailsError = null;
        this.importService.getProductDetails(code)
            .pipe(finalize(() => item.catalogDetailsLoading = false))
            .subscribe({
                next: details => item.catalogDetails = details,
                error: error => item.catalogDetailsError = this.getMcpErrorMessage(error)
            });
    }

    catalogPriceDiffers(item: OrderImportLineDraft): boolean {
        return item.unitPrice != null && item.catalogDetails?.price != null
            && Math.abs(Number(item.unitPrice) - Number(item.catalogDetails.price)) > 0.0001;
    }

    formatCatalogStock(details: CatalogProductDetails): string {
        if (details.stockAvailability == null) {
            return "Not provided";
        }
        return details.stockAvailability > 0
            ? `Available (${details.stockAvailability})`
            : "None available (0)";
    }

    private applyCatalogSearchResults(item: OrderImportLineDraft, products: CatalogSearchProduct[]): void {
        item.catalogMatches = products || [];
        item.catalogSearchError = null;
        item.catalogValidationMessage = null;
        const code = item.itemCode?.trim().toLowerCase();
        const exactMatch = code && item.catalogMatches.find(product =>
            product.code?.trim().toLowerCase() === code || product.manufacturerCode?.trim().toLowerCase() === code
        );
        const suggestion = exactMatch || item.catalogMatches[0];

        if (!suggestion) {
            item.catalogItemId = null;
            item.catalogItemCode = null;
            item.catalogItemName = null;
            item.catalogItemPrice = null;
            item.catalogMatchStatus = "No suggestion";
            return;
        }

        item.catalogItemId = suggestion.id;
        item.catalogItemCode = suggestion.code;
        item.catalogItemName = suggestion.name;
        item.catalogItemPrice = suggestion.price;
        item.catalogMatchStatus = exactMatch ? "Matched" : "Suggested";
    }

    private getMcpErrorMessage(error: any): string {
        return error?.error?.error?.message || error?.error?.message || error?.message || "Catalog search failed. Check your connection and sign-in.";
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
            this.validationMessages.push("Basic draft checks passed. Review catalog suggestions and the order values before transaction creation.");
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
