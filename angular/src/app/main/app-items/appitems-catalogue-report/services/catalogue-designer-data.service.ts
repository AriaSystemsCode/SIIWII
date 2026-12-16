import { Injectable } from '@angular/core';

import { AppConsts } from '@shared/AppConsts';

import {
    AppItemsServiceProxy,
    GetAllAppItemsInput
} from '@shared/service-proxies/service-proxies';

import { firstValueFrom } from 'rxjs';

import {
    ProductCatalogueReportParams
} from '../models/product-Catalogue-Report-Params';

import {
    CatalogueProduct
} from '../models/catalogue-designer.model';

@Injectable({
    providedIn: 'root'
})
export class CatalogueDesignerDataService {

    constructor(
        private _appItemsServiceProxy:
            AppItemsServiceProxy
    ) {}

    async getSelectedProducts(
        params: ProductCatalogueReportParams,
        input?: GetAllAppItemsInput,
        selectedFilterType?: number
    ): Promise<CatalogueProduct[]> {

        if (!params.selectedKey) {

            throw new Error(
                'Selected products key is missing.'
            );
        }

        const body = new GetAllAppItemsInput({
            ...input,
            selectorOnly: true,
            selectorKey: params.selectedKey
        });

        if (selectedFilterType != null) {

            body.filterType = selectedFilterType;
        }

        const products: CatalogueProduct[] = [];

        const pageSize = 100;

        let skipCount = 0;

        let totalCount = 0;

        do {

            const response = await firstValueFrom(

                this._appItemsServiceProxy.getAll(

                    body.tenantId,

                    body.appItemListId ??
                        params.itemsListId,

                    true,

                    body.filter,

                    body.filterType,

                    undefined,

                    params.selectedKey,

                    body.priceListId,

                    body.arrtibuteFilters,

                    body.classificationFilters,

                    body.categoryFilters,

                    undefined,

                    body.departmentFilters,

                    body.entityObjectTypeId,

                    body.minimumPrice,

                    body.maximumPrice,

                    undefined,

                    body.listingStatus,

                    body.publishStatus,

                    body.visibilityStatus,

                    body.sorting,

                    skipCount,

                    pageSize
                )
            );

            const items = response.items || [];

            totalCount = response.totalCount;

            if (!items.length) {
                break;
            }

            items.forEach(dto => {

                if (dto.appItem) {

                    products.push(
                        this.mapProduct(dto)
                    );
                }
            });

            skipCount += items.length;

        } while (skipCount < totalCount);

        // Prevent duplicate product IDs.

        return Array.from(
            new Map(
                products.map(product => [
                    product.id,
                    product
                ])
            ).values()
        );
    }

    private mapProduct(dto: any): CatalogueProduct {

        const item = dto.appItem;

        return {

            id: item.id,

            name: item.name || '',

            code: item.code || '',

            description: item.description || '',

            imageUrl: this.getImageUrl(
                item.imageUrl
            ),

            price: item.price,

            ssin: item.ssin,

            manufacturerCode:
                item.manufacturerCode,

            categories:
                dto.entityObjectCategoryNames || [],

            classifications:
                dto.entityClassificationNames || [],

            sizes: [],

            colors: []
        };
    }

    private getImageUrl(imageUrl: string): string {

        if (!imageUrl) {
            return '';
        }

        // Already an absolute URL.

        if (/^https?:\/\//i.test(imageUrl)) {
            return imageUrl;
        }

        const baseUrl =
            AppConsts.attachmentBaseUrl || '';

        return baseUrl.replace(/\/+$/, '') +
            '/' +
            imageUrl.replace(/^\/+/, '');
    }

    
}