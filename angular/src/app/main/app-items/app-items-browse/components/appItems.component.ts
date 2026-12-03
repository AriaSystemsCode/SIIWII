import {
    Component,
    Injector,
    ViewChild,
    ElementRef,
    Output,
    EventEmitter,
    Input,
} from "@angular/core";
import { Router } from "@angular/router";
import {
    AppItemsServiceProxy,
    AppItemDto,
    GetAppItemForViewDto,
    ItemsFilterTypesEnum,
    ArrtibuteFilter,
    GetAllAppItemsInput,
    AppItemStockAvailabilityServiceProxy,
    SycAttachmentCategoryDto,
    AccountsServiceProxy,
} from "@shared/service-proxies/service-proxies";
import { AppComponentBase } from "@shared/common/app-component-base";
import { appModuleAnimation } from "@shared/animations/routerTransition";
import { Table } from "primeng/table";
import { Paginator } from "primeng/paginator";
import { FileDownloadService } from "@shared/utils/file-download.service";
import { EntityTypeHistoryModalComponent } from "@app/shared/common/entityHistory/entity-type-history-modal.component";
import * as _ from "lodash";
import { debounceTime, finalize, tap } from "rxjs/operators";
import { LazyLoadEvent, SelectItem } from "primeng/api";
import { AppItemsActionsService } from "../../app-item-shared/services/app-items-actions.service";
import { AppItemsBrowseComponentActionsMenuFlags, AppItemsBrowseComponentFiltersDisplayFlags, AppItemsBrowseComponentStatusesFlags, AppItemsBrowseInputs } from "../models/app-item-browse-inputs.model";
import { FormBuilder, FormGroup } from "@angular/forms";
import { MainImportComponent } from "@shared/components/import-steps/components/mainImport.component";
import { ImportTypes } from "@shared/components/import-steps/models/ImportTypes";
import { itemsImport } from "@shared/components/import-steps/services/itemsImport.service";
import { AppItemBrowseEvents } from "../models/appItems-browse-events";
import { ActionsMenuEventEmitter } from "../models/ActionsMenuEventEmitter";
import { BrowseMode } from "../models/BrowseModeEnum";
import { MultiSelectionInfo } from "../models/multi-selection-info.model";
import { ImportStepInfo } from "@shared/components/import-steps/models/ImportStepInfo";
import { ImportStepsEnum } from "@shared/components/import-steps/models/ImportStepsEnum";
import { MainImportService } from "@shared/components/import-steps/services/mainImport.service";
import Swal from "sweetalert2";
import { AppConsts } from "@shared/AppConsts";
import { firstValueFrom } from 'rxjs';
import {
    TemporarySpreadsheetService
} from '../../../dashboard/services/temporary-spreadsheet.service';
import {
    InsertInSpreadsheetDialogComponent
} from '@app/main/dashboard/components/insert-in-spreadsheet-dialog/insert-in-spreadsheet-dialog.component';
type AppItemsViewMode = 'grid' | 'list' | 'table';

@Component({
    selector: "app-app-items",
    templateUrl: "./appItems.component.html",
    styleUrls: ["./appItems.component.scss"],
    animations: [appModuleAnimation()],
})
export class AppItemsComponent extends AppComponentBase {
    appItemListId:number;
    @Output() eventTriggered :EventEmitter<ActionsMenuEventEmitter<AppItemBrowseEvents>> = new EventEmitter<ActionsMenuEventEmitter<AppItemBrowseEvents>>()

    // singleItemPerRowMode: boolean = false;
    @ViewChild('spreadsheetDialog') spreadsheetDialog!: InsertInSpreadsheetDialogComponent;
    @ViewChild("entityTypeHistoryModal", { static: true })  entityTypeHistoryModal: EntityTypeHistoryModalComponent;

    @ViewChild("dataTable", { static: true }) dataTable: Table;
    @ViewChild("paginator", { static: true }) paginator: Paginator;
    @ViewChild("appItemsContainer", { static: false })  appItemsContainer: ElementRef;
    active:boolean
    showConfirm: boolean = false;
    selectedItemId: number;
    selectedIndex: number;
    filterText = "";
    allSelectedShared:boolean=true;
    selectedItemsList:any;
    _entityTypeFullName = "onetouch.AppItems.AppItem";
    entityHistoryEnabled = false;

