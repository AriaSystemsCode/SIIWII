import { Component, Input } from '@angular/core';

import {
    CatalogueProduct,
    CatalogueProductSettings,
    createDefaultProductSettings
} from '../../models/catalogue-designer.model';

@Component({
    selector: 'app-catalogue-product-card',
    templateUrl: './catalogue-product-card.component.html',
    styleUrls: ['./catalogue-product-card.component.scss']
})
export class CatalogueProductCardComponent {

    @Input()
    product: CatalogueProduct;

    @Input()
    settings: CatalogueProductSettings =
        createDefaultProductSettings();

    imageLoadFailed = false;

    ngOnChanges(): void {
        this.imageLoadFailed = false;
    }

    onImageError(): void {
        this.imageLoadFailed = true;
    }
}