import {
    Component,
    EventEmitter,
    Injector,
    Input,
    OnInit,
    Output
} from '@angular/core';

import { ActivatedRoute, Router } from '@angular/router';

import { appModuleAnimation }
    from '@shared/animations/routerTransition';

import { AppComponentBase }
    from '@shared/common/app-component-base';

import {
    AccountsServiceProxy,
    GetAccountForDropdownDto,
    GetAllAppItemsInput,
    GetSycReportForViewDto,
    SycReportsServiceProxy
} from '@shared/service-proxies/service-proxies';

import { Observable } from 'rxjs';

import Swal from 'sweetalert2';

import { PrintCatalogueStep }
    from '../models/print-catalogue-step';

import { PrintCatalogueStepsEnum }
    from '../models/print-catalogue-steps.enum';

import { ProductCatalogueReportParams }
    from '../models/product-Catalogue-Report-Params';

import { CatalogueDesign ,CatalogueProduct }
    from '../models/catalogue-designer.model';
import { CatalogueDesignerDataService } from '../services/catalogue-designer-data.service';



@Component({
    selector: 'app-appitemslist-catalogue-report',
    templateUrl: './appitemslist-catalogue-report.component.html',
    styleUrls: ['./appitemslist-catalogue-report.component.scss'],
    animations: [appModuleAnimation()],
})
export class AppitemslistCatalogueReportComponent
    extends AppComponentBase
    implements OnInit {

    currentStep: number;

    printCatalogueStepsEnum = PrintCatalogueStepsEnum;

    steps: PrintCatalogueStep[] = [];

    templates: GetSycReportForViewDto[] = [];

    @Input() sessionKey: string;

    @Input() isModal: boolean;

    @Input() getAllAppItemsInput: GetAllAppItemsInput;

    @Output()
    cancel: EventEmitter<any> = new EventEmitter();

    printInfoParam: ProductCatalogueReportParams =
        new ProductCatalogueReportParams();

    reportUrl: string;

    accounts: GetAccountForDropdownDto[] = [];

    itemListId: number;

    isMarketplaceList = false;

    invokeAction = '/DXXRDV';

    currentLang: string;

    isArabic = true;

    title: string;

    active = false;

    sendReportEmail: boolean;

    // ==========================================
    // Web-to-Print properties
    // ==========================================

    isWebToPrint = false;

    selectedProductFilterType: number;

    webToPrintDesign: CatalogueDesign;

    readonly webToPrintTemplateName = 'WEB-TO-PRINT';

    constructor(
        private _injector: Injector,
        private _activatedRoute: ActivatedRoute,
        private _router: Router,
        private _accountsServiceProxy: AccountsServiceProxy,
        private _sycReportsServiceProxy: SycReportsServiceProxy,
        private _catalogueDesignerDataService:
    CatalogueDesignerDataService
    ) {
        super(_injector);
    }

    // ==========================================
    // Initialization
    // ==========================================

    ngOnInit(): void {

        this.currentLang = abp.utils.getCookieValue(
            'Abp.Localization.CultureName'
        );

        this.isArabic =
            this.currentLang === 'ar' ||
            this.currentLang === 'ar-EG';

        this.itemListId =
            this._activatedRoute.snapshot?.params['listId'];

        this.isMarketplaceList =
            this._activatedRoute.snapshot?.queryParamMap
                .get('isMarketplaceList') === 'true';

        const sessionKey = this.sessionKey;

        if (sessionKey) {

            // Products case

            this.printInfoParam.selectedKey = sessionKey;

            this.title = 'Products';

        } else if (this.itemListId) {

            // Products list case

            this.title = 'ProductsList';

            this.printInfoParam.selectedKey = this.guid();

            this.printInfoParam.itemsListId =
                this.itemListId;
        }

        this.defineSteps();

        this.setDefaultParamData();

        this.changeStep(
            PrintCatalogueStepsEnum.DataSelection
        );

        this.active = true;
    }

    // ==========================================
    // Wizard steps
    // ==========================================

    // defineSteps(): void {

    //     const step1 = new PrintCatalogueStep({

    //         title: this.l('DataSelection'),

    //         printCatalogueStepsEnum:
    //             PrintCatalogueStepsEnum.DataSelection,

    //         icon: ''
    //     });

    //     const step2 = new PrintCatalogueStep({

    //         title: this.l('ChooseTemplate'),

    //         printCatalogueStepsEnum:
    //             PrintCatalogueStepsEnum.ChooseTemplate,

    //         icon: ''
    //     });

    //     const step3 = new PrintCatalogueStep({

    //         title: this.l('Detailsinfo'),

    //         printCatalogueStepsEnum:
    //             PrintCatalogueStepsEnum.DetailInfo,

    //         icon: ''
    //     });

    //     const deliveryStep = new PrintCatalogueStep({

    //         title: this.l('Deliveryoptions'),

    //         printCatalogueStepsEnum:
    //             PrintCatalogueStepsEnum.PrintInfo,

    //         icon: ''
    //     });

    //     const designerStep = new PrintCatalogueStep({

    //         title: this.l('CatalogueDesigner'),

    //         printCatalogueStepsEnum:
    //             PrintCatalogueStepsEnum.WebToPrintDesigner,

    //         icon: ''
    //     });

    //     const completedStep = new PrintCatalogueStep({

    //         title: '',

    //         printCatalogueStepsEnum:
    //             PrintCatalogueStepsEnum.ReportViewer,

    //         icon: ''
    //     });

    //     // Rebuild the array instead of using push().
    //     // This prevents duplicated steps when switching templates.

    //     if (this.isWebToPrint) {

    //         this.steps = [
    //             step1,
    //             step2,
    //             step3,
    //             designerStep,
    //             completedStep
    //         ];

    //     } else {

    //         this.steps = [
    //             step1,
    //             step2,
    //             step3,
    //             deliveryStep,
    //             completedStep
    //         ];
    //     }
    // }
    defineSteps(): void {

    const dataStep = new PrintCatalogueStep({
        title: this.l('DataSelection'),
        printCatalogueStepsEnum:
            PrintCatalogueStepsEnum.DataSelection,
        icon: ''
    });

    const templateStep = new PrintCatalogueStep({
        title: this.l('ChooseTemplate'),
        printCatalogueStepsEnum:
            PrintCatalogueStepsEnum.ChooseTemplate,
        icon: ''
    });

    const detailStep = new PrintCatalogueStep({
        title: this.l('Detailsinfo'),
        printCatalogueStepsEnum:
            PrintCatalogueStepsEnum.DetailInfo,
        icon: ''
    });

    const deliveryStep = new PrintCatalogueStep({
        title: this.l('Deliveryoptions'),
        printCatalogueStepsEnum:
            PrintCatalogueStepsEnum.PrintInfo,
        icon: ''
    });

    const designerStep = new PrintCatalogueStep({
        title: this.l('CatalogueDesigner'),
        printCatalogueStepsEnum:
            PrintCatalogueStepsEnum.WebToPrintDesigner,
        icon: ''
    });

    const completedStep = new PrintCatalogueStep({
        title: '',
        printCatalogueStepsEnum:
            PrintCatalogueStepsEnum.ReportViewer,
        icon: ''
    });

    if (this.isWebToPrint) {

        this.steps = [
            dataStep,
            templateStep,
            designerStep,
            completedStep
        ];

    } else {

        this.steps = [
            dataStep,
            templateStep,
            detailStep,
            deliveryStep,
            completedStep
        ];
    }
}

onSelectionInputChanged(
    input: GetAllAppItemsInput
): void {

    this.selectedProductsInput = input;
}

    get currentStepIndex(): number {

        return this.steps.findIndex(
            step =>
                step.printCatalogueStepsEnum ===
                this.currentStep
        );
    }

    changeStep(stepNo: PrintCatalogueStepsEnum): void {

        this.currentStep = stepNo;
    }

    setDefaultParamData(): void {

        this.printInfoParam.tenantId =
            this.appSession?.tenantId;

        this.printInfoParam.userId =
            this.appSession?.userId;
    }

    // ==========================================
    // Close and navigation
    // ==========================================

    redirectToAppItemList(): void {

        this._router.navigate([
            '/app/main/productslists'
        ]);
    }

    askToConfirmCancel(): void {

        let msg =
            'AreYouSureYouWantToCancelPrintingThisProductListCatalogue?';

        if (this.isModal) {

            msg =
                'AreYouSureYouWantToCancelPrintingTheseProducts?';
        }

        const isConfirmed: Observable<boolean> =
            this.askToConfirm(msg, '');

        isConfirmed.subscribe(res => {

            if (!res) {
                return;
            }

            if (this.isModal) {

                this.cancel.emit();

            } else {

                this.redirectToAppItemList();
            }
        });
    }

    // ==========================================
    // Accounts
    // ==========================================

    searchAccounts(searchTerm: string): void {

        this._accountsServiceProxy
            .getAllAccountsForDropdown(searchTerm)
            .subscribe(res => {

                this.accounts = res;
            });
    }

    // ==========================================
    // Step 1: Data Selection
    // ==========================================

    // dataSelectionDone(): void {

    //     // The selected products may have changed.
    //     // Generate a fresh catalogue layout.

    //     this.webToPrintDesign = undefined;

    //     this.showChooseTemplateStep();
    // }

    dataSelectionDone(): void {

    this.webToPrintDesign = undefined;

    this.webToPrintProducts = [];

    this.showChooseTemplateStep();
}

    onProductFilterTypeChanged(filterType: number): void {

        this.selectedProductFilterType = filterType;

        this.webToPrintDesign = undefined;
    }

    // ==========================================
    // Step 2: Choose Template
    // ==========================================

    showChooseTemplateStep(): void {

        this.getAvailableTemplates();

        this.changeStep(
            PrintCatalogueStepsEnum.ChooseTemplate
        );
    }

    getAvailableTemplates(): void {

        if (this.templates?.length) {
            return;
        }

        this._sycReportsServiceProxy.getAll(

            undefined,

            undefined,

            'PRODUCTS-LIST',

            undefined,

            undefined,

            undefined

        ).subscribe(res => {

            this.templates = res.items || [];

            // Do not overwrite an existing selection,
            // including WEB-TO-PRINT.

            if (!this.printInfoParam.reportTemplateName) {

                this.printInfoParam.reportTemplateName =
                    res?.items[0]?.sycReport?.name;
            }
        });
    }

    // Existing DevExpress template

    chooseTemplateDone(
        selectedTemplate: GetSycReportForViewDto
    ): void {

        this.isWebToPrint = false;

        this.printInfoParam.reportTemplateName =
            selectedTemplate.sycReport.name;

        this.defineSteps();

        this.changeStep(
            PrintCatalogueStepsEnum.DetailInfo
        );
    }

    // New Web-to-Print template

    // chooseWebToPrintDone(): void {

    //     this.isWebToPrint = true;

    //     this.printInfoParam.reportTemplateName =
    //         this.webToPrintTemplateName;

    //     // Prevent previous email settings from
    //     // affecting the Web-to-Print flow.

    //     this.printInfoParam.EmailLinesheet = false;

    //     this.defineSteps();

    //     this.changeStep(
    //         PrintCatalogueStepsEnum.DetailInfo
    //     );
    // }


    async chooseWebToPrintDone(): Promise<void> {

    if (this.isLoadingWebToPrint) {
        return;
    }

    this.isLoadingWebToPrint = true;

    this.showMainSpinner();

    try {

        // Load products only if not already loaded.

        if (!this.webToPrintProducts.length) {

            this.webToPrintProducts =
                await this._catalogueDesignerDataService
                    .getSelectedProducts(
                        this.printInfoParam,
                        this.selectedProductsInput ||
                        this.getAllAppItemsInput,
                        this.selectedProductFilterType
                    );
        }

        if (!this.webToPrintProducts.length) {

            this.notify.warn(
                'No selected products found.'
            );

            return;
        }

        this.isWebToPrint = true;

        this.printInfoParam.reportTemplateName =
            this.webToPrintTemplateName;

        this.printInfoParam.EmailLinesheet = false;

        this.defineSteps();

        // Skip Details Info completely.

        this.changeStep(
            PrintCatalogueStepsEnum.WebToPrintDesigner
        );

    } catch (error) {

        console.error(
            'Failed to load catalogue products',
            error
        );

        this.notify.error(
            'Failed to load selected products.'
        );

    } finally {

        this.isLoadingWebToPrint = false;

        this.hideMainSpinner();
    }
}
    templatePrevious(): void {

        this.changeStep(
            PrintCatalogueStepsEnum.DataSelection
        );
    }

    // ==========================================
    // Cover page - existing handlers
    // ==========================================

    coverPageDone(): void {

        this.changeStep(
            PrintCatalogueStepsEnum.DetailInfo
        );
    }

    coverPagePrevious(): void {

        this.showChooseTemplateStep();
    }

    // ==========================================
    // Step 3: Details Info
    // ==========================================

    // DetailInfoDone(): void {

    //     if (this.isWebToPrint) {

    //         // Web-to-Print flow

    //         this.changeStep(
    //             PrintCatalogueStepsEnum.WebToPrintDesigner
    //         );

    //         return;
    //     }

    //     // Existing DevExpress flow

    //     this.changeStep(
    //         PrintCatalogueStepsEnum.PrintInfo
    //     );
    // }

    DetailInfoDone(): void {

    this.changeStep(
        PrintCatalogueStepsEnum.PrintInfo
    );
}

    DetailInfoPrevious(): void {

        this.changeStep(
            PrintCatalogueStepsEnum.ChooseTemplate
        );
    }

    // ==========================================
    // Step 4: Existing Delivery Options
    // ==========================================

    printInfoPrevious(): void {

        this.changeStep(
            PrintCatalogueStepsEnum.DetailInfo
        );
    }

    printInfoDone(): void {

        // Web-to-Print must never call DevExpress.

        if (this.isWebToPrint) {
            return;
        }

        if (this.printInfoParam.EmailLinesheet) {

            this.showMainSpinner();
        }

        this.changeStep(
            PrintCatalogueStepsEnum.ReportViewer
        );

        this.reportUrl =
            this.printInfoParam.getReportUrl();
    }

    // ==========================================
    // Existing DevExpress Report Viewer
    // ==========================================

    reportDocumentReadyHandler($event): void {

        if (this.printInfoParam.EmailLinesheet) {

            this.hideMainSpinner();

            Swal.fire(

                ' ',

                this.l('EmailSent'),

                'success'

            ).then(res => {

                this.goBack('/app/main/Home');
            });
        }
    }

    // ==========================================
    // Step 4: New Web-to-Print Designer
    // ==========================================

  webToPrintPrevious(): void {

    this.changeStep(
        PrintCatalogueStepsEnum.ChooseTemplate
    );
}

    onWebToPrintDesignChanged(
        design: CatalogueDesign
    ): void {

        // Preserve the current design when the user
        // navigates back to Details Info.

        this.webToPrintDesign = design;
    }

    onWebToPrintFinish(): void {

        if (this.isModal) {

            this.cancel.emit();

        } else {

            this.redirectToAppItemList();
        }
    }

    selectedProductsInput: GetAllAppItemsInput;

webToPrintProducts: CatalogueProduct[] = [];

isLoadingWebToPrint = false;
}