    items: GetAppItemForViewDto[] = [];
    sortingOptions: SelectItem[];

    // filters: AppItemListFilters = new AppItemListFilters();
    pageMainFilters: SelectItem[];
    itemsToShow = [];
    skipCount: number = 0;
    maxResultCount: number = 20;
    isFullListDisplayed: boolean = false;
    lastFilterType: number
    defaultMainFilter : ItemsFilterTypesEnum
    canAdd : boolean
    canView : boolean
    showMainFiltersOptions : boolean
    filtersFlags: AppItemsBrowseComponentFiltersDisplayFlags
    actionsMenuFlags :   AppItemsBrowseComponentActionsMenuFlags
    statusesFlags :  AppItemsBrowseComponentStatusesFlags
    title : string
    filterForm:FormGroup = this._fb.group({})
    get mainFilterCtrl () { return this.filterForm.get('filterType') }
    get searchCtrl () { return this.filterForm.get('search') }
    get sortingCtrl () { return this.filterForm.get('sorting') }
    get extraAttributesCtrl () { return this.filterForm.get('extraAttributes') }
    @ViewChild("ImportProductsModal", { static: true })
    ImportProductsModal: MainImportComponent;

    AppItemBrowseEvents = AppItemBrowseEvents
    loading: boolean = true;
    isModal:boolean = false
    priceListId:number

    browseMode:BrowseMode
    BrowseModeEnum = BrowseMode
    multiSelectionInfo : MultiSelectionInfo
    applySelectionTitle:string = 'Apply'
    oldValue;
    coverPhoto: any = ""
    private readonly logoPlaceholder = "assets/placeholders/appitem-placeholder.png";
    logoPhoto: string = this.logoPlaceholder;
sycAttachmentCategoryLogo :SycAttachmentCategoryDto
    sycAttachmentCategoryBanner :SycAttachmentCategoryDto
    sycAttachmentCategoryImage :SycAttachmentCategoryDto
    acceptedAspectRatio:number=0;

    @Input('fromCta') fromCta :boolean = false
showOverlay :boolean=false

    currentLang:string
    isArabic:boolean = true

    readonly defaultPageSize = 12;
readonly pageSizeOptions = [12, 20, 40, 100, 300, 500];

   viewMode: AppItemsViewMode = 'grid';

viewModeOptions = [
    { label: 'Cards', value: 'grid', icon: 'fas fa-th-large' },
    { label: 'One Item Per Row', value: 'list', icon: 'fas fa-list' },
    { label: 'Table', value: 'table', icon: 'fas fa-table' }
];

    languageSettingName = AppConsts.languageSettingName;
    openingSpreadsheet = false;
    constructor(
        injector: Injector,
        private _importService: MainImportService,
        private _appItemsServiceProxy: AppItemsServiceProxy,
        private _fileDownloadService: FileDownloadService,
        private _appItemsActionService: AppItemsActionsService,
        private _AccountsServiceProxy: AccountsServiceProxy,
        private _router: Router,
        private _fb : FormBuilder,
        private temporarySpreadsheetService: TemporarySpreadsheetService
    ) {
        super(injector);
    }

    initFilterForm(){
        this.filterForm = this._fb.group({
            search :[],
            filterType:[],
            sorting:[],
        })
    }

    fillFormFilters(){
        const flags = this.filtersFlags
        if(flags.appItemType){
            const control = this._fb.control(undefined)
            this.filterForm.addControl("appItemType",control)
        }
           //  T-SII-20231103.0007 
       if(flags.appItemSizeScale){
            const control = this._fb.control(undefined)
            this.filterForm.addControl("appItemSizeScale",control)
        } 

        if(flags.categories){
            const control = this._fb.control([])
            this.filterForm.addControl("categories",control)
        }
        if(flags.classifications){
            const control = this._fb.control([])
            this.filterForm.addControl("classifications",control)
        }
        if(flags.departments){
            const control = this._fb.control([])
            this.filterForm.addControl("departments",control)
        }
        if(flags.listingStatus){
            const control = this._fb.control(undefined)
            this.filterForm.addControl("listingStatus",control)
        }
        if(flags.publishStatus){
            const control = this._fb.control(undefined)
            this.filterForm.addControl("publishStatus",control)
        }
        if(flags.visibilityStatus){
            const control = this._fb.control(undefined)
            this.filterForm.addControl("visibilityStatus",control)
        }
        if(flags.extraAttributes){
            const control = this._fb.group([])
            this.filterForm.addControl("extraAttributes",control)
        }

        if(this.appItemListId){
            const control = this._fb.control(this.appItemListId)
            this.filterForm.addControl("appItemListId",control)
        }

    }

