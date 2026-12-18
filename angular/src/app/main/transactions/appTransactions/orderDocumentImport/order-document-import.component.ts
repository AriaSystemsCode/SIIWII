import { Component, ElementRef, OnDestroy, QueryList, ViewChild, ViewChildren } from "@angular/core";
import { forkJoin, of, Subscription, timer } from "rxjs";
import { catchError, exhaustMap, finalize, map } from "rxjs/operators";
import { OrderDocumentImportService } from "./order-document-import.service";
import { CatalogProductDetails, CatalogSearchProduct, OrderImportDraft, OrderImportLineDraft, OrderImportProgress } from "./order-document-import.models";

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
    stepDurationsSeconds: Array<number | null> = [null, null, null, null];
    progress: OrderImportProgress | null = null;
    @ViewChild("linesScroll") linesScroll: ElementRef<HTMLElement>;
    @ViewChildren("lineCode") lineCodes: QueryList<ElementRef<HTMLInputElement>>;
    isApproving = false;
    isCreatingOrder = false;
    createdOrderId: number | null = null;
    orderActionMessage = "";
    orderActionError = "";
    private approvalToken: string | null = null;
    private approvedSnapshot: string | null = null;
    private progressSubscription: Subscription | null = null;
    private extractionSubscription: Subscription | null = null;
    private lastProgressAt: number | null = null;
    private processingStartedAt: number | null = null;
    private currentStepStartedAt: number | null = null;
    private elapsedTimer: number | null = null;

    constructor(private readonly importService: OrderDocumentImportService) {}

    ngOnDestroy(): void {
        this.clearElapsedTimer();
        this.progressSubscription?.unsubscribe();
        this.extractionSubscription?.unsubscribe();
    }

    get isExcelFile(): boolean {
        return !!this.selectedFile?.name.toLowerCase().endsWith(".xlsx");
    }

    get isEmailFile(): boolean {
        return !!this.selectedFile?.name.toLowerCase().endsWith(".eml");
    }

    get processingSteps(): string[] {
        if (this.isExcelFile) {
            return ["Read workbook data", this.processingState === "complete" && this.draft?.provider === "Excel" ? "Use Excel fallback" : "Extract order with AI", "Validate products, stock & prices", "Prepare draft for review"];
        }
        if (this.isEmailFile) {
            return ["Read email and attachments", "Extract with AI", "Validate products, stock & prices", "Prepare draft for review"];
        }
        return ["Prepare PDF", "Extract with AI", "Validate products, stock & prices", "Prepare draft for review"];
    }

    onFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files && input.files.length ? input.files[0] : null;
        this.errorMessage = "";
        this.validationMessages = [];
        this.draft = null;
        this.resetApproval();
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
        const progressId = this.createProgressId();
        this.progress = null;
        this.lastProgressAt = null;
        this.progressSubscription = timer(0, 1500).pipe(
            exhaustMap(() => this.importService.progress(progressId).pipe(catchError(() => of(null))))
        ).subscribe(snapshot => {
            if (!snapshot?.events) return;
            this.progress = snapshot;
            this.lastProgressAt = Date.now();
            const event = snapshot.events[snapshot.events.length - 1];
            const stage = event?.stage;
            const index = stage === "source" ? 0 : stage === "catalog" ? 2 :
                stage === "complete" ? 3 : stage === "ai" || stage === "retry" ? 1 : this.processingStage;
            if (index !== this.processingStage) {
                this.stepDurationsSeconds[this.processingStage] = this.getCurrentStepElapsedSeconds();
                this.processingStage = index;
                this.currentStepStartedAt = Date.now();
            }
        });
        this.extractionSubscription = this.importService.extract(this.selectedFile, progressId)
            .pipe(finalize(() => {
                this.isExtracting = false;
                this.progressSubscription?.unsubscribe();
                this.progressSubscription = null;
            }))
            .subscribe({
                next: draft => {
                    this.refreshFinalProgress(progressId);
                    if (draft.sourceReadDurationSeconds != null) {
                        this.stepDurationsSeconds[0] = draft.sourceReadDurationSeconds;
                    }
                    this.stepDurationsSeconds[1] = draft.aiExtractionDurationSeconds ?? this.getCurrentStepElapsedSeconds();
                    this.stepDurationsSeconds[2] = draft.catalogValidationDurationSeconds ?? null;
                    this.processingStage = 3;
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
                        this.draft.warnings.unshift("The AI provider returned no order fields. Check the source document, then try again or enter the draft manually.");
                        this.finishProcessing("empty");
                        return;
                    }
                    this.finishProcessing("complete");
                },
                error: error => {
                    this.refreshFinalProgress(progressId);
                    this.errorMessage = error?.error?.error?.message || error?.error?.message || "Could not extract the order. Check the configured AI provider.";
                    this.finishProcessing("error");
                }
            });
    }

    private createProgressId(): string {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        bytes[6] = (bytes[6] & 15) | 64;
        bytes[8] = (bytes[8] & 63) | 128;
        const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }

    private refreshFinalProgress(id: string): void {
        this.importService.progress(id).pipe(catchError(() => of(null))).subscribe(snapshot => {
            if (snapshot?.events && !this.isExtracting) {
                this.progress = snapshot;
                this.lastProgressAt = Date.now();
            }
        });
    }

    get waitingSeconds(): number {
        if (!this.progress || this.lastProgressAt == null) return 0;
        return Math.floor(this.progress.secondsSinceLastEvent + (Date.now() - this.lastProgressAt) / 1000);
    }
    private startProcessingTimer(): void {
        this.clearElapsedTimer();
        this.processingState = "processing";
        this.processingStage = 0;
        this.processingDurationSeconds = null;
        this.stepDurationsSeconds = [null, null, null, null];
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
            ? this.isEmailFile ? "Reading email" : this.isExcelFile ? "Reading workbook" : "Preparing PDF"
            : this.isExcelFile ? "Processing workbook" : "Extracting order with AI";
    }

    get processingStatusDetail(): string {
        if (this.processingState === "complete") {
            return this.draft?.provider === "Excel"
                ? "Gemini was unavailable. The draft was read from Excel. Review all fields and validate products."
                : "Check the extracted order, catalog suggestions, and source document before continuing.";
        }
        if (this.processingState === "empty") {
            return "The model finished, but it could not identify order fields. You can retry or enter the draft manually.";
        }
        if (this.processingState === "error") {
            return "See the message below for the reason and next step.";
        }
        if (this.processingStage === 0) {
            if (this.isEmailFile) {
                return "Preparing the email and supported attachments for extraction.";
            }
            return this.isExcelFile ? "Preparing the workbook for extraction." : "Preparing the PDF on the server for the configured AI provider.";
        }
        if (this.isEmailFile) {
            return "The backend is reading the email and extracting the order with the configured AI provider. Catalog checks use your shared products.";
        }
        return this.isExcelFile
            ? "The backend is extracting the workbook order and will then check the shared catalog."
            : "The backend is extracting the order and will then check the shared catalog.";
    }

    isStepComplete(index: number): boolean {
        if (this.processingState === "complete") {
            return true;
        }
        if (this.processingState === "empty") {
            return index < 3;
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
        return this.processingState === "empty" && index === 3;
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

    formatStepDuration(totalSeconds: number): string {
        if (totalSeconds < 60) {
            return `${totalSeconds.toFixed(1)}s`;
        }
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = (totalSeconds - minutes * 60).toFixed(1).padStart(4, "0");
        return `${minutes}m ${seconds}s`;
    }

    addLine(): void {
        if (this.draft) {
            this.draft.items.push({ itemCode: "", description: "", quantity: null, unitPrice: null, discount: 0, amount: null });
            window.setTimeout(() => {
                const inputs = this.lineCodes?.toArray();
                const input = inputs?.[inputs.length - 1]?.nativeElement;
                const scroll = this.linesScroll?.nativeElement;
                input?.focus({ preventScroll: true });
                if (input && scroll) {
                    scroll.scrollTop += input.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 40;
                }
            });
        }
    }

    private resetApproval(): void {
        this.approvalToken = null;
        this.approvedSnapshot = null;
        this.createdOrderId = null;
        this.orderActionMessage = "";
        this.orderActionError = "";
    }

    private orderPayload(): object | null {
        const d = this.draft;
        if (!d) return null;
        return {
            orderNumber: d.orderNumber, orderDate: d.orderDate, reference: d.reference, currencyCode: d.currencyCode,
            buyerCompanyName: d.buyerCompanyName, buyerCompanyCode: d.buyerCompanyCode,
            buyerContactName: d.buyerContactName, buyerEmail: d.buyerEmail,
            sellerCompanyName: d.sellerCompanyName, sellerCompanyCode: d.sellerCompanyCode,
            sellerContactName: d.sellerContactName, sellerEmail: d.sellerEmail,
            items: d.items.map(l => ({
                itemCode: l.itemCode, description: l.description, quantity: l.quantity,
                unitPrice: l.unitPrice, discount: l.discount || 0, variantId: l.variantId || null
            }))
        };
    }

    get isApproved(): boolean {
        return !!this.approvalToken && this.approvedSnapshot === JSON.stringify(this.orderPayload());
    }

    loadVariants(item: OrderImportLineDraft): void {
        const code = item.itemCode?.trim();
        if (!code || item.variantsLoading) return;
        item.variantsLoading = true;
        item.variantsError = null;
        this.importService.variants(code).pipe(finalize(() => item.variantsLoading = false)).subscribe({
            next: variants => { item.variants = variants || []; item.variantsLoaded = true; },
            error: error => item.variantsError = this.getMcpErrorMessage(error)
        });
    }

    approveOrder(): void {
        const order = this.orderPayload();
        if (!order || this.isApproving || this.isCreatingOrder || this.createdOrderId) return;
        this.orderActionError = "";
        this.orderActionMessage = "";
        if (!this.draft?.items.length || this.draft.items.some(l => !l.itemCode?.trim() ||
            l.quantity == null || l.quantity <= 0 || l.unitPrice == null || l.unitPrice <= 0)) {
            this.orderActionError = "Every line needs a product code, positive quantity and positive unit price.";
            return;
        }
        this.isApproving = true;
        const snapshot = JSON.stringify(order);
        this.importService.approve(order).pipe(finalize(() => this.isApproving = false)).subscribe({
            next: approval => {
                if (snapshot !== JSON.stringify(this.orderPayload())) {
                    this.orderActionError = "The order changed while checking. Approve it again.";
                    return;
                }
                if (approval.warnings?.length && !window.confirm(approval.warnings.join("\n") + "\n\nMark this order approved?")) return;
                this.approvalToken = approval.token;
                this.approvedSnapshot = snapshot;
                this.orderActionMessage = "Approved for sales order creation.";
            },
            error: error => this.orderActionError = this.getMcpErrorMessage(error)
        });
    }

    createSalesOrder(): void {
        const order = this.orderPayload();
        if (!order || !this.isApproved || this.isCreatingOrder || this.createdOrderId) return;
        if (!window.confirm("Create a sales order in SIIWII using this approved draft?")) return;
        this.orderActionError = "";
        this.isCreatingOrder = true;
        this.importService.createSalesOrder(order, this.approvalToken).pipe(finalize(() => this.isCreatingOrder = false)).subscribe({
            next: id => {
                this.createdOrderId = id;
                this.orderActionMessage = `Sales order created. Transaction ID: ${id}.`;
            },
            error: error => this.orderActionError = this.getMcpErrorMessage(error)
        });
    }

    clearCatalogMatch(item: OrderImportLineDraft): void {
        item.variantId = null;
        item.variants = [];
        item.variantsLoaded = false;
        item.variantsError = null;
        item.catalogItemId = null;
        item.catalogItemCode = null;
        item.catalogItemName = null;
        item.catalogItemPrice = null;
        item.catalogMatchStatus = "Not checked";
        item.catalogDetails = null;
        item.catalogMatches = [];
        item.catalogValidationMessage = null;
        item.stockStatus = null;
        item.priceStatus = null;
    }

    clearStockStatuses(): void {
        this.draft?.items.forEach(item => item.stockStatus = null);
    }

    clearPriceStatuses(): void {
        this.draft?.items.forEach(item => item.priceStatus = null);
    }

    useCatalogMatch(item: OrderImportDraft["items"][number]): void {
        if (item.catalogItemCode) {
            item.variantId = null;
            item.variants = [];
            item.variantsLoaded = false;
            item.itemCode = item.catalogItemCode;
            item.catalogMatchStatus = "Selected";
            item.catalogDetails = null;
            item.stockStatus = null;
            item.priceStatus = null;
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
                    this.checkStockAndPrices(result.item);
                } else {
                    unmatched++;
                }
            });

            this.catalogValidationMessage = `MCP catalog check complete: ${matched} exact match(es), ${unmatched} line(s) need review, ${failed} search failure(s).`;
        });
    }

    useCatalogProduct(item: OrderImportLineDraft, product: CatalogSearchProduct): void {
        item.variantId = null;
        item.variants = [];
        item.variantsLoaded = false;
        item.itemCode = product.code || product.manufacturerCode || item.itemCode;
        item.catalogItemId = product.id;
        item.catalogItemCode = product.code;
        item.catalogItemName = product.name;
        item.catalogItemPrice = product.price;
        item.catalogMatchStatus = "Selected";
        item.catalogDetails = null;
        item.catalogDetailsError = null;
        item.stockStatus = null;
        item.priceStatus = null;
    }

    checkStockAndPrices(item: OrderImportLineDraft): void {
        // A suggested product can have a different code. Require selection before checking it.
        const code = ["Matched", "Selected"].includes(item.catalogMatchStatus || "")
            ? item.catalogItemCode || item.itemCode : item.itemCode;
        if (!code || item.catalogDetailsLoading) {
            return;
        }

        item.catalogDetailsLoading = true;
        item.catalogDetailsError = null;
        this.importService.getProductDetails(code)
            .pipe(finalize(() => item.catalogDetailsLoading = false))
            .subscribe({
                next: details => {
                    item.catalogDetails = details;
                    const required = item.catalogItemId == null ? item.quantity : (this.draft?.items || [])
                        .filter(line => line.catalogItemId === item.catalogItemId && ["Matched", "Selected"].includes(line.catalogMatchStatus || ""))
                        .reduce((sum, line) => sum + Math.max(0, line.quantity || 0), 0);
                    item.stockStatus = details.stockAvailability == null || item.quantity == null
                        ? "Unknown" : details.stockAvailability >= (required || item.quantity) ? "Available" : "Insufficient stock";
                    const prices = (details.priceOptions || []).filter(price =>
                        price.isDefault && price.price != null && !!price.currencyCode &&
                        price.currencyCode.toLowerCase() === this.draft?.currencyCode?.toLowerCase());
                    item.priceStatus = item.unitPrice == null || prices.length !== 1
                        ? "Verify price and currency" : item.unitPrice === prices[0].price ? "Matches catalog" : "Price differs";
                },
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
