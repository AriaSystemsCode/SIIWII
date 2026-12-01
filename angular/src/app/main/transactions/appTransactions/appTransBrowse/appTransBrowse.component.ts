import { ChangeDetectorRef, Component, Injector, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { AppItemsServiceProxy, AppTransactionServiceProxy, SycEntityObjectStatusesServiceProxy, SycEntityObjectTypesServiceProxy } from '@shared/service-proxies/service-proxies';
import { AppComponentBase } from '@shared/common/app-component-base';
import { Paginator } from 'primeng/paginator';
import { SelectItem } from 'primeng/api';
import { AbstractControl, FormBuilder, FormGroup } from '@angular/forms';
import { appModuleAnimation } from '@shared/animations/routerTransition';
import { catchError, finalize, firstValueFrom, from, map, mergeMap, Observable, of, Subscription } from 'rxjs';
import { AppConsts } from '@shared/AppConsts';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf';
import { TransactionInformationComponent } from '../../app-TransactionTabsInfo/Components/transaction-information-component/transaction-information.component';
import { TransactionCartMode } from '../../enums/TransactionCartMode';
import * as moment from 'moment';
import {
    InsertInSpreadsheetDialogComponent
} from '@app/main/dashboard/components/insert-in-spreadsheet-dialog/insert-in-spreadsheet-dialog.component';
type RowKey = string | number;

@Component({
    selector: 'appTransBrowse',
    templateUrl: './appTransBrowse.component.html',
    styleUrls: ['./appTransBrowse.component.scss'],
    animations: [appModuleAnimation()],

})

export class AppTransactionsBrowseComponent extends AppComponentBase implements OnInit, OnDestroy {

    @ViewChild("shoppingCartModal", { static: true }) shoppingCartModal: TransactionInformationComponent;
    @ViewChild('dataTable', { static: true }) dataTable;
    @ViewChild('paginator', { static: true }) paginator: Paginator;
    @ViewChild('detailPaginator', { static: true }) detailPaginator: Paginator;
    @ViewChild('dataDetailTable', { static: true }) dataDetailTable;    
    @ViewChild('spreadsheetDialog') spreadsheetDialog!: InsertInSpreadsheetDialogComponent;
    filterForm: FormGroup;
    pageMainFilters;
    showMainFiltersOptions = true;
    showAddButton = true;
    defaultMainFilter: any;
    filterText = '';
    roles: any[];
    modalheaderName: string;
    formType: string;
    orderNo: string;
    fullName: string = "";
    display: boolean = false;
    filterTransType: SelectItem[] = [];
    filterStatus: SelectItem[] = [];
    loading: boolean = false;

    // advanced filters side panel (hidden by default)
    filtersPanelOpen = false;

    sellerNameFilter = '';
    buyerNameFilter = '';
    codeFilter = '';
    statusFilter: number;
    maxCreateDateFilter: moment.Moment;
    minCreateDateFilter: moment.Moment;
    maxCompleteDateFilter: moment.Moment;
    minCompleteDateFilter: moment.Moment;
    orderId: number = 0;
    showHeader: boolean = true;
    showDetails: boolean = false;
    products: any
    selectedProduct: any;
    variationDetails: any[];
    transactionTypeFilter: number
    transactionNumberFilter = ''
    variationCodeFilter = ''
    referenceNumberFilter = ''
    minPrice: number
    maxPrice: number
    minAmount: number
    maxAmount: number
    totalRecords: number = 0;
    page: number = 0; // current page number
    rowsPerPage: number = 10;
    sortField: string | undefined;
    sortOrder: number | undefined;
    isAmountReset: boolean
    isReset: boolean
    isTypeReset: boolean
    currentLang: string
    isArabic: boolean

    headerViewMode: 'table' | 'cards' = 'table';
    transactionPdfUrls = new Map<RowKey, string>();
    transactionPdfPreviews = new Map<string, string | null>();
    private pdfPreviewSubscription?: Subscription;

    private readonly selectedRows = new Map<RowKey, any>();

    private readonly excludedRows = new Set<RowKey>();

    allMatchingSelected = false;
    isExporting = false;
    private readonly EXPORT_BATCH_SIZE = 100;


    constructor(
        injector: Injector,
        private _appTransactionServiceProxy: AppTransactionServiceProxy,
        private _formBuilder: FormBuilder,
        private _sycEntityObjectTypesServiceProxy: SycEntityObjectTypesServiceProxy,
        private _sycEntityObjectStatusesAppService: SycEntityObjectStatusesServiceProxy,
        private cdr: ChangeDetectorRef,
        private appItemsService: AppItemsServiceProxy
    ) {
        super(injector);
        this.tenantRoleService.loadRoles();

    }
    ngOnInit(): void {
        this.currentLang = abp.utils.getCookieValue('Abp.Localization.CultureName')
        this.isArabic = this.currentLang == 'ar' || this.currentLang == 'ar-EG';
        setTimeout(() => {
            this.showHeader = true;
            this.cdr.detectChanges();
        });
        this.setPageMainFilters();
        this.initFilterForm();

    }

    ngOnChanges(): void {
        this.initFilterForm();

    }

    readonly cardPageSizeOptions = [12, 24, 36, 48, 60];

headerFirst = 0;
cardPageSize = 12;
tablePageSize = 10;

get headerPageSize(): number {
    return this.headerViewMode === 'cards'
        ? this.cardPageSize
        : (this.tablePageSize ?? this.primengTableHelper.defaultRecordsCountPerPage);
}


get tablePageSizeOptions(): number[] {
    return [
        10,
        ...this.primengTableHelper.predefinedRecordsCountPerPage
            .filter(size => size > 10)
    ];
}
onHeaderPageChange(event: { first: number; rows: number }): void {
    const pageSizeChanged = event.rows !== this.headerPageSize;

    if (this.headerViewMode === 'cards') {
        this.cardPageSize = event.rows;
    } else {
        this.tablePageSize = event.rows;
    }

    this.getAppTransactions({
        first: pageSizeChanged ? 0 : event.first
    });
}

    // ==================================================================
    // selection
    // ==================================================================

    /** rows currently visible in the active tab */
    get currentRows(): any[] {
        return (this.showHeader
            ? this.primengTableHelper.records
            : this.variationDetails) ?? [];
    }

    /** total rows matching the active tab's filters (all pages) */
    get matchingCount(): number {
        return this.showHeader
            ? this.primengTableHelper.totalRecordsCount ?? 0
            : this.totalRecords;
    }

    get selectedCount(): number {
        return this.allMatchingSelected
            ? Math.max(0, this.matchingCount - this.excludedRows.size)
            : this.selectedRows.size;
    }

    /**
     * Header rows have a unique id. Detail (variation) rows may not,
     * so fall back to a composite key.
     */
    private rowKey(row: any): RowKey {
        return row?.id ?? `${row?.transactionType}|${row?.transactionNumber}|${row?.manufacturerCode}|${row?.name}`;
    }

    isRowChecked(row: any): boolean {
        const key = this.rowKey(row);

        return this.allMatchingSelected
            ? !this.excludedRows.has(key)
            : this.selectedRows.has(key);
    }

    setRowChecked(row: any, checked: boolean): void {
        const key = this.rowKey(row);

        if (this.allMatchingSelected) {
            checked ? this.excludedRows.delete(key) : this.excludedRows.add(key);
        } else {
            checked ? this.selectedRows.set(key, row) : this.selectedRows.delete(key);
        }
    }

    get allPageSelected(): boolean {
        const rows = this.currentRows;
        return rows.length > 0 && rows.every(r => this.isRowChecked(r));
    }

    get somePageSelected(): boolean {
        const rows = this.currentRows;
        return rows.some(r => this.isRowChecked(r)) && !rows.every(r => this.isRowChecked(r));
    }

    /** header checkbox: ticks / clears the rows of the current page only */
    togglePage(checked: boolean): void {
        this.currentRows.forEach(r => this.setRowChecked(r, checked));
    }

    selectAllRecords(): void {
        this.clearSelection();
        this.allMatchingSelected = this.matchingCount > 0;
    }

    clearSelection(): void {
        this.selectedRows.clear();
        this.excludedRows.clear();
        this.allMatchingSelected = false;
    }


    toggleFilters() {
        this.filtersPanelOpen = !this.filtersPanelOpen;
    }

    onMainFilterChange(): void {
        this.clearSelection();
        this.getAppTransactions();
        this.getVariationDetail();
    }

    onAdvancedFilterChange() {
        // the result set changes, so the old selection is meaningless
        this.clearSelection();

        if (this.showHeader) {
            this.getAppTransactions();
        } else if (this.showDetails) {
            // go back to first page when filters change
            if (this.page !== 0) {
                this.page = 0;
                this.detailPaginator?.changePage(0); // triggers getVariationDetail via onPageChange
            } else {
                this.getVariationDetail();
            }
        }
    }

    // ───────────── Tabs ─────────────
    showHeaderTab() {
        this.clearSelection();
        this.showDetails = false;
        this.showHeader = true;
        this.filterText = '';
        this.initFilterForm();
        this.getAppTransactions();
    }

    showDetailsTab() {
        this.clearSelection();
        this.showHeader = false;
        this.loadTransactionPdfPreviews();
        this.showDetails = true;
        this.filterText = '';
        this.initFilterForm();
        this.getVariationDetail();
    }


    initFilterForm() {
        this.filterForm = this._formBuilder.group({
            search: undefined,
            sellerNameFilter: undefined,
            buyerNameFilter: undefined,
            codeFilter: undefined,
            statusFilter: 0,
            maxCreateDateFilter: undefined,
            minCreateDateFilter: undefined,
            maxCompleteDateFilter: undefined,
            minCompleteDateFilter: undefined,
            mainFilterType: this.defaultMainFilter,
            transactionTypeFilter: undefined,
            transactionNumberFilter: undefined,
            nameFilter: undefined,
            variationCodeFilter: undefined,
            referenceNumberFilter: undefined,
            minPrice: undefined,
            maxPrice: undefined,
            minAmount: undefined,
            maxAmount: undefined,

        });


        const selectedfilter = this.pageMainFilters.filter(
            (item) => this.defaultMainFilter.id == item.id
        )[0];
        if (!selectedfilter) return;
        this.mainFilterCtrl.setValue(selectedfilter);
    }



    setPageMainFilters() {
        this.pageMainFilters = [];
        this.filterTransType = [];
        this.filterStatus = [];
        this._sycEntityObjectStatusesAppService.getAllSycEntityStatusForTableDropdown("TRANSACTION").subscribe(result => {
            for (let index = 0; index < result.length; index++) {
                this.filterStatus.push({ label: result[index].displayName, value: result[index].id });
            }

        });

        this._sycEntityObjectTypesServiceProxy.getSycEntityObjectTypeForObjectAsTableDropdown("TRANSACTION").subscribe(result => {
            this.pageMainFilters = result;
            for (let index = 0; index < this.pageMainFilters.length; index++) {
                this.filterTransType.push({ label: this.pageMainFilters[index].displayName, value: this.pageMainFilters[index].id });
            }

            this.pageMainFilters.unshift({ displayName: this.l('MyTransactions'), id: undefined });;
            this.defaultMainFilter = this.pageMainFilters[0];
            this.initFilterForm();
        });
    }


    get mainFilterCtrl(): AbstractControl {
        return this.filterForm?.get("mainFilterType");
    }

    getAppTransactions(event?: { first?: number, page?: number, pageCount?: number, rows?: number }) {

        // if (this.primengTableHelper.shouldResetPaging(event)) {
        //     this.paginator.totalRecords = this.primengTableHelper.totalRecordsCount > 0 ? this.primengTableHelper.totalRecordsCount : 10;
        //     this.paginator.changePage(0);
        //     return;
        // }

        // this.primengTableHelper.showLoadingIndicator();
        // this.paginator.rows = event.rows;
        // var maxResultCount = this.primengTableHelper.getMaxResultCount(this.paginator, event)
        // var skipCount = (event?.page || 0) * maxResultCount

           this.headerFirst = event?.first ?? 0;

    const skipCount = this.headerFirst;
    const maxResultCount = this.headerPageSize;

    this.primengTableHelper.showLoadingIndicator();

        const filters = this.filterForm.value;
        this.loading = true;
        this._appTransactionServiceProxy.getAll(
            false, 0, undefined, filters.search,
            filters.codeFilter, undefined,
            filters.mainFilterType?.id, filters.minCreateDateFilter
            , filters.maxCreateDateFilter,

            filters.minCompleteDateFilter,
            filters.maxCompleteDateFilter,
            filters.sellerNameFilter, undefined, filters.buyerNameFilter, undefined, filters.statusFilter == null ? undefined : filters.statusFilter, false,
            undefined, undefined, filters.referenceNumberFilter,
            this.primengTableHelper.getSorting(this.dataTable),
            skipCount,
            maxResultCount,
        ).subscribe(result => {
            this.loading = false;
            this.primengTableHelper.totalRecordsCount = result.totalCount;
            this.primengTableHelper.records = result.items;
            this.loadTransactionPdfPreviews();
            this.primengTableHelper.hideLoadingIndicator();
        });
    }

    onSelectionChange(record: { id?: number; entityObjectStatusCode?: string }): void {
        if (!record?.id) {
            return;
        }

        this.orderId = record.id;
        const mode = record.entityObjectStatusCode === 'DRAFT'
            ? TransactionCartMode.createOrEdit
            : TransactionCartMode.view;

        this.shoppingCartModal.show(this.orderId, true, true, mode);
    }

    setHeaderViewMode(mode: 'table' | 'cards'): void {
    if (this.headerViewMode === mode) {
        return;
    }

    this.headerViewMode = mode;
    this.getAppTransactions();
}

    ngOnDestroy(): void {
        this.pdfPreviewSubscription?.unsubscribe();
    }

    private getTransactionPdfUrl(record: {
        pdfUrl?: string;
        entityAttachments?: { url?: string; fileName?: string; mimeType?: string }[];
    }): string | undefined {
        const path = record.pdfUrl || record.entityAttachments?.find(attachment =>
            attachment?.url && (
                attachment.mimeType?.toLowerCase() === 'application/pdf' ||
                /\.pdf(?:[?#]|$)/i.test(attachment.fileName || '') ||
                /\.pdf(?:[?#]|$)/i.test(attachment.url)
            )
        )?.url;
        const url = path?.trim();

        if (!url) {
            return undefined;
        }

        if (/^https?:\/\//i.test(url)) {
            return url;
        }

        const relativePath = url.replace(/^\/+/, '');
        if (relativePath.startsWith('assets/')) {
            return `/${relativePath}`;
        }

        const baseUrl = (AppConsts.attachmentBaseUrl || '').replace(/\/+$/, '');
        return `${baseUrl}/${relativePath}`;
    }

    // private loadTransactionPdfPreviews(): void {
    //     this.pdfPreviewSubscription?.unsubscribe();
    //     this.transactionPdfUrls.clear();
    //     this.transactionPdfPreviews.clear();

    //     if (!this.showHeader || this.headerViewMode !== 'cards') {
    //         return;
    //     }

    //     for (const record of this.currentRows) {
    //         const url = this.getTransactionPdfUrl(record);
    //         if (url) {
    //             this.transactionPdfUrls.set(record.id, url);
    //         }
    //     }

    //     pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';

    //     this.pdfPreviewSubscription = from(new Set(this.transactionPdfUrls.values())).pipe(
    //         mergeMap(url => this.appItemsService.getFile64FromUrl(url).pipe(
    //             mergeMap(base64 => this.renderTransactionPdfPreview(base64)),
    //             catchError(() => of(null)),
    //             map(preview => ({ url, preview }))
    //         ), 3)
    //     ).subscribe(({ url, preview }) => {
    //         this.transactionPdfPreviews.set(url, preview);
    //     });
    // }

    // private async renderTransactionPdfPreview(response: string): Promise<string> {
    //     const binary = atob(response.slice(response.indexOf(',') + 1).replace(/\s/g, ''));
    //     const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    //     const loadingTask = pdfjsLib.getDocument({ data: bytes, isEvalSupported: false });

    //     try {
    //         const pdf = await loadingTask.promise;
    //         const page = await pdf.getPage(1);
    //         const original = page.getViewport({ scale: 1 });
    //         const viewport = page.getViewport({ scale: 420 / Math.max(original.width, original.height) });
    //         const canvas = document.createElement('canvas');
    //         canvas.width = Math.ceil(viewport.width);
    //         canvas.height = Math.ceil(viewport.height);

    //         const canvasContext = canvas.getContext('2d');
    //         if (!canvasContext) {
    //             throw new Error('Canvas context unavailable');
    //         }

    //         await page.render({ canvasContext, viewport }).promise;
    //         return canvas.toDataURL('image/png');
    //     } finally {
    //         await loadingTask.destroy();
    //     }
    // }


    private loadTransactionPdfPreviews(): void {
    this.pdfPreviewSubscription?.unsubscribe();
    this.transactionPdfUrls.clear();
    this.transactionPdfPreviews.clear();

    if (!this.showHeader || this.headerViewMode !== 'cards' || !this.currentRows.length) {
        return;
    }

    const pdfUrl = new URL(
        'assets/landingPage/OrderConfirmation_1.pdf',
        document.baseURI
    ).href;

    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'assets/pdfjs/pdf.worker.min.mjs',
        document.baseURI
    ).href;

    for (const record of this.currentRows) {
        this.transactionPdfUrls.set(record.id, pdfUrl);
    }

    this.pdfPreviewSubscription = from(this.renderTransactionPdfPreview(pdfUrl))
        .pipe(
            catchError(error => {
                console.error('[Transaction Browse] PDF thumbnail failed', {
                    pdfUrl,
                    workerUrl: pdfjsLib.GlobalWorkerOptions.workerSrc,
                    error
                });
                return of(null);
            })
        )
        .subscribe(preview => {
            this.transactionPdfPreviews.set(pdfUrl, preview);
            this.cdr.markForCheck();
        });
}

private async renderTransactionPdfPreview(url: string): Promise<string> {
    const loadingTask = pdfjsLib.getDocument({
        url,
        isEvalSupported: false
    });

    try {
        const pdf = await loadingTask.promise;
        const page = await pdf.getPage(1);

        const original = page.getViewport({ scale: 1 });
        const scale = 420 / Math.max(original.width, original.height);
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);

        const canvasContext = canvas.getContext('2d');

        if (!canvasContext) {
            throw new Error('Could not create the PDF preview canvas.');
        }

        await page.render({ canvasContext, viewport }).promise;

        return canvas.toDataURL('image/png');
    } finally {
        await loadingTask.destroy();
    }
}

    reloadPage(): void {
    this.getAppTransactions({ first: this.headerFirst });
}
    resetList() {
        this.clearSelection();
        this.sortField = undefined
        this.sortOrder = undefined
        this.initFilterForm()
        this.dataTable.reset();
        this.dataDetailTable.reset();
        this.setMainPageFilter(this.defaultMainFilter);
        if (this.showHeader) {
            this.getAppTransactions();

        } else if (this.showDetails) {
            this.getVariationDetail()

        }
    }

    setMainPageFilter(filter) {
        const selectedfilter = this.pageMainFilters.filter(
            (item) => filter.id == item.id
        )[0];
        if (!selectedfilter) return;
        this.mainFilterCtrl.setValue(selectedfilter);
    }
    createNewSalesOrder() {
        if (!this.tenantRoleService.canCreateSO()) {
            this.showNoCreatePermissionAlert();
            return;
        }
        else {
            this.roles = this.tenantRoleService.soRolesOptions;
            this.getOderNumber("SO", "Sales Order");
        }
    }

    createNewPurchaseOrder() {
        if (!this.tenantRoleService.canCreatePO()) {
            this.showNoCreatePermissionAlert();
            return;
        }
        else {
            this.roles = this.tenantRoleService.poRolesOptions;
            this.getOderNumber("PO", "Purchase Order");
        }
    }

    getOderNumber(tranType: string, tranName: string) {
        this.showMainSpinner();
        this._appTransactionServiceProxy
            .getNextOrderNumber(tranType)
            .pipe(finalize(() => {
                this.hideMainSpinner()
            }))
            .subscribe((res: any) => {
                this.orderNo = res;
                this.formType = tranType;
                this.modalheaderName = tranName;
                this.fullName =
                    this.appSession.user.name + this.appSession.user.surname;
                this.display = true;
            });
    }
    onSort(event: { field: string; order: number }) {
        this.sortField = event.field;
        this.sortOrder = event.order;
        this.getVariationDetail();  // Trigger data load with new sorting
    }
    getVariationDetail(event?: { page?: number; rows?: number }) {
        this.showMainSpinner();

        // Update pagination if pagination event passed
        if (event) {
            this.page = event.page ?? this.page;
            this.rowsPerPage = event.rows ?? this.rowsPerPage;
        }

        const skipCount = this.page * this.rowsPerPage;
        const filters = this.filterForm.value;

        this._appTransactionServiceProxy
            .getllTransactionVariationsDetail(
                filters.variationCodeFilter,
                filters.mainFilterType?.id == undefined ? undefined : filters.mainFilterType.id == 723 ? 0 : 1,
                filters.search,
                filters.transactionNumberFilter,
                filters.minPrice,
                filters.maxPrice,
                filters.minAmount,
                filters.maxAmount,
                this.sortField ? `${this.sortField} ${this.sortOrder === 1 ? 'ASC' : 'DESC'}` : null,  // Sorting
                skipCount,
                this.rowsPerPage
            )
            .pipe(finalize(() => {
                this.hideMainSpinner();
            }))
            .subscribe(
                (result: any) => {
                    this.variationDetails = result.items;
                    this.totalRecords = result.totalCount;
                },
                (error) => {
                    console.error('API Request Failed:', error);
                    this.loading = false;
                }
            );
    }

    closeModal($event) {
        this.display = false;
        this.reloadPage();
    }


    customFilterCallback(filter: (a) => void, value: any): void {
        filter(value);
    }

    onHideShoppingCartModal($event) {
        if ($event)
            this.getAppTransactions();
    }

    onSearch(event: KeyboardEvent): void {
        event.preventDefault(); // Prevent form submission if inside a form
        event.stopPropagation(); // Prevent triggering other handlers
        this.clearSelection();
        this.getAppTransactions();
        this.getVariationDetail();
    }
    resetSort(event: MouseEvent, field: string) {
        event.stopPropagation();
        if (this.sortField === 'amount' && field == 'amount') {
            this.sortField = null;
            this.sortOrder = null;
            this.isAmountReset = true

        } else if (this.sortField === 'price' && field == 'price') {
            this.sortField = null;
            this.sortOrder = null;
            this.isReset = true

        } else if (this.sortField === 'transactionType' && field == 'transactionType') {
            this.sortField = null;
            this.sortOrder = null;
            this.isTypeReset = true

        }

        this.getVariationDetail()
        if (this.dataDetailTable) {
            this.dataDetailTable.sortField = null;
            this.dataDetailTable.sortOrder = null;
            this.dataDetailTable._sort();
        }
    }

    // ==================================================================
    // insert on spreadsheet
    // ==================================================================
  insertOnSpreadsheet(): void {
    const count = this.selectedCount;

    if (this.loading || this.isExporting || count === 0) {
        return;
    }

    const isHeader = this.showHeader;
    const selectAll = this.allMatchingSelected;
    const expectedTotal = this.matchingCount;
    const excluded = new Set(this.excludedRows);
    const selectedRows = Array.from(this.selectedRows.values());

    const defaultSheetName = isHeader
        ? this.l('Transactions')
        : this.l('TransactionDetails');

    this.spreadsheetDialog.open(defaultSheetName, count, async () => {
        const rows = [...selectedRows];

        if (selectAll) {
            for (let skip = 0; skip < expectedTotal;) {
                const result = await firstValueFrom(
                    isHeader
                        ? this.requestHeaders(skip, this.EXPORT_BATCH_SIZE)
                        : this.requestDetails(skip, this.EXPORT_BATCH_SIZE)
                );

                const page = result.items ?? [];

                if (!page.length || result.totalCount !== expectedTotal) {
                    throw new Error('Transaction results changed. Reapply the selection.');
                }

                rows.push(...page.filter(row => !excluded.has(this.rowKey(row))));
                skip += page.length;
            }
        }

        return rows.map(row => ({
            ...(isHeader ? this.toHeaderRecord(row) : this.toDetailRecord(row)),
            Id: this.rowKey(row)
        }));
    });
}

    private formatDate(value: any): string {
        return value ? moment(value).format('L') : '';
    }

    private typeLabel(isSalesOrder: boolean): string {
        return isSalesOrder ? this.l('SalesOrder') : this.l('PurchaseOrder');
    }

    /** Header tab – same columns, same order as the table */
    private toHeaderRecord(row: any): Record<string, any> {
        return {
            [this.l('SellerName')]: row.sellerCompanyName ?? '',
            [this.l('BuyerName')]: row.buyerCompanyName ?? '',
            [this.l('TransactionType')]: row.entityObjectTypeCode
                ? this.typeLabel(row.entityObjectTypeCode === 'SALESORDER')
                : '',
            [`${this.l('Transaction')}#`]: row.code ?? '',
            [this.l('Status')]: row.entityObjectStatusCode ? this.l(row.entityObjectStatusCode) : '',
            [this.l('DateCreated')]: this.formatDate(row.creationTime),
            [this.l('CompleteDate')]: this.formatDate(row.completeDate),
            [`${this.l('Reference')} #`]: row.reference ?? '',
            [this.l('CreatorTenantName')]: row.creatorTenantName ?? '',
            [this.l('TotalQuantity')]: row.totalQuantity ?? 0,
            [this.l('TotalAmount')]: row.totalAmount ?? 0
        };
    }

    /** Details tab – same columns, same order as the table */
    private toDetailRecord(row: any): Record<string, any> {
        return {
            [this.l('TransactionType')]: this.typeLabel(row.transactionType === 0),
            [`${this.l('Transaction')} #`]: row.transactionNumber ?? '',
            // [this.l('Image')]: row.image ? `${this.attachmentBaseUrl}/${row.image}` : '',
            [this.l('VariationCode')]: row.manufacturerCode ?? '',
            [this.l('Name')]: row.name ?? '',
            [this.l('Qty')]: row.qty ?? 0,
            [this.l('Price')]: row.price ?? 0,
            [this.l('Amount')]: row.amount ?? 0
        };
    }

    private requestHeaders(
        skipCount: number,
        maxResultCount: number
    ): Observable<{ items?: any[]; totalCount: number }> {
        const filters = this.filterForm.value;

        return this._appTransactionServiceProxy.getAll(
            false,
            0,
            undefined,
            filters.search,
            filters.codeFilter,
            undefined,
            filters.mainFilterType?.id,
            filters.minCreateDateFilter,
            filters.maxCreateDateFilter,
            filters.minCompleteDateFilter,
            filters.maxCompleteDateFilter,
            filters.sellerNameFilter,
            undefined,
            filters.buyerNameFilter,
            undefined,
            filters.statusFilter ?? undefined,
            false,
            undefined,
            undefined,
            filters.referenceNumberFilter,
            this.primengTableHelper.getSorting(this.dataTable),
            skipCount,
            maxResultCount
        );
    }

    private requestDetails(
        skipCount: number,
        maxResultCount: number
    ): Observable<{ items?: any[]; totalCount: number }> {
        const filters = this.filterForm.value;
        const typeId = filters.mainFilterType?.id;

        const transactionType = typeId == null
            ? undefined
            : typeId === 723 ? 0 : 1;

        const sorting = this.sortField
            ? `${this.sortField} ${this.sortOrder === 1 ? 'ASC' : 'DESC'}`
            : null;

        return this._appTransactionServiceProxy.getllTransactionVariationsDetail(
            filters.variationCodeFilter,
            transactionType,
            filters.search,
            filters.transactionNumberFilter,
            filters.minPrice,
            filters.maxPrice,
            filters.minAmount,
            filters.maxAmount,
            sorting,
            skipCount,
            maxResultCount
        );
    }


}