    ngOnInit(): void {
                    this.currentLang = abp.utils.getCookieValue('Abp.Localization.CultureName')
        this.currentLang == 'ar' || this.currentLang == 'ar-EG'  ? this.isArabic = true : this.isArabic = false
        this.entityHistoryEnabled = this.setIsEntityHistoryEnabled();
        this.getUserPreferenceForListView();
        this.initFilterForm()
        this.getAllForAccountInfo()
    }

    getAllForAccountInfo() {
        this.getSycAttachmentCategoriesByCodes(['LOGO',"BANNER","IMAGE"]).subscribe((result)=>{
            result.forEach(item=>{
                if(item.code == "LOGO") this.sycAttachmentCategoryLogo = item
                else if(item.code == "BANNER") this.sycAttachmentCategoryBanner = item
                else if(item.code == "IMAGE") {
                    this.sycAttachmentCategoryImage = item
                let [width,height,border] = this.sycAttachmentCategoryImage.aspectRatio.split(':')
              this.acceptedAspectRatio = Number(width) / Number(height)  ;    
                }
                  })
        })

        // Get the small account summary first so the logo does not wait for
        // the heavier account-view response.
        this._AccountsServiceProxy.getAccountSummary().subscribe(summary => {
            if (summary?.logoUrl)
                this.logoPhoto = this.getLogoPhotoUrl(summary.logoUrl);
        });

        const accountId = this.appSession.user?.accountId;
        if (!accountId)
            return;

        // Keep loading the full view only for the cover image; don't block page
        // rendering on it. It can also provide the logo if the summary omits it.
        this._AccountsServiceProxy.getAccountForView(accountId, 5).subscribe(result => {
            const accountDataForView = result?.account;
            if (accountDataForView?.coverUrl)
                this.coverPhoto = `${this.attachmentBaseUrl}/${accountDataForView.coverUrl}`;
            if (accountDataForView?.logoUrl)
                this.logoPhoto = this.getLogoPhotoUrl(accountDataForView.logoUrl);
        });

    }

    private getLogoPhotoUrl(logoUrl?: string): string {
        const path = String(logoUrl || '').trim();
        if (!path)
            return this.logoPlaceholder;

        return `${this?.attachmentBaseUrl}/${path}`;
    }

    onLogoPhotoError(event: Event): void {
        const image = event.target as HTMLImageElement;
        if (!image || image.src.endsWith(this.logoPlaceholder))
            return;

        this.logoPhoto = this.logoPlaceholder;
    }

    setMainPageFilter(filter:ItemsFilterTypesEnum){
        const selectedfilter = this.pageMainFilters.filter(item=>filter == item.value)[0]
        if(!selectedfilter) return
        this.mainFilterCtrl.setValue(selectedfilter)
    }
    initialyShowTopBar:boolean
    show(inputs:AppItemsBrowseInputs){
        this.defaultMainFilter   =  inputs.defaultMainFilter
        this.canView  =  inputs.canView
        this.isModal  =  inputs.isModal
        this.canAdd  =  inputs.canAdd
        this.pageMainFilters  =  inputs.pageMainFilters
        console.log(">>", this.pageMainFilters)
        this.filtersFlags  =  inputs.filtersFlags
        this.statusesFlags  =  inputs.statusesFlags
        this.actionsMenuFlags  =  inputs.actionsMenuFlags
        this.title = inputs.title
        this.priceListId = inputs.priceListId
        this.browseMode = inputs.browseMode
        this.multiSelectionInfo = inputs.multiSelectionInfo
        this.showMainFiltersOptions = inputs.showMainFiltersOptions
        this.initialyShowTopBar = inputs.initialyShowTopBar
        if(inputs.applySelectionTitle) this.applySelectionTitle = inputs.applySelectionTitle
        this.subscribeToFiltersChangeAndApplyFilteration();
        this.defineSortingOptions();
        this.fillFormFilters()
        this.setMainPageFilter(this.defaultMainFilter)
        this.setDefaultSorting("id")
    }

