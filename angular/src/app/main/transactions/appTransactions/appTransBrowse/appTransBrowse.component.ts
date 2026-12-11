import { ChangeDetectorRef, Component, Injector, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { AppItemsServiceProxy, AppTransactionServiceProxy, SycEntityObjectStatusesServiceProxy, SycEntityObjectTypesServiceProxy } from '@shared/service-proxies/service-proxies';
import { HttpClient } from '@angular/common/http';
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
import {
    ColumnMenuService,
    ContextMenuItem,
    ContextMenuService,
    CriticalPathService,
    DayMarkersService,
    EditService,
    EditSettingsModel,
    TimelineSettingsModel,
    VirtualScrollService,
    ExcelExportService,
    FilterService,
    GanttComponent,
    PdfExportService,
    ReorderService,
    ResizeService,
    RowDDService,
    SelectionService,
    SelectionSettingsModel,
    SortService,
    ToolbarService,
    ToolbarItem
} from '@syncfusion/ej2-angular-gantt';
type RowKey = string | number;
type GanttScale = 'Day' | 'Month' | 'Quarter' | 'Year';
type HeaderViewMode = 'table' | 'cards' | 'gantt';

/** Small built-in pictures for demo tasks, so they load on every server. */
const demoPicture = (svg: string): string =>
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${svg}</svg>`)}`;

const DEMO_PICTURES = {
    box: demoPicture('<rect width="24" height="24" rx="4" fill="#f3e3c7"/>'
        + '<path d="M5 9l7-4 7 4v7l-7 4-7-4z" fill="#c8964f" stroke="#8a5a1e"/>'
        + '<path d="M5 9l7 4 7-4M12 13v7" fill="none" stroke="#8a5a1e"/>'),
    pallet: demoPicture('<rect width="24" height="24" rx="4" fill="#dbe7f7"/>'
        + '<rect x="5" y="6" width="14" height="9" fill="#7b9fd6"/>'
        + '<rect x="4" y="15" width="16" height="2" fill="#8a5a1e"/>'
        + '<rect x="5" y="17" width="2" height="2" fill="#8a5a1e"/><rect x="17" y="17" width="2" height="2" fill="#8a5a1e"/>'),
    shirt: demoPicture('<rect width="24" height="24" rx="4" fill="#efe6f1"/>'
        + '<path d="M9 5l-5 3 2 4 2-1v9h8v-9l2 1 2-4-5-3c-1 2-5 2-6 0z" fill="#6a1b6e"/>')
};

/** Ids used by the demo tasks. */
const DEMO_ORDER_ID = 1000000001;
const DEMO_TNA_ORDER_ID = 1000000010;

interface TransactionGanttSource {
    id: number;
    code?: string | number | null;
    name?: string | null;
    entityObjectStatusCode?: string | null;
    startDate?: unknown;
    completeDate?: unknown;
    availableDate?: unknown;
    buyerCompanyName?: string | null;
    sellerCompanyName?: string | null;
    reference?: string | null;
    thumbnailUrl?: string | null;
    baselineStartDate?: unknown;
    baselineEndDate?: unknown;
}

interface TransactionGanttRow {
    id: number;
    parentId?: number;
    transactionId?: number;
    demo?: boolean;
    editableDemo?: boolean;
    manual?: boolean;
    progress: number;
    duration?: number;
    predecessor?: string;
    thumbnailUrl?: string | null;
    buyer?: string | null;
    seller?: string | null;
    reference?: string | null;
    baselineStartDate?: Date | null;
    baselineEndDate?: Date | null;
    resourceIds?: number[];
    segmentId?: number;
    segments?: { startDate: Date; endDate: Date }[];
    name: string;
    status: string;
    startDate: Date | null;
    endDate: Date | null;
    availableDate: Date | null;
}

interface GanttSavedRow {
    taskData?: { id?: number | string };
    ganttProperties?: { taskId?: number | string; startDate?: Date; endDate?: Date };
}

interface ErpTableDataPage {
    items?: unknown[][];
    Items?: unknown[][];
    totalCount?: number;
    TotalCount?: number;
    nextSkip?: number | null;
    NextSkip?: number | null;
}

// PMPRJDT GetTableData returns record columns in this order; dictionary
// metadata is alphabetical and must not be used as the row index order.
const PMPRJDT_COLUMN = {
    projectType: 0, projectId: 1, style: 2, operationCode: 6, description: 7,
    estimatedDuration: 10, estimatedStart: 15, estimatedFinish: 16,
    actualStart: 17, actualFinish: 18, progress: 11
} as const;

@Component({
    selector: 'appTransBrowse',
    templateUrl: './appTransBrowse.component.html',
    styleUrls: ['./appTransBrowse.component.scss'],
    providers: [
        ToolbarService, SortService, FilterService, ColumnMenuService,
        ResizeService, ReorderService, ExcelExportService, PdfExportService,
        CriticalPathService, DayMarkersService, EditService, VirtualScrollService,
        SelectionService, ContextMenuService, RowDDService
    ],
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

    headerViewMode: HeaderViewMode = 'table';
    readonly headerViews = {
        table: { label: 'Table', icon: 'pi-list' },
        cards: { label: 'Cards', icon: 'pi-th-large' },
        gantt: { label: 'Gantt', icon: 'pi-calendar' }
    };

    ganttRows: TransactionGanttRow[] = [];
    erpPmprjdtRows: unknown[][] = [];
    private erpGanttRows: TransactionGanttRow[] = [];
    erpPmprjdtTotalCount = 0;
    erpPmprjdtNextSkip: number | null = null;
    erpPmprjdtLoading = false;
    private erpPmprjdtLoadSequence = 0;
    private erpPmprjdtPageOffsets = new Map<number, number>([[0, 0]]);
    private apiGanttRows: TransactionGanttRow[] = [];
    private demoGanttRows: TransactionGanttRow[] = [];
    private undoStack: TransactionGanttRow[][] = [];
    private redoStack: TransactionGanttRow[][] = [];
    private nextDemoTaskId = 1000000100;
    showGanttExamples = false;
    showGanttResources = false;
    readonly ganttScales: GanttScale[] = ['Day', 'Month', 'Quarter', 'Year'];
    ganttScale: GanttScale = 'Month';

    readonly ganttTaskFields = {
        id: 'id',
        parentID: 'parentId',
        name: 'name',
        startDate: 'startDate',
        endDate: 'endDate',
        duration: 'duration',
        progress: 'progress',
        dependency: 'predecessor',
        baselineStartDate: 'baselineStartDate',
        baselineEndDate: 'baselineEndDate',
        resourceInfo: 'resourceIds',
        segments: 'segments',
        manual: 'manual'
    };

    readonly ganttResources = [
        { id: 1, name: 'Demo warehouse' },
        { id: 2, name: 'Demo shipping team' },
        { id: 3, name: 'Demo supplier' },
        { id: 4, name: 'Demo buyer' },
        { id: 5, name: 'Demo factory' },
        { id: 6, name: 'Demo QA' }
    ];
    readonly ganttResourceFields = { id: 'id', name: 'name' };
    readonly ganttEditSettings: EditSettingsModel = {
        mode: 'Dialog',
        // EJ2 34.2.8 requires its dialog module during a Resource View save.
        allowEditing: true,
        allowTaskbarEditing: true,
        allowAdding: false,
        allowDeleting: false
    };
    readonly ganttWorkWeek = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    /** Working hours of a day. Bars start at 08:00 and end at 17:00 (see toGanttDate). */
    readonly ganttDayWorkingTime = [{ from: 8, to: 17 }];
    readonly ganttSelectionSettings: SelectionSettingsModel = { mode: 'Row', type: 'Single' };
    /** Right-click menu: only actions that don't change data. */
    readonly ganttContextMenuItems: ContextMenuItem[] = ['AutoFitAll', 'AutoFit', 'SortAscending', 'SortDescending'];
    ganttProjectStart?: Date;
    ganttEventMarkers: { day: Date; label: string }[] = [];
    ganttHolidays: { from: Date; to?: Date; label?: string }[] = [];

    private readonly ganttTimelines: Record<GanttScale, TimelineSettingsModel> = {
        Day: {
            topTier: { unit: 'Month', format: 'MMM yyyy' },
            bottomTier: { unit: 'Day', format: 'dd' },
            timelineUnitSize: 34
        },
        Month: {
            topTier: { unit: 'Year', format: 'yyyy' },
            bottomTier: { unit: 'Month', format: 'MMM' },
            timelineUnitSize: 78
        },
        Quarter: {
            topTier: { unit: 'Year', format: 'yyyy' },
            bottomTier: {
                unit: 'Month', count: 3,
                formatter: (day: Date) => `Q${Math.floor(day.getMonth() / 3) + 1}`
            },
            timelineUnitSize: 105
        },
        Year: {
            topTier: { unit: 'None' },
            bottomTier: { unit: 'Year', format: 'yyyy' },
            timelineUnitSize: 190
        }
    };
    ganttTimeline = this.ganttTimelines[this.ganttScale];

    transactionPdfUrls = new Map<RowKey, string>();
    transactionPdfPreviews = new Map<string, string | null>();
    private pdfPreviewSubscription?: Subscription;

    private readonly selectedRows = new Map<RowKey, any>();

    private readonly excludedRows = new Set<RowKey>();

    allMatchingSelected = false;
    isExporting = false;
    private readonly EXPORT_BATCH_SIZE = 100;

    readonly transactionGanttToolbar: ToolbarItem[] = [
        'Search', 'ExpandAll', 'CollapseAll', 'PrevTimeSpan', 'NextTimeSpan',
        'ZoomIn', 'ZoomOut', 'ZoomToFit',
        'ExcelExport', 'CsvExport', 'PdfExport'
    ];




    constructor(
        injector: Injector,
        private _appTransactionServiceProxy: AppTransactionServiceProxy,
        private _formBuilder: FormBuilder,
        private _sycEntityObjectTypesServiceProxy: SycEntityObjectTypesServiceProxy,
        private _sycEntityObjectStatusesAppService: SycEntityObjectStatusesServiceProxy,
        private cdr: ChangeDetectorRef,
        private appItemsService: AppItemsServiceProxy,
        private http: HttpClient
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
    onTransactionGanttToolbarClick(
    event: { item: { id?: string } },
    gantt: GanttComponent
): void {
    switch (event.item.id) {
        case 'transactionGantt_excelexport':
            gantt.excelExport();
            break;
        case 'transactionGantt_csvexport':
            gantt.csvExport();
            break;
        case 'transactionGantt_pdfexport':
            gantt.pdfExport({ fileName: 'Transaction-schedule.pdf', pageOrientation: 'Landscape' });
            break;
    }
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

        if (this.headerViewMode === 'gantt') {
            const logicalFirst = pageSizeChanged ? 0 : event.first;
            const erpSkip = this.erpPmprjdtPageOffsets.get(logicalFirst) ?? logicalFirst;
            this.loadErpPmprjdtPage(erpSkip, [], logicalFirst);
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
            if (this.headerViewMode === 'gantt') {
                this.setGanttPage(result.items ?? []);
            }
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

    private toGanttRow(record: TransactionGanttSource): TransactionGanttRow {
        const startDate = this.toGanttDate(record.startDate);
        const endDate = this.toGanttDate(record.completeDate, true);

        return {
            id: record.id,
            transactionId: record.id,
            manual: true,
            name: record.name?.trim() || `#${record.code ?? record.id}`,
            status: record.entityObjectStatusCode?.trim().toUpperCase() ?? '',
            progress: this.getGanttProgress(record.entityObjectStatusCode),
            buyer: record.buyerCompanyName,
            seller: record.sellerCompanyName,
            reference: record.reference,
            thumbnailUrl: record.thumbnailUrl,
            baselineStartDate: this.toGanttDate(record.baselineStartDate),
            baselineEndDate: this.toGanttDate(record.baselineEndDate, true),
            startDate,
            endDate: startDate && endDate && endDate < startDate ? null : endDate,
            availableDate: this.toGanttDate(record.availableDate)
        };
    }

    private toGanttDate(value: unknown, endOfWorkday = false): Date | null {
        // Keep the calendar day in the payload for the day-level timeline.
        const isoDay = typeof value === 'string'
            ? value.trim().slice(0, 10)
            : moment.isMoment(value) || value instanceof Date
                ? moment(value).format('YYYY-MM-DD')
                : '';
        const date = moment(isoDay, 'YYYY-MM-DD', true);
        if (!date.isValid() || date.year() <= 1 || date.format('YYYY-MM-DD') === '1900-01-01') {
            return null;
        }

        return date.hour(endOfWorkday ? 17 : 8).toDate();
    }

    openGanttTransaction(id: number): void {
        this.onSelectionChange(this.currentRows.find(record => record.id === id));
    }

    private getGanttProgress(status?: string | null): number {
        switch (status?.trim().toUpperCase()) {
            case 'OPEN': return 100;
            case 'DRAFT': return 50;
            case 'CANCELLED':
            case 'CANCELED':
            default: return 0;
        }
    }

    setGanttScale(scale: GanttScale): void {
        this.ganttScale = scale;
        this.ganttTimeline = this.ganttTimelines[scale];
    }

    setGanttExamples(visible: boolean): void {
        this.showGanttExamples = visible;
        if (!visible) {
            this.showGanttResources = false;
        }
        this.refreshGanttRows();
    }

    private setGanttPage(records: TransactionGanttSource[]): void {
        this.apiGanttRows = records.flatMap(record => {
            const order = this.toGanttRow(record);
            if (!order.availableDate) {
                return [order];
            }

            return [order, {
                id: -order.id - 1000000,
                parentId: order.id,
                name: this.l('AvailableDate'),
                status: order.status,
                progress: order.progress,
                startDate: order.availableDate,
                endDate: null,
                duration: 0,
                manual: true,
                availableDate: null
            }];
        });

        if (!this.demoGanttRows.length) {
            const dates = this.apiGanttRows.flatMap(row => row.startDate ? [row.startDate] : []);
            const anchor = dates.reduce((first, date) => date < first ? date : first,
                dates[0] ?? new Date(2026, 0, 1));
            this.demoGanttRows = this.buildGanttExamples(anchor);
        }
        this.refreshGanttRows();
    }

    private buildGanttExamples(anchor: Date): TransactionGanttRow[] {
        const start = (offset: number) => moment(anchor).startOf('day').add(offset, 'days').hour(8).toDate();
        const end = (offset: number) => moment(start(offset)).hour(17).toDate();
        return [
            {
                id: DEMO_ORDER_ID, name: 'Demo: Fulfillment plan', status: 'DRAFT', progress: 50,
                startDate: start(0), endDate: end(48), availableDate: null, demo: true
            },
            {
                id: 1000000002, parentId: DEMO_ORDER_ID, name: 'Demo: Allocate inventory', status: 'DRAFT', progress: 50,
                startDate: start(0), endDate: end(12), availableDate: null, demo: true,
                resourceIds: [1],
                thumbnailUrl: 'https://app-testing.siiwii.net:4001/attachments/-1/3511822d-e3f7-4077-113f-c098724fc015.jpg',
                buyer: 'Demo retailer', seller: 'Demo supplier', reference: 'DEMO-001'
            },
            {
                id: 1000000003, parentId: DEMO_ORDER_ID, name: 'Demo: Pack in two batches', status: 'DRAFT', progress: 50,
                startDate: start(15), endDate: end(48), availableDate: null, demo: true,
                predecessor: '1000000002FS', resourceIds: [1, 2],
                thumbnailUrl: 'https://app-testing.siiwii.net:4001/attachments/-1/3511822d-e3f7-4077-113f-c098724fc015.jpg',
                baselineStartDate: start(15), baselineEndDate: end(39),
                segments: [
                    { startDate: start(15), endDate: end(24) },
                    { startDate: start(33), endDate: end(48) }
                ]
            },
            {
                id: 1000000004, name: 'Demo: Draft order', status: 'DRAFT', progress: 50,
                startDate: start(8), endDate: end(35), availableDate: null, demo: true,
                editableDemo: true, resourceIds: [2]
            },
            {
                id: 1000000005, name: 'Demo: Cancelled order', status: 'CANCELLED', progress: 0,
                startDate: start(25), endDate: end(55), availableDate: null, demo: true
            },
            {
                id: 1000000006, name: 'Demo: Open order', status: 'OPEN', progress: 100,
                startDate: start(4), endDate: end(19), availableDate: null, demo: true
            },
            ...this.buildTimeAndActionExample(start, end)
        ];
    }

    /**
     * Time & Action demo: one order with its stages, approvals, original plan (baseline),
     * owners (resources) and ship date. Stages are linked, so a late stage pushes the next ones.
     */
    private buildTimeAndActionExample(
        start: (offset: number) => Date,
        end: (offset: number) => Date
    ): TransactionGanttRow[] {
        const parentId = DEMO_TNA_ORDER_ID;
        const stage = (
            id: number, name: string, from: number, to: number, progress: number,
            resourceId: number, predecessor?: string, planFrom = from, planTo = to
        ): TransactionGanttRow => ({
            id, parentId, name, status: 'DRAFT', progress, demo: true, availableDate: null,
            startDate: start(from), endDate: end(to), predecessor, resourceIds: [resourceId],
            baselineStartDate: start(planFrom), baselineEndDate: end(planTo)
        });
        const approval = (
            id: number, name: string, day: number, resourceId: number, predecessor: string
        ): TransactionGanttRow => ({
            id, parentId, name, status: 'DRAFT', progress: 0, demo: true, availableDate: null,
            startDate: start(day), endDate: null, duration: 0, predecessor, resourceIds: [resourceId]
        });

        return [
            {
                id: parentId, name: 'Demo: T&A – PO 1001 · Style 5521', status: 'DRAFT', progress: 45,
                startDate: start(0), endDate: end(40), availableDate: null, demo: true,
                thumbnailUrl: DEMO_PICTURES.shirt
            },
            stage(1000000011, 'Fabric booking', 0, 4, 100, 3),
            approval(1000000012, 'Lab dip approval', 7, 4, '1000000011FS'),
            stage(1000000013, 'Sampling', 8, 16, 100, 3, '1000000012FS', 7, 13),
            approval(1000000014, 'PP sample approval', 17, 4, '1000000013FS'),
            stage(1000000015, 'Bulk production', 18, 32, 35, 5, '1000000014FS', 15, 29),
            stage(1000000016, 'Final inspection', 33, 35, 0, 6, '1000000015FS', 30, 32),
            approval(1000000017, 'Ex-factory', 36, 5, '1000000016FS')
        ];
    }

    /** The demo ship date, shown as a dashed line while demo tasks are on. */
    private get demoShipDate(): Date | undefined {
        return this.demoGanttRows.find(row => row.id === 1000000017)?.startDate ?? undefined;
    }

    private refreshGanttRows(): void {
        const sourceRows = this.headerViewMode === 'gantt' ? this.erpGanttRows : this.apiGanttRows;
        const rows = this.showGanttExamples ? [...sourceRows, ...this.demoGanttRows] : sourceRows;
        // Quarter cells start at January, even if the first task starts midyear.
        const dates = rows.flatMap(row => [row.startDate, row.endDate])
            .filter((date): date is Date => date instanceof Date);
        this.ganttProjectStart = dates.length
            ? new Date(Math.min(...dates.map(date => date.getFullYear())), 0, 1)
            : undefined;
        const shipDate = this.showGanttExamples ? this.demoShipDate : undefined;
        // this.ganttEventMarkers = shipDate ? [{ day: shipDate, label: 'Demo: Ship date' }] : [];

        // Holidays are non-working days. Load the company calendar here when it is available.
        const demoStart = this.demoGanttRows.find(row => row.id === DEMO_ORDER_ID)?.startDate;
        this.ganttHolidays = this.showGanttExamples && demoStart
            ? [{ from: this.nextWorkday(moment(demoStart).add(21, 'days')), label: 'Demo holiday' }]
            : [];
        this.ganttRows = rows.map(row => ({
            ...row,
            startDate: row.startDate ? new Date(row.startDate.getTime()) : null,
            endDate: row.endDate ? new Date(row.endDate.getTime()) : null,
            resourceIds: row.resourceIds?.slice(),
            segments: row.segments?.map(segment => ({ ...segment }))
        }));
    }

    private commitGanttExamples(rows: TransactionGanttRow[]): void {
        this.undoStack.push(this.demoGanttRows);
        this.redoStack = [];
        this.demoGanttRows = rows;
        this.refreshGanttRows();
    }

    get canUndoGanttDemo(): boolean { return this.undoStack.length > 0; }
    get canRedoGanttDemo(): boolean { return this.redoStack.length > 0; }

    undoGanttDemo(): void {
        const previous = this.undoStack.pop();
        if (!previous) return;
        this.redoStack.push(this.demoGanttRows);
        this.demoGanttRows = previous;
        this.refreshGanttRows();
    }

    redoGanttDemo(): void {
        const next = this.redoStack.pop();
        if (!next) return;
        this.undoStack.push(this.demoGanttRows);
        this.demoGanttRows = next;
        this.refreshGanttRows();
    }

    addGanttExample(): void {
        const anchor = this.ganttProjectStart ?? new Date(2026, 0, 1);
        this.commitGanttExamples([...this.demoGanttRows, {
            id: this.nextDemoTaskId++, name: 'Demo: New draft task',
            status: 'DRAFT', progress: 50, startDate: moment(anchor).add(7, 'days').hour(8).toDate(),
            endDate: moment(anchor).add(11, 'days').hour(17).toDate(),
            availableDate: null, demo: true, editableDemo: true, resourceIds: [2]
        }]);
    }

    renameGanttExample(id: number, name: string): void {
        const title = name.trim();
        const task = this.demoGanttRows.find(row => row.id === id && row.editableDemo);
        if (!task || !title || task.name === title) return;
        this.commitGanttExamples(this.demoGanttRows.map(row => row === task ? { ...row, name: title } : row));
    }

    reparentGanttExample(id: number): void {
        const task = this.demoGanttRows.find(row => row.id === id && row.editableDemo);
        if (!task) return;
        this.commitGanttExamples(this.demoGanttRows.map(row => row === task
            ? { ...row, parentId: row.parentId == null ? DEMO_ORDER_ID : undefined }
            : row));
    }

    deleteGanttExample(id: number): void {
        if (!this.demoGanttRows.some(row => row.id === id && row.editableDemo)) return;
        this.commitGanttExamples(this.demoGanttRows.filter(row => row.id !== id));
    }

    private nextWorkday(day: moment.Moment): Date {
        const date = day.clone().startOf('day');
        while (date.isoWeekday() > 5) {
            date.add(1, 'day');
        }
        return date.toDate();
    }

    private isEditableDemo(id?: number): boolean {
        return id != null && this.demoGanttRows.some(row => row.id === id && row.editableDemo);
    }

    private getDraggedTaskId(data: unknown): number | undefined {
        const record = Array.isArray(data) ? data[0] : data;
        return this.getGanttTaskId(record as GanttSavedRow);
    }

    /** Row drag and drop: only editable demo tasks can be picked up. */
    onGanttRowDragStartHelper(event: { data?: unknown; cancel?: boolean }): void {
        event.cancel = this.showGanttResources || !this.isEditableDemo(this.getDraggedTaskId(event.data));
    }

    /**
     * Row drop: move an editable demo task above, below or into a demo order.
     * The drop is applied to the demo data (so Undo / Redo work) instead of inside the chart.
     */
    onGanttRowDrop(
        event: { data?: unknown; dropIndex?: number; dropPosition?: string; cancel?: boolean },
        gantt: GanttComponent
    ): void {
        event.cancel = true;

        const taskId = this.getDraggedTaskId(event.data);
        const target = gantt.flatData?.[event.dropIndex ?? -1] as unknown as GanttSavedRow | undefined;
        const targetId = this.getGanttTaskId(target);
        const task = this.demoGanttRows.find(row => row.id === taskId);
        const targetRow = this.demoGanttRows.find(row => row.id === targetId);

        if (!task?.editableDemo || !targetRow || targetRow === task) {
            return;
        }

        let parentId: number | undefined;
        if (event.dropPosition === 'middleSegment') {
            // Only the demo orders can hold child tasks.
            if (targetRow.id !== DEMO_ORDER_ID && targetRow.id !== DEMO_TNA_ORDER_ID) {
                return;
            }
            parentId = targetRow.id;
        } else {
            parentId = targetRow.parentId;
        }

        const rows = this.demoGanttRows.filter(row => row !== task);
        const targetIndex = rows.indexOf(targetRow);
        const insertAt = event.dropPosition === 'topSegment' ? targetIndex : targetIndex + 1;
        rows.splice(insertAt, 0, { ...task, parentId });
        this.commitGanttExamples(rows);
    }

    onGanttActionBegin(event: { requestType?: string; cancel?: boolean }): void {
        if (event.requestType === 'beforeOpenEditDialog') {
            event.cancel = true;
        }
    }

    onGanttTaskbarEditing(
        event: { data?: GanttSavedRow; taskBarEditAction?: string; cancel?: boolean },
        gantt: GanttComponent
    ): void {
        const dateActions = ['ChildDrag', 'LeftResizing', 'RightResizing'];
        const taskId = this.getGanttTaskId(event.data);
        event.cancel = gantt.viewType !== 'ProjectView' || this.showGanttResources
            || !this.demoGanttRows.some(row => row.id === taskId && row.editableDemo)
            || !dateActions.includes(event.taskBarEditAction ?? '');
    }

    private getGanttTaskId(row?: GanttSavedRow): number | undefined {
        const id = row?.ganttProperties?.taskId ?? row?.taskData?.id;
        const taskId = Number(id);
        return Number.isSafeInteger(taskId) ? taskId : undefined;
    }

    onGanttActionComplete(event: {
        requestType?: string;
        data?: GanttSavedRow | GanttSavedRow[];
    }): void {
        if (event.requestType !== 'save') {
            return;
        }

        const savedRows = Array.isArray(event.data) ? event.data : event.data ? [event.data] : [];
        let didChange = false;
        const nextRows = this.demoGanttRows.map(task => {
            if (!task.editableDemo) {
                return task;
            }

            const saved = savedRows.find(row => this.getGanttTaskId(row) === task.id);
            const startDate = saved?.ganttProperties?.startDate;
            const endDate = saved?.ganttProperties?.endDate;
            if (!startDate || !endDate
                || (task.startDate?.getTime() === startDate.getTime()
                    && task.endDate?.getTime() === endDate.getTime())) {
                return task;
            }

            didChange = true;
            return { ...task, startDate: new Date(startDate.getTime()), endDate: new Date(endDate.getTime()) };
        });

        if (didChange) {
            // Syncfusion has already updated the displayed bars.
            this.undoStack.push(this.demoGanttRows);
            this.redoStack = [];
            this.demoGanttRows = nextRows;
        }
    }

    setHeaderViewMode(mode: HeaderViewMode): void {
        if (this.headerViewMode === mode) {
            return;
        }

        this.headerViewMode = mode;
        this.ganttRows = [];
        if (mode === 'gantt') {
            this.headerFirst = 0;
            this.tablePageSize = 10;
            this.erpPmprjdtPageOffsets = new Map<number, number>([[0, 0]]);
            this.loadErpPmprjdtPage(0);
        }
        this.getAppTransactions();
    }

    private mapErpPmprjdtRows(rows: unknown[][]): TransactionGanttRow[] {
        const projects = new Map<string, { parent: TransactionGanttRow; activities: TransactionGanttRow[] }>();
        let nextId = 1;
        const column = PMPRJDT_COLUMN;

        for (const row of rows) {
            if (!Array.isArray(row) || row.length <= column.actualFinish) {
                continue;
            }
            const text = (index: number): string =>
                typeof row[index] === 'string' ? (row[index] as string).trim() : '';
            const number = (index: number): number => {
                const value = row[index];
                const parsed = typeof value === 'number'
                    || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
                return Number.isFinite(parsed) ? parsed : NaN;
            };
            const projectType = text(column.projectType);
            const projectId = text(column.projectId);
            const rawStyle = text(column.style);
            const style = rawStyle && !/^\*+$/.test(rawStyle) ? rawStyle : '';
            const operationCode = text(column.operationCode);
            const description = text(column.description);
            if (!projectId || !operationCode) {
                continue;
            }

            const key = [projectType, projectId, style].join('|');
            let project = projects.get(key);
            if (!project) {
                const styleLabel = style ? ' / Style ' + style : '';
                const typeLabel = projectType ? ' · Type ' + projectType : '';
                project = {
                    parent: {
                        id: nextId++,
                        name: 'Project ' + projectId + styleLabel + typeLabel,
                        status: projectType || 'Project',
                        progress: 0,
                        startDate: null,
                        endDate: null,
                        availableDate: null
                    },
                    activities: []
                };
                projects.set(key, project);
            }

            const estimatedStart = this.toGanttDate(row[column.estimatedStart]);
            const estimatedFinish = this.toGanttDate(row[column.estimatedFinish], true);
            const actualStart = this.toGanttDate(row[column.actualStart]);
            const actualFinish = this.toGanttDate(row[column.actualFinish], true);
            const estimatedRangeIsValid = !!estimatedStart && !!estimatedFinish && estimatedStart <= estimatedFinish;
            const startDate = estimatedRangeIsValid ? estimatedStart : actualStart ?? estimatedStart;
            const finish = estimatedRangeIsValid ? estimatedFinish : actualFinish ?? estimatedFinish;
            const endDate = startDate && finish && finish < startDate ? null : finish;
            const estimatedDuration = number(column.estimatedDuration);
            const rawProgress = number(column.progress);
            const progress = Number.isFinite(rawProgress) ? Math.max(0, Math.min(100, rawProgress)) : 0;
            const isMilestone = estimatedDuration === 0 && !!startDate && !!endDate
                && startDate.toDateString() === endDate.toDateString();
            project.activities.push({
                id: nextId++,
                parentId: project.parent.id,
                name: operationCode + (description ? ' · ' + description : ''),
                status: progress >= 100 ? 'Complete' : 'Planned',
                progress,
                startDate,
                endDate: isMilestone ? startDate : endDate,
                duration: isMilestone ? 0
                    : Number.isFinite(estimatedDuration) && estimatedDuration > 0 ? estimatedDuration : undefined,
                availableDate: null
            });
        }

        return Array.from(projects.values()).flatMap(project => {
            const starts = project.activities.map(activity => activity.startDate)
                .filter((date): date is Date => date instanceof Date);
            const ends = project.activities.map(activity => activity.endDate)
                .filter((date): date is Date => date instanceof Date);
            project.parent.startDate = starts.length
                ? new Date(Math.min(...starts.map(date => date.getTime()))) : null;
            project.parent.endDate = ends.length
                ? new Date(Math.max(...ends.map(date => date.getTime()))) : null;
            project.parent.progress = project.activities.length
                ? Math.round(project.activities.reduce((sum, activity) => sum + activity.progress, 0)
                    / project.activities.length) : 0;
            return [project.parent, ...project.activities];
        });
    }

    private loadErpPmprjdtPage(
        skipCount: number,
        collectedRows: unknown[][] = [],
        logicalFirst = skipCount,
        loadSequence = ++this.erpPmprjdtLoadSequence
    ): void {
        const url = `${AppConsts.remoteServiceBaseUrl}/api/services/app/ErpDictionaryTable/GetPmprjdtPage`;
        this.erpPmprjdtLoading = true;

        this.http.get<ErpTableDataPage | { result?: ErpTableDataPage }>(url, {
            params: { skipCount: String(skipCount) }
        }).subscribe({
            next: response => {
                if (loadSequence !== this.erpPmprjdtLoadSequence) {
                    return;
                }
                const page = (response as { result?: ErpTableDataPage }).result ?? response as ErpTableDataPage;
                const pageRows = page.items ?? page.Items ?? [];
                const totalCount = page.totalCount ?? page.TotalCount ?? collectedRows.length + pageRows.length;
                const nextSkip = page.nextSkip ?? page.NextSkip ?? null;
                const allRows = [...collectedRows, ...pageRows];
                if (allRows.length < 10 && pageRows.length > 0 && nextSkip !== null
                    && nextSkip > skipCount && nextSkip < totalCount) {
                    this.loadErpPmprjdtPage(nextSkip, allRows, logicalFirst, loadSequence);
                    return;
                }

                this.erpPmprjdtRows = allRows;
                this.erpGanttRows = this.mapErpPmprjdtRows(allRows);
                this.erpPmprjdtTotalCount = totalCount;
                this.erpPmprjdtNextSkip = nextSkip;
                this.erpPmprjdtLoading = false;
                this.headerFirst = logicalFirst;
                if (nextSkip !== null) {
                    this.erpPmprjdtPageOffsets.set(logicalFirst + 10, nextSkip);
                } else {
                    this.erpPmprjdtPageOffsets.delete(logicalFirst + 10);
                }
                this.refreshGanttRows();
            },
            error: () => {
                if (loadSequence !== this.erpPmprjdtLoadSequence) {
                    return;
                }
                this.erpPmprjdtRows = [];
                this.erpGanttRows = [];
                this.erpPmprjdtTotalCount = 0;
                this.erpPmprjdtNextSkip = null;
                this.erpPmprjdtLoading = false;
                this.refreshGanttRows();
                this.notify.error('Could not load ERP project details.');
            }
        });
    }

    ngOnDestroy(): void {
        this.pdfPreviewSubscription?.unsubscribe();
    }

    private getTransactionPdfUrl(record: {
        orderConfirmationFileUrl?: string | null;
    }): string | undefined {
        const url = record.orderConfirmationFileUrl?.trim();

        if (!url) {
            return undefined;
        }

        if (/^https?:\/\//i.test(url)) {
            return url;
        }

        const path = url.replace(/^\/+/, '');

        if (path.startsWith('assets/')) {
            return new URL(path, document.baseURI).href;
        }

        const baseUrl = (AppConsts.attachmentBaseUrl || '').replace(/\/+$/, '');
        return `${baseUrl}/${path}`;
    }

    private loadTransactionPdfPreviews(): void {
        this.pdfPreviewSubscription?.unsubscribe();
        this.transactionPdfUrls.clear();
        this.transactionPdfPreviews.clear();

        if (!this.showHeader || this.headerViewMode !== 'cards') {
            return;
        }

        for (const record of this.currentRows) {
            const url = this.getTransactionPdfUrl(record);
            if (url) {
                this.transactionPdfUrls.set(record.id, url);
            }
        }

        pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';

        this.pdfPreviewSubscription = from(new Set(this.transactionPdfUrls.values())).pipe(
            mergeMap(url => this.appItemsService.getFile64FromUrl(url).pipe(
                mergeMap(base64 => this.renderTransactionPdfPreview(base64)),
                catchError(() => of(null)),
                map(preview => ({ url, preview }))
            ), 3)
        ).subscribe(({ url, preview }) => {
            this.transactionPdfPreviews.set(url, preview);
        });
    }

    private async renderTransactionPdfPreview(response: string): Promise<string> {
        const binary = atob(response.slice(response.indexOf(',') + 1).replace(/\s/g, ''));
        const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
        const loadingTask = pdfjsLib.getDocument({ data: bytes, isEvalSupported: false });

        try {
            const pdf = await loadingTask.promise;
            const page = await pdf.getPage(1);
            const original = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: 420 / Math.max(original.width, original.height) });
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);

            const canvasContext = canvas.getContext('2d');
            if (!canvasContext) {
                throw new Error('Canvas context unavailable');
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
