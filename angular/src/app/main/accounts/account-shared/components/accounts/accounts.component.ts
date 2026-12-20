import {
    Component,
    EventEmitter,
    Injector,
    ViewChild,
    OnInit,
    Input,
    Output,
    OnChanges,
    SimpleChanges,
} from "@angular/core";
import {
    AccountsServiceProxy,
    MarketplaceAccountsServiceProxy,
    AccountDto,
    GetAccountForViewDto,
    EmailingTemplateServiceProxy,
    AppTransactionServiceProxy,
} from "@shared/service-proxies/service-proxies";
import { AbpSessionService } from "abp-ng2-module";
import { AppComponentBase } from "@shared/common/app-component-base";
import { appModuleAnimation } from "@shared/animations/routerTransition";
import { Table } from "primeng/table";
import { Paginator } from "primeng/paginator";
import { LazyLoadEvent, SelectItem } from "primeng/api";
import * as _ from "lodash";
import { SendMailModalComponent } from "@app/shared/common/Mail/sendMail-modal.component";
import { concatMap, debounceTime, finalize, map, toArray } from "rxjs/operators";
import { MainImportComponent } from "../../../../../../shared/components/import-steps/components/mainImport.component";
import { AccountMainFilterEnum } from "../../models/accounts-main-filter.enum";
import { AbstractControl, FormBuilder, FormGroup } from "@angular/forms";
import { AppConsts } from "@shared/AppConsts";
import { forkJoin, from, Observable, firstValueFrom } from "rxjs";
import { ImportTypes } from "@shared/components/import-steps/models/ImportTypes";
import { AccountsImport } from "@shared/components/import-steps/services/accountsImport.service";
import { ImportStepInfo } from "@shared/components/import-steps/models/ImportStepInfo";
import { MainImportService } from "@shared/components/import-steps/services/mainImport.service";
import { ActivatedRoute, Router } from '@angular/router';
import { AccountsBrowseState, AccountsViewMode } from "../../models/imageobject";
import { TemporarySpreadsheetService } from "@app/main/dashboard/services/temporary-spreadsheet.service";
import { InsertInSpreadsheetDialogComponent } from "@app/main/dashboard/components/insert-in-spreadsheet-dialog/insert-in-spreadsheet-dialog.component";