    setDefaultSorting(sorting:string){
        this.sortingCtrl.setValue(sorting)
    }

    private setIsEntityHistoryEnabled(): boolean {
        let customSettings = (abp as any).custom;
        return (
            this.isGrantedAny("Pages.Administration.AuditLogs") &&
            customSettings.EntityHistory &&
            customSettings.EntityHistory.isEnabled &&
            _.filter(
                customSettings.EntityHistory.enabledEntities,
                (entityType) => entityType === this._entityTypeFullName
            ).length === 1
        );
    }
    subscribeToFiltersChangeAndApplyFilteration() {
        this.filterForm.valueChanges
            .pipe(
                tap((value) => {
                    if (value) {
                        const currentFilterType: number = value.filterType;
                        if (this.lastFilterType !== currentFilterType) {
                            this.items = [];
                            this.lastFilterType = currentFilterType;
                        }
                    }
                }),
                debounceTime(1500)
            )
            .subscribe((value) => {
                if (value && value !=this.oldValue)  {
                    this.oldValue=value;
                    this.eventTriggered.emit({event:AppItemBrowseEvents.FilterChange})
                    this.getFreshData();
                }
            });

    }
   getFreshData(): void {
    this.resetPagination();
    this.paginator.first = 0;
    this.getAppItems();
}

    showMore() {
        this.getAppItems();
    }
    defineSortingOptions() {
        this.sortingOptions = [
            { label: this.l("Product Id"), value: "id" },
            { label: this.l("ProductName"), value: "name" },
            { label: this.l("ProductCode"), value: "code" },
        ];
    }
    filterBody = new GetAllAppItemsInput();
    @Output() itemEmited :EventEmitter<any> = new EventEmitter<any>()
    getAppItems(event?: LazyLoadEvent) {
       if (this.primengTableHelper.shouldResetPaging(event)) {
    this.paginator.first = 0;
    event = undefined;
}
        const filters = this.filterForm.value;
        const filterBody = this.filterBody
        filterBody.categoryFilters = filters?.categories?.map(dept=>dept.data?.sycEntityObjectCategory?.id)
        filterBody.classificationFilters = filters?.classifications?.map(_class=>_class?.data?.sycEntityObjectClassification?.id)
        filterBody.departmentFilters = filters?.departments?.map(categ=>categ?.data?.sycEntityObjectCategory?.id)
        filterBody.entityObjectTypeId = filters?.appItemType?.data?.sycEntityObjectType?.id  || undefined
        filterBody.arrtibuteFilters = []
        filterBody.filterType = filters.filterType.value
        filterBody.priceListId = this.priceListId

           //  T-SII-20231103.0007 
           filterBody.filterSizeScale= filters?.appItemSizeScale?.map(scale=>scale.value)

        const extraAttributesKeys  = Object.keys(filters?.extraAttributes)
        if(extraAttributesKeys?.length) {
            extraAttributesKeys.forEach((key)=>{
                const selectedValues : number[] = filters?.extraAttributes[key]
                if(selectedValues){
                    selectedValues.forEach((value)=>{
                        let attributeFilter : ArrtibuteFilter = new ArrtibuteFilter()
                        attributeFilter.arrtibuteValueId = value
                        attributeFilter.arrtibuteId = Number(key)
                        filterBody.arrtibuteFilters.push(attributeFilter)
                    })
                }
            })
        }

      

  
       
        filterBody.listingStatus = filters.listingStatus || undefined
        filterBody.publishStatus = filters.publishStatus || undefined
        filterBody.visibilityStatus = filters.visibilityStatus || undefined
        filterBody.minimumPrice = 0
        filterBody.maximumPrice = 0
        filterBody.selectorKey = this.multiSelectionInfo?.sessionSelectionKey

        filterBody.sorting = filters.sorting.value
        filterBody.skipCount = this.primengTableHelper.getSkipCount(this.paginator, event),
       filterBody.maxResultCount = event?.rows || this.paginator.rows || this.defaultPageSize;
        filterBody.filter = filters.search || undefined
        filterBody.appItemListId = filters.appItemListId || undefined

        filterBody.tenantId = 0
        filterBody.selectorOnly =false

        this.primengTableHelper.showLoadingIndicator();
        this.showMainSpinner();
        this.loading = true;
        this._appItemsServiceProxy
            .getAll(
                   //  T-SII-20231103.0007 
                filterBody.tenantId,
                filterBody.appItemListId,
                filterBody.selectorOnly,
                filterBody.filter,
                filterBody.filterType,
                filterBody.lastKey,
                filterBody.selectorKey,
                filterBody.priceListId,
                filterBody.arrtibuteFilters,
                filterBody.classificationFilters,
                filterBody.categoryFilters,
                filterBody.filterSizeScale,
                filterBody.departmentFilters,
                filterBody.entityObjectTypeId,
                filterBody.minimumPrice,
                filterBody.maximumPrice,
                filterBody.itemType,
                filterBody.listingStatus,
                filterBody.publishStatus,
                filterBody.visibilityStatus,
                filterBody.sorting,
                filterBody.skipCount,
                filterBody.maxResultCount
            )
            .pipe(
                finalize(() => {
                    this.primengTableHelper.hideLoadingIndicator();
                    this.hideMainSpinner();
                    this.loading = false;
                    if (!this.active) this.active = true;

                })
            )
            .subscribe((result) => {
                this.items = result.items;
                this.itemEmited.emit(result.items)
                this.primengTableHelper.totalRecordsCount = result.totalCount;
                this.primengTableHelper.records = result.items;
            });
    }

