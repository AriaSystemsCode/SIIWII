import {
    Component,
    EventEmitter,
    Injector,
    Input,
    Output
} from '@angular/core';

import { AppComponentBase } from '@shared/common/app-component-base';

import {
    GetSycReportForViewDto
} from '@shared/service-proxies/service-proxies';

import {
    ProductCatalogueReportParams
} from '../models/product-Catalogue-Report-Params';

@Component({
    selector: 'app-catalogue-report-choose-template-step',
    templateUrl: './catalogue-report-choose-template-step.component.html',
    styleUrls: [
        './catalogue-report-choose-template-step.component.scss'
    ]
})
export class CatalogueReportChooseTemplateStepComponent
    extends AppComponentBase {

    @Input() printInfoParam: ProductCatalogueReportParams;

    @Input() templates: GetSycReportForViewDto[];

    @Output('continue')
    continue = new EventEmitter<GetSycReportForViewDto>();

    @Output()
    webToPrintSelected = new EventEmitter<void>();

    @Output()
    previous = new EventEmitter<boolean>();

    readonly webToPrintTemplateName = 'WEB-TO-PRINT';

    constructor(private injector: Injector) {
        super(injector);
    }

    selectWebToPrint(): void {
        this.printInfoParam.reportTemplateName =
            this.webToPrintTemplateName;
    }

    get isWebToPrintSelected(): boolean {
        return this.printInfoParam.reportTemplateName ===
            this.webToPrintTemplateName;
    }

    continueToNextStep(): void {

        if (this.isWebToPrintSelected) {
            this.webToPrintSelected.emit();
            return;
        }

        const selectedTemplate = this.templates?.find(
            item =>
                item.sycReport.name ===
                this.printInfoParam.reportTemplateName
        );

        if (!selectedTemplate) {
            this.notify.info(
                this.l('PleaseChooseATemplateFirst')
            );
            return;
        }

        this.continue.emit(selectedTemplate);
    }

    previousStep(): void {
        this.previous.emit(true);
    }
}