@Component({
    selector: "app-accounts",
    providers: [MarketplaceAccountsServiceProxy],
    templateUrl: "./accounts.component.html",
    styleUrls: ["./accounts.component.scss"],
    animations: [appModuleAnimation()],
})
export class AccountsComponent
    extends AppComponentBase
    implements OnInit, OnChanges {

    @Input() defaultMainFilter: AccountMainFilterEnum;
    @Input() showMainFiltersOptions;
    @Input() showAddButton;
    @Input() pageMainFilters: SelectItem[] = [];
    @Input() fromMarketplace;
    @Input() accountType: string;

    @Output() insertToSpreadsheet = new EventEmitter<{
        accounts: GetAccountForViewDto[];
        rows: any[][];
    }>();

    @ViewChild('spreadsheetDialog') spreadsheetDialog: InsertInSpreadsheetDialogComponent;
    @ViewChild("sendMailModal", { static: true }) sendMailModal: SendMailModalComponent;
    @ViewChild("dataTable", { static: true }) dataTable: Table;
    @ViewChild("paginator", { static: true }) paginator: Paginator;
    @ViewChild("ImportAccountsModal", { static: true })
    ImportAccountsModal: MainImportComponent;

    mailHeader: string;
    mailsubject: string;
    mailbody: string;
    filterForm: FormGroup;
    isHost: boolean;

    viewMode: AccountsViewMode = 'list';

    readonly viewModes: { value: AccountsViewMode; icon: string; label: string }[] = [
        { value: 'cards', icon: 'fas fa-th-large', label: 'Cards' },
        { value: 'list', icon: 'fas fa-bars', label: 'List' },
        { value: 'table', icon: 'fas fa-table', label: 'Table' },
    ];

    /** kept because <app-account-card> still receives a boolean */
    get cardsViewMode(): boolean {
        return this.viewMode === 'cards';
    }

    get selectedViewMode(): { value: AccountsViewMode; icon: string; label: string } {
    return this.viewModes.find(mode => mode.value === this.viewMode) ?? {
        value: 'list',
        icon: 'fas fa-bars',
        label: 'ListView'
    };
}

get canSelectAccounts(): boolean {
    return !this.fromMarketplace;
}

get availableViewModes() {
    return this.canSelectAccounts
        ? this.viewModes
        : this.viewModes.filter(mode => mode.value !== 'table');
}


    private selectedMap = new Map<number, GetAccountForViewDto>();

    private excludedIds = new Set<number>();
    allRecordsSelected = false;
    isExporting = false;

    private readonly EXPORT_CHUNK_SIZE = 200;

    showConfirm: boolean = false;
    selectedItemId: number;
    selectedIndex: number;

    _entityTypeFullName = "onetouch.AppItems.AppItem";
    entityHistoryEnabled = false;

    accounts: GetAccountForViewDto[] = [];
    sortingOptions: SelectItem[];
    filterVisible = false; // To toggle the filter visibility
    filterVisiblelg = false; // To toggle the filter visibility
    active: boolean = false;
    loading: boolean = false;
    currentLang: string;
    isArabic: boolean;
    isAuthenticated: boolean = false;
    loginTenaneSsin: string;
    attachmentBaseUrl: string = AppConsts.attachmentBaseUrl;

    constructor(
        injector: Injector,
        private _accountsServiceProxy: AccountsServiceProxy,
        private _marketplaceAccountsServiceProxy: MarketplaceAccountsServiceProxy,
        private _importService: MainImportService,
        private _abpSessionService: AbpSessionService,
        private _formBuilder: FormBuilder,
        private _emailingTemplateAppService: EmailingTemplateServiceProxy,
        private AppTransactionServiceProxy: AppTransactionServiceProxy,
        private router: Router,
        private route: ActivatedRoute,
            private temporarySpreadsheetService: TemporarySpreadsheetService
    ) {
        super(injector);
        this.overridePrimeTableSetting();
    }

    ngOnInit(): void {
        this.isAuthenticated = !!this.appSession?.user;
        this.isHost = !this._abpSessionService.tenantId;

        this.currentLang = abp.utils.getCookieValue('Abp.Localization.CultureName');
        this.isArabic = this.currentLang === 'ar' || this.currentLang === 'ar-EG';

        this.defineSortingOptions();
        this.initFilterForm();

        this.applyFiltersOnChange();

        this.getUserPreferenceForListView();
        const savedState = this.restoreBrowseState();
        if (!this.canSelectAccounts && this.viewMode === 'table') {
    this.viewMode = 'list';
}
        const hasUrlFilters = Object.keys(this.route.snapshot.queryParams).length > 0;
        if (hasUrlFilters) {
            this.loadFiltersFromUrl();
        }

        const rows = savedState?.rows || this.primengTableHelper.defaultRecordsCountPerPage;
        const first = savedState?.first ?? 0;

        this.paginatorFirst = first;

        if (this.paginator) {
            this.paginator.rows = rows;
            this.paginator.first = first;
        }

        this.getAccounts({ first, rows });

        this.getLoginAccountDataForView();
    }

    ngOnChanges(changes: SimpleChanges) {
        if (changes?.defaultMainFilter?.firstChange) {
            this.initFilterForm();
            this.setMainPageFilter(this.defaultMainFilter);
        }
    }

    private loadFiltersFromUrl(): void {
        const params = this.route.snapshot.queryParamMap;

        const accountType = params.get('accountType');

        this.filterForm.patchValue(
            {
                search: params.get('search') || null,
                accountTypes: accountType ? Number(accountType) : null,
                city: params.get('city') || null,
                postalCode: params.get('postalCode') || null,
                state: params.get('state') || null,
                countries: this.parseNumberArray(params.get('countries')),
                currencies: this.parseNumberArray(params.get('currencies')),
                statuses: this.parseNumberArray(params.get('statuses')),
                languages: this.parseNumberArray(params.get('languages')),
                categories: this.parseNumberArray(params.get('categories')),
                classifications: this.parseNumberArray(params.get('classifications')),
            },
            { emitEvent: false }
        );
    }

    private parseNumberArray(value: string | null): number[] {
        if (!value) {
            return [];
        }

        return value
            .split(',')
            .map(x => Number(x))
            .filter(x => !isNaN(x));
    }

    private updateFiltersInUrl(filters: any): void {
        const queryParams: any = {
            search: filters.search || null,
            accountType: filters.accountTypes ?? null,
            city: filters.city || null,
            postalCode: filters.postalCode || null,
            state: filters.state || null,
            countries: this.serializeFilterArray(filters.countries),
            currencies: this.serializeFilterArray(filters.currencies),
            statuses: this.serializeFilterArray(filters.statuses),
            languages: this.serializeFilterArray(filters.languages),
            categories: this.serializeTreeFilter(filters.categories, 'category'),
            classifications: this.serializeTreeFilter(filters.classifications, 'classification'),
        };

        this.router.navigate([], {
            relativeTo: this.route,
            queryParams,
            queryParamsHandling: 'merge',
            replaceUrl: true
        });
    }

    private serializeFilterArray(value: any[]): string | null {
        if (!Array.isArray(value) || value.length === 0) {
            return null;
        }

        return value
            .map(x => (typeof x === 'number' || typeof x === 'string') ? x : (x?.value ?? x?.id))
            .filter(x => x !== null && x !== undefined)
            .join(',');
    }

    private serializeTreeFilter(value: any[], type: 'category' | 'classification'): string | null {
        if (!Array.isArray(value) || value.length === 0) {
            return null;
        }

        const ids = value
            .map(item => {
                // Already restored as ID
                if (typeof item === 'number' || typeof item === 'string') {
                    return item;
                }

                return type === 'category'
                    ? item?.data?.sycEntityObjectCategory?.id
                    : item?.data?.sycEntityObjectClassification?.id;
            })
            .filter(id => id !== null && id !== undefined);

        return ids.length ? ids.join(',') : null;
    }

    // ==================================================================
    // form / toolbar
    // ==================================================================
    get mainFilterCtrl(): AbstractControl {
        return this.filterForm?.get("mainFilterType");
    }

    get sortingCtrl(): AbstractControl {
        return this.filterForm?.get("sorting");
    }

    toggleFilter(): void {
        this.filterVisible = !this.filterVisible;
        this.filterVisiblelg = !this.filterVisiblelg;

        this.saveBrowseState();
    }

    setMainPageFilter(filter: AccountMainFilterEnum) {
        const selectedfilter = this.pageMainFilters.filter(
            (item) => filter == item.value
        )[0];
        if (!selectedfilter) return;
        this.mainFilterCtrl.setValue(selectedfilter);
    }

    overridePrimeTableSetting(countPerPage: number = 32) {
        this.primengTableHelper.defaultRecordsCountPerPage = countPerPage;
        this.primengTableHelper.predefinedRecordsCountPerPage = [
            countPerPage,
            countPerPage * 2,
            countPerPage * 3,
        ];
    }

    applyFiltersOnChange(): void {
        this.filterForm.valueChanges
            .pipe(debounceTime(500))
            .subscribe(filters => {
                if (this.restoringBrowseState) {
                    return;
                }

                this.updateFiltersInUrl(filters);
                this.clearSelection();
                this.saveBrowseState(0, this.primengTableHelper.defaultRecordsCountPerPage);

                this.getAccounts({
                    first: 0,
                    rows: this.primengTableHelper.defaultRecordsCountPerPage
                });
            });
    }

    // ==================================================================
    // view mode
    // ==================================================================
    setViewMode(mode: AccountsViewMode): void {
        if (this.viewMode === mode) {
            return;
        }

        this.viewMode = mode;
        this.saveUserPreferenceForListView();
        this.saveBrowseState();
    }

    saveUserPreferenceForListView() {
        localStorage.setItem("account-list-view-mode", this.viewMode);
    }

    getUserPreferenceForListView() {
        const value = localStorage.getItem("account-list-view-mode");

        if (value === 'cards' || value === 'list' || value === 'table') {
            this.viewMode = value;
        } else if (value === '1') {
            this.viewMode = 'cards'; // legacy boolean value
        } else if (value === '0') {
            this.viewMode = 'list';  // legacy boolean value
        }
    }

    defineSortingOptions() {
        this.sortingOptions = [
            { label: this.l("Name"), value: "name" },
            { label: this.l("AccountType"), value: "accountTypeId" },
        ];
    }

    accountTypeChanges() {
        this.getAccounts();
    }

    resetList(): void {
        localStorage.removeItem(this.accountBrowseStateKey);

        this.clearSelection();

        this.filterForm.reset(
            {
                search: null,
                mainFilterType: null,
                city: null,
                postalCode: null,
                state: null,
                sorting: null,
                accountTypes: null,
                languages: [],
                countries: [],
                classifications: [],
                categories: [],
                currencies: [],
                statuses: []
            },
            { emitEvent: false }
        );

        this.setMainPageFilter(this.defaultMainFilter);

        if (this.paginator) {
            this.paginator.changePage(0);
        }

        this.getAccounts({
            first: 0,
            rows: this.primengTableHelper.defaultRecordsCountPerPage
        });
    }

    // ==================================================================
    // data loading
    // ==================================================================
    get totalCount(): number {
        return this.primengTableHelper.totalRecordsCount ?? 0;
    }

    /** Normalises the form value into the shapes the API expects. */
    private buildFilters(): any {
        const formValue = this.filterForm?.getRawValue() ?? {};

        const filters: any = { ...formValue };

        filters.classifications = this.extractClassificationIds(formValue.classifications);
        filters.categories = this.extractCategoryIds(formValue.categories);
        filters.countries = this.extractSimpleIds(formValue.countries);
        filters.currencies = this.extractSimpleIds(formValue.currencies);
        filters.statuses = this.extractSimpleIds(formValue.statuses);
        filters.languages = this.extractSimpleIds(formValue.languages);

        return filters;
    }

    /** One place that talks to the API (normal accounts or marketplace accounts). */
    private requestAccounts(skipCount: number, maxResultCount: number, filters: any): Observable<any> {
        const accountTypesFilter =
            filters.accountTypes !== null &&
            filters.accountTypes !== undefined &&
            filters.accountTypes !== ''
                ? [Number(filters.accountTypes)]
                : undefined;

        const nonEmpty = (arr: any[]) => (arr?.length ? arr : undefined);

        const proxy: { getAll: (...args: any[]) => Observable<any> } =
            this.fromMarketplace
                ? this._marketplaceAccountsServiceProxy
                : this._accountsServiceProxy;

        return proxy.getAll(
            filters.search || undefined,
            this.fromMarketplace ? undefined : (filters?.mainFilterType?.value || undefined),
            undefined,
            undefined,
            filters.city || undefined,
            filters.state || undefined,
            filters.postalCode || undefined,
            filters.ssin || undefined,
            filters.accountTypeId || undefined,
            filters.accountType || undefined,
            accountTypesFilter,
            nonEmpty(filters.statuses),
            nonEmpty(filters.languages),
            nonEmpty(filters.countries),
            nonEmpty(filters.classifications),
            nonEmpty(filters.categories),
            nonEmpty(filters.currencies),
            undefined,
            filters?.sorting?.value || undefined,
            skipCount,
            maxResultCount
        );
    }

    getAccounts(event?: LazyLoadEvent): void {
        const rows =
            event?.rows ||
            this.paginator?.rows ||
            this.primengTableHelper.defaultRecordsCountPerPage ||
            32;

        const maxResultCount = rows > 0 ? rows : 32;
        const skipCount = (event?.first ?? 0) >= 0 ? (event?.first ?? 0) : 0;

        if (this.paginator) {
            this.paginator.rows = maxResultCount;
        }

        this.primengTableHelper.showLoadingIndicator();
        this.showMainSpinner();
        this.loading = true;

        this.requestAccounts(skipCount, maxResultCount, this.buildFilters())
            .pipe(
                finalize(() => {
                    this.primengTableHelper.hideLoadingIndicator();
                    this.loading = false;
                    this.hideMainSpinner();

                    if (!this.active) {
                        this.active = true;
                    }
                })
            )
            .subscribe(result => {
                this.accounts = result?.items ?? [];
                this.primengTableHelper.totalRecordsCount = result?.totalCount ?? 0;
                this.primengTableHelper.records = this.accounts;
            });
    }

    /** Fetches every record that matches the current filters (chunked, in order). */
    private fetchAllAccounts(): Observable<GetAccountForViewDto[]> {
        const filters = this.buildFilters();
        const total = this.totalCount;
        const chunk = this.EXPORT_CHUNK_SIZE;

        const skips: number[] = [];
        for (let skip = 0; skip < total; skip += chunk) {
            skips.push(skip);
        }

        return from(skips).pipe(
            concatMap(skip => this.requestAccounts(skip, chunk, filters)),
            map((result: any) => (result?.items ?? []) as GetAccountForViewDto[]),
            toArray(),
            map(pages => _.flatten(pages) as GetAccountForViewDto[])
        );
    }

    reloadPage(): void {
        this.paginator.changePage(this.paginator.getPage());
    }

    trackByAccount(_index: number, item: GetAccountForViewDto): number {
        return item?.account?.id;
    }

    // ==================================================================
    // table selection
    // ==================================================================
    private idOf(item: GetAccountForViewDto): number {
        return item?.account?.id;
    }

    isSelected(item: GetAccountForViewDto): boolean {
        const id = this.idOf(item);

        return this.allRecordsSelected
            ? !this.excludedIds.has(id)
            : this.selectedMap.has(id);
    }

    get selectedCount(): number {
        return this.allRecordsSelected
            ? Math.max(this.totalCount - this.excludedIds.size, 0)
            : this.selectedMap.size;
    }

    private get pageSelectedCount(): number {
        return this.accounts.filter(a => this.isSelected(a)).length;
    }

    get allPageSelected(): boolean {
        return this.accounts.length > 0 && this.pageSelectedCount === this.accounts.length;
    }

    get somePageSelected(): boolean {
        const count = this.pageSelectedCount;
        return count > 0 && count < this.accounts.length;
    }

    toggleRow(item: GetAccountForViewDto, checked: boolean): void {
        const id = this.idOf(item);

        if (this.allRecordsSelected) {
            checked ? this.excludedIds.delete(id) : this.excludedIds.add(id);
        } else {
            checked ? this.selectedMap.set(id, item) : this.selectedMap.delete(id);
        }
    }

    /** header checkbox: selects / clears the rows of the current page only */
   togglePage(checked: boolean): void {
    this.accounts.forEach(account => this.toggleRow(account, checked));
}

    /** "Select all N records": selection now covers every page of the current filters */
    selectAllRecords(): void {
        this.allRecordsSelected = true;
        this.excludedIds.clear();
        this.selectedMap.clear();
    }

    clearSelection(): void {
        this.allRecordsSelected = false;
        this.excludedIds.clear();
        this.selectedMap.clear();
    }

    // ==================================================================
    // insert on spreadsheet
    // ==================================================================

    private toSpreadsheetRows(accounts: GetAccountForViewDto[]): any[][] {
        const header = [
            this.l('Name'),
            this.l('AccountType'),
            this.l('Country'),
            this.l('Connections'),
            this.l('Categories'),
            this.l('Classifications'),
            'SSIN',
        ];

        const body = accounts.map(a => [
            a.account?.name ?? '',
            a.account?.accountType ? this.l(a.account.accountType) : '',
            a.account?.countryName ?? '',
            a.account?.connections ?? 0,
            (a.account?.categories ?? []).join(', '),
            (a.account?.classfications ?? []).join(', '),
            a.account?.ssin ?? '',
        ]);

        return [header, ...body];
    }
// async insertOnSpreadsheet(): Promise<void> {
//     if (!this.selectedCount || this.isExporting) {
//         return;
//     }

//     this.isExporting = true;
//     this.showMainSpinner();

//     let payloadStored = false;

//     try {
//         const returnUrl = this.router.url;
//         const excludedIds = new Set(this.excludedIds);

//         const accounts = this.allRecordsSelected
//             ? (await firstValueFrom(this.fetchAllAccounts()))
//                 .filter(account => !excludedIds.has(this.idOf(account)))
//             : Array.from(this.selectedMap.values());

//         if (!accounts.length) {
//             this.notify.warn('No selected accounts available.');
//             return;
//         }

//         const [headers, ...rows] = this.toSpreadsheetRows(accounts);

//         const records = rows.map(row =>
//             Object.fromEntries(
//                 headers.map((header, index) => [String(header), row[index] ?? ''])
//             )
//         );

//         this.temporarySpreadsheetService.set({
//             title: 'Selected Accounts',
//             sheetName: 'Accounts',
//             returnUrl,
//             records
//         });
//         payloadStored = true;

//         const navigated = await this.router.navigate(
//             ['/app/main/dashboards/dashboard-edit'],
//             { queryParams: { mode: 'temporary' } }
//         );

//         if (!navigated) {
//             this.temporarySpreadsheetService.clear();
//         }
//     } catch (error) {
//         if (payloadStored) {
//             this.temporarySpreadsheetService.clear();
//         }

//         console.error('[Open Selected Accounts In Spreadsheet]', error);
//         this.notify.error('Unable to open selected accounts in spreadsheet.');
//     } finally {
//         this.isExporting = false;
//         this.hideMainSpinner();
//     }
// }

    // ==================================================================
    // table helpers
    // ==================================================================
   
   
  

insertOnSpreadsheet(): void {
    if (!this.selectedCount || this.isExporting) {
        return;
    }

    const allMatching = this.allRecordsSelected;
    const excludedIds = new Set(this.excludedIds);
    const selectedAccounts = Array.from(this.selectedMap.values());

    this.spreadsheetDialog.open(
        this.l('Accounts'),
        this.selectedCount,
        async () => {
            const accounts = allMatching
                ? (await firstValueFrom(this.fetchAllAccounts()))
                    .filter(account => !excludedIds.has(this.idOf(account)))
                : selectedAccounts;

            const [headers, ...rows] = this.toSpreadsheetRows(accounts);

            return rows.map((row, index) => ({
                ...Object.fromEntries(
                    headers.map((header, column) => [
                        String(header),
                        row[column] ?? ''
                    ])
                ),
                Id: this.idOf(accounts[index])
            }));
        }
    );
}
   
   
    listPreview(list: string[], max = 2): string {
        return (list ?? []).slice(0, max).join(', ');
    }

    logoStyle(item: GetAccountForViewDto): string {
        const logo = item?.account?.logoUrl;
        return logo ? `url(${this.attachmentBaseUrl}/${logo})` : '';
    }

    openAccount(item: GetAccountForViewDto): void {
        const acc = item?.account;
        if (!acc?.id) return;

        if (acc.isManual) {
            const editPrefix = this.isHost ? 'external' : 'manual';
            this.router.navigate([`/app/main/account/edit-${editPrefix}/${acc.id}`]);
            return;
        }

        if (!this.fromMarketplace) {
            this.router.navigate([`/app/main/account/view/${acc.id}`], {
                queryParams: { fromMarketplace: this.fromMarketplace }
            });
        } else {
            this.router.navigate([`/app/main/account/view-marketplace-acc/${acc.id}`], {
                state: { accountType: acc.accountType, ssin: acc.ssin }
            });
        }
    }

    // ==================================================================
    // delete / connect / disconnect
    // ==================================================================
    askToConfirmDelete($event, account: AccountDto, index: number): void {
        const isConfirmed: Observable<boolean> =
            this.askToConfirm("AreYouSureYouWantToDeleteThisAccount?", "AreYouSure");

        isConfirmed.subscribe((res) => {
            if (res) {
                this.showMainSpinner();
                this._accountsServiceProxy
                    .delete(account.id)
                    .pipe(finalize(() => this.hideMainSpinner()))
                    .subscribe(() => {
                        this.primengTableHelper.records.splice(index, 1);
                        this.notify.success(this.l("SuccessfullyDeleted"));
                    });
            }
        });
    }

    private extractSimpleIds(values: any): any[] {
        if (!Array.isArray(values)) {
            return [];
        }

        return values
            .map(item => (typeof item === 'number' || typeof item === 'string')
                ? item
                : (item?.value ?? item?.id))
            .filter(value => value !== null && value !== undefined);
    }

    private extractClassificationIds(values: any): number[] {
        if (!Array.isArray(values)) {
            return [];
        }

        return values
            .map(item => typeof item === 'number'
                ? item
                : item?.data?.sycEntityObjectClassification?.id)
            .filter(id => id !== null && id !== undefined);
    }

    private extractCategoryIds(values: any): number[] {
        if (!Array.isArray(values)) {
            return [];
        }

        return values
            .map(item => typeof item === 'number'
                ? item
                : item?.data?.sycEntityObjectCategory?.id)
            .filter(id => id !== null && id !== undefined);
    }

    showImportAccounts() {
        let importService = AccountsServiceProxy;
        let serviceUtilites = AccountsImport;
        let importStepsInfo: ImportStepInfo[];
        importStepsInfo = this._importService.getOriginalImportSteps();

        this.ImportAccountsModal.show(ImportTypes.Accounts, importService, serviceUtilites, ['LOGO', "BANNER", "IMAGE"], true, importStepsInfo);
    }

    connect(account: AccountDto): void {
        this.showMainSpinner();
        this._accountsServiceProxy
            .connectContactsProfiles(account.id, null, null)
            .pipe(finalize(() => this.hideMainSpinner()))
            .subscribe(() => {
                this.notify.success(this.l("SuccessfullyConnected"));
                account.status = true;
            });
    }

    disconnect(event): void {
        this.showMainSpinner();
        this._accountsServiceProxy
            .disconnect(event.account.account.id, event.relation.relationEntityId)
            .pipe(finalize(() => this.hideMainSpinner()))
            .subscribe((res) => {
                this.notify.success(this.l("SuccessfullyDisconnected"));

                event.account.connectionsInfo = (event.account.connectionsInfo || []).filter(
                    x => x.relationEntityId !== event.relation.relationEntityId
                );
                event.account.availableConnections.push(res[0]);
            });
    }

    initFilterForm() {
        if (this.filterForm) return;
        this.filterForm = this._formBuilder.group({
            search: [],
            mainFilterType: [],
            city: [],
            postalCode: [],
            state: [],
            sorting: [],
            accountTypes: [],
            languages: [],
            countries: [],
            classifications: [],
            categories: [],
            currencies: [],
            statuses: [],
        });
    }

    showSendMail() {
        this.mailHeader = "InvitePartner";
        const emailParameters: string[] = [];

        const tenancyName = this.appSession?.tenancyName ? this.appSession.tenancyName : "Host";
        emailParameters.push(tenancyName);

        emailParameters.push(AppConsts.appBaseUrl);

        const tenantId = this.appSession?.tenantId ? this.appSession.tenantId.toString() : null;
        emailParameters.push(tenantId);

        this._emailingTemplateAppService
            .getEmailTemplate(
                "InvitePartner",
                emailParameters,
                abp.localization.currentLanguage.name
            )
            .subscribe((result) => {
                this.mailsubject = result.messageSubject;
                this.mailbody = result.messageBody;
                this.sendMailModal.show(this.mailHeader, this.mailsubject, this.mailbody);
            });
    }

    onFinishImport($event) {
        if ($event) this.reloadPage();
    }

    // ==================================================================
    // relations (event handlers for card / list / table)
    // ==================================================================
    isCreatingRelation = false;

    createRelation(account) {
        if (this.isCreatingRelation) {
            return;
        }

        if (!account?.account?.account?.id || !account?.relation?.connectionEntityId) {
            account?.done?.();
            return;
        }

        this.isCreatingRelation = true;
        this.showMainSpinner();

        forkJoin({
            recipientRoles: this.AppTransactionServiceProxy.getAccountMarketplaceRoles(
                account.account.account.ssin
            ),
            loggedTenantRoles: this.AppTransactionServiceProxy.getAccountMarketplaceRoles(
                this.loginTenaneSsin
            )
        }).subscribe({
            next: ({ recipientRoles, loggedTenantRoles }: any) => {
                const recipientHasRoles = this.hasMarketplaceRoles(recipientRoles);
                const loggedTenantHasRoles = this.hasMarketplaceRoles(loggedTenantRoles);

                if (!recipientHasRoles || !loggedTenantHasRoles) {
                    this.message.info(
                        this.l('Cannot connect, you need to update the marketplace role of your account / the recipient account marketplace role in order to build relationship together'),
                        ''
                    );

                    this.isCreatingRelation = false;
                    account.done?.();
                    this.hideMainSpinner();
                    return;
                }

                this.applyRelation(account);
            },
            error: () => {
                this.isCreatingRelation = false;
                account.done?.();
                this.hideMainSpinner();
            }
        });
    }

    private applyRelation(account): void {
        this._accountsServiceProxy
            .applyRelationOnProfile(
                account.account.account.id,
                undefined,
                account.relation.defaultVisibility === 'Public',
                account.relation.connectionEntityId
            )
            .pipe(
                finalize(() => {
                    this.isCreatingRelation = false;
                    account.done?.();
                    this.hideMainSpinner();
                })
            )
            .subscribe((result: any) => {
                const i = this.accounts.findIndex(
                    x => x.account.id === account.account.account.id
                );

                if (i < 0) return;

                const currentAccount = this.accounts[i];

                currentAccount.availableConnections =
                    (currentAccount.availableConnections || []).filter(
                        x => x.connectionEntityId !== account.relation.connectionEntityId
                    );

                currentAccount.connectionsInfo = currentAccount.connectionsInfo || [];

                if (Array.isArray(result) && result.length > 0) {
                    currentAccount.connectionsInfo.push(result[0]);
                }

                currentAccount.avaliableConnectionName =
                    currentAccount.availableConnections?.length > 0
                        ? currentAccount.availableConnections[0].connectLabel
                        : '';

                this.accounts = [...this.accounts];
            });
    }

    private hasMarketplaceRoles(response: any): boolean {
        const roles = response?.result ?? response;
        return Array.isArray(roles) && roles.length > 0;
    }

    getLoginAccountDataForView() {
        const id = this.appSession.user.accountId;
        if (!id) return;

        this._accountsServiceProxy.getAccountForView(id, 5).subscribe((res) => {
            this.loginTenaneSsin = res?.account?.ssin;
        });
    }

    // ==================================================================
    // save / restore browse state
    // ==================================================================
    private saveBrowseState(first?: number, rows?: number): void {
        if (!this.filterForm || this.restoringBrowseState) {
            return;
        }

        const formValue = this.filterForm.getRawValue();

        const safeRows =
            rows ??
            this.paginator?.rows ??
            this.primengTableHelper.defaultRecordsCountPerPage;

        const safeFirst = first ?? this.paginator?.first ?? 0;

        const page = safeRows > 0 ? Math.floor(safeFirst / safeRows) : 0;

        const state: AccountsBrowseState = {
            filters: {
                search: formValue.search ?? null,
                mainFilterType: formValue.mainFilterType ?? null,
                city: formValue.city ?? null,
                postalCode: formValue.postalCode ?? null,
                state: formValue.state ?? null,
                sorting: formValue.sorting ?? null,
                accountTypes: formValue.accountTypes ?? null,
                languages: this.extractSimpleIds(formValue.languages),
                countries: this.extractSimpleIds(formValue.countries),
                classifications: this.extractClassificationIds(formValue.classifications),
                categories: this.extractCategoryIds(formValue.categories),
                currencies: this.extractSimpleIds(formValue.currencies),
                statuses: this.extractSimpleIds(formValue.statuses)
            },

            first: safeFirst,
            page,
            rows: safeRows,

            cardsViewMode: this.cardsViewMode, // legacy field, kept for old saved states
            viewMode: this.viewMode,           // NEW: add `viewMode?: 'cards' | 'list' | 'table'` to AccountsBrowseState

            filterVisiblelg: this.filterVisiblelg
        };

        localStorage.setItem(this.accountBrowseStateKey, JSON.stringify(state));
    }

    private restoreBrowseState(): AccountsBrowseState | null {
        const saved = localStorage.getItem(this.accountBrowseStateKey);

        if (!saved) {
            return null;
        }

        try {
            const state: AccountsBrowseState = JSON.parse(saved);

            this.restoringBrowseState = true;

            this.filterForm.patchValue(
                {
                    search: state.filters?.search ?? null,
                    mainFilterType: state.filters?.mainFilterType ?? null,
                    city: state.filters?.city ?? null,
                    postalCode: state.filters?.postalCode ?? null,
                    state: state.filters?.state ?? null,
                    sorting: state.filters?.sorting ?? null,
                    accountTypes: state.filters?.accountTypes ?? null,
                    languages: state.filters?.languages ?? [],
                    countries: state.filters?.countries ?? [],
                    classifications: state.filters?.classifications ?? [],
                    categories: state.filters?.categories ?? [],
                    currencies: state.filters?.currencies ?? [],
                    statuses: state.filters?.statuses ?? []
                },
                { emitEvent: false }
            );

            if (state.viewMode) {
                this.viewMode = state.viewMode;
            } else if (state.cardsViewMode !== undefined) {
                this.viewMode = state.cardsViewMode ? 'cards' : 'list';
            }

            this.filterVisiblelg = state.filterVisiblelg ?? this.filterVisiblelg;
            this.paginatorFirst = state.first ?? 0;

            return state;

        } catch {
            localStorage.removeItem(this.accountBrowseStateKey);
            return null;

        } finally {
            this.restoringBrowseState = false;
        }
    }

    onAccountsPageChange(event: any): void {
        const first = event?.first ?? 0;
        const rows = event?.rows ?? this.primengTableHelper.defaultRecordsCountPerPage;

        this.paginatorFirst = first;

        this.saveBrowseState(first, rows);

        this.getAccounts({ first, rows });
    }

    private get accountBrowseStateKey(): string {
        return this.fromMarketplace
            ? 'marketplaceAccountsBrowseState'
            : 'accountsBrowseState';
    }

    private restoringBrowseState = false;
    paginatorFirst = 0;
}