    reloadPage(): void {
        this.paginator.changePage(this.paginator.getPage());
    }

    resetList() {
        this.filterForm.reset()
        this.setMainPageFilter(this.defaultMainFilter)
        this.setDefaultSorting("id")
        // this.subscribeToFiltersChangeAndApplyFilteration();
        this.resetPagination();
        // this.getAppItems();
    }
    resetPagination() {
        this.items = [];
        this.skipCount = 0;
    }

    createAppItem(): void {
        this._router.navigate(["/app/main/products/createOrEdit"]);
    }

    showHistory(appItem: AppItemDto): void {
        this.entityTypeHistoryModal.show({
            entityId: appItem.id.toString(),
            entityTypeFullName: this._entityTypeFullName,
            entityTypeDescription: "",
        });
    }

    deleteItemHandler(index: number): void {
        this.notify.success(this.l("SuccessfullyDeleted"));
        this.items.splice(index, 1);
    }

    exportToExcel(): void {
        this._appItemsServiceProxy
            .getAppItemsToExcel(this.filterText)
            .subscribe((result) => {
                this._fileDownloadService.downloadTempFile(result);
            });
    }

    eventHandler(event:ActionsMenuEventEmitter<AppItemBrowseEvents>,index?:number): void {
      this.selectedItemsList=this.items.filter((item)=>{return item.selected==true});
        this.allSelectedShared=true;
        this.selectedItemsList.forEach((item)=>{
            if(!item?.appItem?.sharingLevel){
                this.allSelectedShared=false;
                return;
            }
        })
        if(this.selectedItemsList.length==0){
            this.allSelectedShared=true;
        }
        if(event.event == AppItemBrowseEvents.Delete) this.deleteItemHandler(index)
        this.eventTriggered.emit(event)
    }

    bulkShareItems(){
        this.showMainSpinner()
        let _result=0;
        this._appItemsServiceProxy
        .shareSelectedProducts(this.filterBody.selectorKey)
        .pipe(
            finalize(() => {
                this.hideMainSpinner();
            }))
        .subscribe((result) => {
           _result = result;
            if (_result === 0) {
                this.notify.success(this.l(_result + " Item shared"));
                this.reloadPage();
                return;
            }

            Swal.fire({
                title: "",
                text: _result?.toString() + " of " + this.multiSelectionInfo?.totalCount?.toString() + " products will be shared to the marketplace",
                icon: "info",
                confirmButtonText: "OK",
                customClass: {
                    popup: "popup-class",
                    icon: "icon-class",
                    content: "content-class",
                    actions: "actions-class",
                    confirmButton: "confirm-button-class",
                },
            }).then((swalResult) => {
                if (swalResult.isConfirmed) {
                    this.notify.success(this.l(_result + " Item shared"));
                }
            });

            this.reloadPage();
            
        });
    }
    bulkSyncItems(){
        this.showMainSpinner()
        this._appItemsServiceProxy
        .syncSelectedProduct(this.filterBody.selectorKey)
        .pipe(
            finalize(() => {
                this.hideMainSpinner();
            }))
        .subscribe((message) => {
            const hasFailures = / failed\.|could not be started/i.test(message ?? "");
            const nothingToSync = message?.startsWith("No published products") ?? false;
            Swal.fire({
                title: hasFailures ? "Sync completed with errors" : nothingToSync ? "Nothing to sync" : "Sync completed",
                text: message,
                icon: hasFailures ? "warning" : nothingToSync ? "info" : "success",
                confirmButtonText: "OK",
                customClass: {
                    popup: "popup-class",
                    icon: "icon-class",
                    content: "content-class",
                    actions: "actions-class",
                    confirmButton: "confirm-button-class",
                },
            }).then(() => {
                this.reloadPage();
            });
        }, () => {
            // Unexpected request-level failures are displayed by the global HTTP handler.
            this.reloadPage();
        });
    }
    // saveUserPreferenceForListView() {
    //     const key = "appitem-list-view-mode";
    //     const value = String(Number(this.singleItemPerRowMode));
    //     localStorage.setItem(key, value);
    // }
    // getUserPreferenceForListView() {
    //     const key = "appitem-list-view-mode";
    //     const value = localStorage.getItem(key);
    //     if (value) this.singleItemPerRowMode = Boolean(Number(value));
    // }
    // triggerListView() {
    //     // this.singleItemPerRowMode = !this.singleItemPerRowMode;
    //     this.saveUserPreferenceForListView();
    // }
    showImportProducts(){
        let importService=AppItemsServiceProxy;
        let serviceUtilites=itemsImport;
        let importStepsInfo:ImportStepInfo[];
        importStepsInfo= this._importService.getOriginalImportSteps();
        this.ImportProductsModal.show(ImportTypes.Items,importService,serviceUtilites,["IMPORT"],true,importStepsInfo);
    }

    showImportAvailableInventory(){
        let importService=AppItemStockAvailabilityServiceProxy;
        let serviceUtilites=itemsImport;
        let importStepsInfo:ImportStepInfo[]=[];

        importStepsInfo.push({
            stepEnum:ImportStepsEnum.BrowseModalStep,
            stepNumber:0
        },
        {
            stepEnum:ImportStepsEnum.StatusModalStep,
            stepNumber:1
        },
            {
                stepEnum:ImportStepsEnum.importConfirmationModalStep,
                stepNumber:2
            },
            {
                stepEnum:ImportStepsEnum.successfullyImportModalStep,
                stepNumber:3
            }
            );
        this.ImportProductsModal.show(ImportTypes.Qty,importService,serviceUtilites,null,false,importStepsInfo);
    }

    showImportCustomprices(){
        let importService=AppItemsServiceProxy;
        let serviceUtilites=itemsImport;
        let importStepsInfo:ImportStepInfo[];
        importStepsInfo= this._importService.getOriginalImportSteps();
        this.ImportProductsModal.show(ImportTypes.price,importService,serviceUtilites,["IMAGE"],false,importStepsInfo);
    }

    selectAll(){
        this.eventTriggered.emit({ event:AppItemBrowseEvents.SelectAll})
    }
    invertSelection(){
        this.eventTriggered.emit({ event:AppItemBrowseEvents.InvertSelection})
    }
    selectNone(){
        this.eventTriggered.emit({ event:AppItemBrowseEvents.SelectNone })
    }
    cancelSelection(){
        this.eventTriggered.emit({ event:AppItemBrowseEvents.CancelSelection })
    }
    applySelection(){
        
        this.eventTriggered.emit({ event:AppItemBrowseEvents.ApplySelection })
    }
    onFinishImport($event) {
        if ($event)
            this.reloadPage();
    }
    toggleFilterOverlay(){
        this.showOverlay = !this.showOverlay
    }

    exportSelectedItems(): void {
        const selectedItemIds: number[] = this.items
            .filter((item) => item.selected)
            .map((item) => item.appItem.id);

        const selectionKey = this.multiSelectionInfo?.sessionSelectionKey;
        if (!selectedItemIds.length && !(selectionKey && (this.multiSelectionInfo?.totalCount ?? 0) > 0)) {
            this.notify.warn(this.l("PleaseSelectAnItem"));
            return;
        }

        this.showMainSpinner();
        this._appItemsServiceProxy
            .exportItems(selectionKey, selectedItemIds)
            .pipe(finalize(() => this.hideMainSpinner()))
            .subscribe((result) => {
                const query = new URLSearchParams({
                    fileType: result.fileType,
                    fileToken: result.fileToken,
                    fileName: result.fileName
                });
                this.downloadExportedZip(
                    `${AppConsts.remoteServiceBaseUrl}/File/DownloadTempFile?${query}`,
                    result.fileName
                );
            });
    }

    private async saveExportAs(downloadUrl: string, filename: string): Promise<void> {
        try {
            const browserWindow = window as any;

            if (typeof browserWindow.showSaveFilePicker !== "function") {
                await this.downloadExportedZip(downloadUrl, filename);
                return;
            }

            const fileHandle = await browserWindow.showSaveFilePicker({
                suggestedName: filename,
                types: [{
                    description: "ZIP Archive",
                    accept: { "application/zip": [".zip"] }
                }]
            });

            const response = await fetch(downloadUrl);
            if (!response.ok) {
                throw new Error(`Unable to download ZIP file. Status: ${response.status}`);
            }

            const writable = await fileHandle.createWritable();
            await writable.write(await response.blob());
            await writable.close();
        } catch (error) {
            if (error?.name === "AbortError") {
                return;
            }

            console.error("Unable to save exported ZIP", error);
            this.notify.error(this.l("Export File Unavailable"));
        }
    }

    private async downloadExportedZip(downloadUrl: string, filename: string): Promise<void> {
        try {
            const response = await fetch(downloadUrl);

            if (!response.ok) {
                throw new Error(`Unable to download ZIP file. Status: ${response.status}`);
            }

            const blob = await response.blob();

            const objectUrl = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = objectUrl;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();

            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        } catch (error) {
            if (error?.name === "AbortError") {
                return;
            }

            console.error("Unable to download exported ZIP", error);
            this.notify.error(this.l("Export File Unavailable"));
        }
    }

    private async showExportActions(downloadUrl: string, filename: string): Promise<void> {
        let objectUrl: string;
        try {
            const response = await fetch(downloadUrl);
            if (!response.ok) {
                throw new Error(`Unable to download ZIP file. Status: ${response.status}`);
            }
            objectUrl = URL.createObjectURL(await response.blob());
        } catch (error) {
            console.error("Unable to load exported ZIP", error);
            this.notify.error(this.l("Export File Unavailable"));
            return;
        }

        try {
            const result = await Swal.fire({
                text: `What do you want to do with ${filename}?`,
                icon: "info",
                showCancelButton: true,
                showDenyButton: true,
                showCloseButton: true,
                confirmButtonText: "Open",
                denyButtonText: "Save as",
                cancelButtonText: "Save",
                reverseButtons: false,
                customClass: {
                    denyButton: "swal-save-as-button"
                }
            });
            if (result.isConfirmed) {
                window.open(objectUrl, "_blank", "noopener,noreferrer");
                return;
            }

            if (result.isDenied) {
                await this.saveExportAs(objectUrl, filename);
                return;
            }

            if (result.dismiss === Swal.DismissReason.cancel) {
                await this.downloadExportedZip(objectUrl, filename);
            }
        } finally {
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        }
    }
     ngOnDestroy(): void {
    localStorage.removeItem('accountsBrowseState');
  }


setViewMode(mode: AppItemsViewMode): void {
    this.viewMode = mode;
    localStorage.setItem('appitem-list-view-mode', mode);
}

getUserPreferenceForListView(): void {
    const savedMode = localStorage.getItem('appitem-list-view-mode');

    if (savedMode === 'grid' || savedMode === 'list' || savedMode === 'table') {
        this.viewMode = savedMode;
    } else {
        this.viewMode = 'grid';
    }
}

get singleItemPerRowMode(): boolean {
    return this.viewMode === 'list';
}

get canSelectItems(): boolean {
    return this.browseMode === BrowseMode.Selection ||
           this.browseMode === BrowseMode.ActionsAndSelections;
}

private pendingSelectionIds = new Set<number>();

isSelectionPending(item: GetAppItemForViewDto): boolean {
    return this.pendingSelectionIds.has(item.appItem.id);
}

onTableRowSelectionChange(
    item: GetAppItemForViewDto,
    checked: boolean
): void {
    const id = item.appItem.id;

    if (this.pendingSelectionIds.has(id)) {
        return;
    }

    this.pendingSelectionIds.add(id);

    this.eventHandler({
        event: checked
            ? AppItemBrowseEvents.Select
            : AppItemBrowseEvents.UnSelect,
        data: item
    });
}

selectionCompleted(itemId: number): void {
    this.pendingSelectionIds.delete(itemId);
}
 attachmentBaseUrl: string = AppConsts.attachmentBaseUrl;
getTableProductImage(item: GetAppItemForViewDto): any {
    return this.attachmentBaseUrl + '/' + item.appItem.imageUrl ;
}

getRemainingTagsTooltip(values: string[]): string {
    return values?.length > 2
        ? values.slice(2).join('\n')
        : '';
}

onTableAction(
    event: ActionsMenuEventEmitter<AppItemBrowseEvents>,
    item: GetAppItemForViewDto,
    index: number
): void {

    switch (event.event) {
        case AppItemBrowseEvents.PublishListing:
            item.appItem.published = true;
            break;

        case AppItemBrowseEvents.UnPublishListing:
            item.appItem.published = false;
            this.notify.success(this.l('UnPublishedSuccessfully'));
            break;
    }

    this.eventHandler(event, index);
}

showSideFilters: boolean = false;

toggleSideFilters(): void {
    this.showSideFilters = !this.showSideFilters;
}

openSelectedInSpreadsheet(): void {
    if (this.openingSpreadsheet) {
        return;
    }

    const totalSelected = this.multiSelectionInfo?.totalCount ?? 0;
    const selectionKey = this.multiSelectionInfo?.sessionSelectionKey;

    if (!totalSelected || !selectionKey) {
        this.notify.warn('Please select products first.');
        return;
    }

    const filters = GetAllAppItemsInput.fromJS(this.filterBody.toJSON());
    filters.selectorKey = selectionKey;
    filters.selectorOnly = true;

    this.spreadsheetDialog.open(
        this.l('Products'),
        totalSelected,
        async () => {
            const batchSize = 500;
            let skipCount = 0;
            const selectedProducts = new Map<number, GetAppItemForViewDto>();

            while (skipCount < totalSelected) {
                const result = await firstValueFrom(
                    this._appItemsServiceProxy.getAll(
                        filters.tenantId,
                        filters.appItemListId,
                        true,
                        filters.filter,
                        filters.filterType,
                        filters.lastKey,
                        selectionKey,
                        filters.priceListId,
                        filters.arrtibuteFilters,
                        filters.classificationFilters,
                        filters.categoryFilters,
                        filters.filterSizeScale,
                        filters.departmentFilters,
                        filters.entityObjectTypeId,
                        filters.minimumPrice,
                        filters.maximumPrice,
                        filters.itemType,
                        filters.listingStatus,
                        filters.publishStatus,
                        filters.visibilityStatus,
                        filters.sorting,
                        skipCount,
                        batchSize
                    )
                );

                const batch = result?.items ?? [];

                if (!batch.length) {
                    break;
                }

                for (const item of batch) {
                    selectedProducts.set(item.appItem.id, item);
                }

                skipCount += batch.length;
            }

            if (selectedProducts.size !== totalSelected) {
                throw new Error(
                    `Expected ${totalSelected} selected products, ` +
                    `received ${selectedProducts.size}.`
                );
            }

            return Array.from(selectedProducts.values(), item => ({
                Id: item.appItem.id,
                Code: item.appItem.code ?? '',
                Name: item.appItem.name ?? '',
                Price: item.appItem.price ?? 0,
                Categories: (item.entityObjectCategoryNames ?? []).join(', '),
                Classifications: (item.entityClassificationNames ?? []).join(', '),
                SharingLevel: item.appItem.sharingLevel ?? ''
            }));
        }
    );
}

}
