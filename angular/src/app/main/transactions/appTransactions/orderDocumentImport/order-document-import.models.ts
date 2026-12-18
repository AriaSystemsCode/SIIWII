export interface OrderImportLineDraft {
    variantId?: number | null;
    variants?: ImportedOrderVariant[];
    variantsLoading?: boolean;
    variantsLoaded?: boolean;
    variantsError?: string | null;
    itemCode: string | null;
    description: string | null;
    quantity: number | null;
    unitPrice: number | null;
    discount: number | null;
    amount: number | null;
    catalogItemId?: number | null;
    catalogItemCode?: string | null;
    catalogItemName?: string | null;
    catalogItemPrice?: number | null;
    catalogMatchStatus?: string | null;
    stockStatus?: string | null;
    priceStatus?: string | null;
    catalogMatches?: CatalogSearchProduct[];
    catalogSearching?: boolean;
    catalogSearchError?: string | null;
    catalogValidationMessage?: string | null;
    catalogDetails?: CatalogProductDetails | null;
    catalogDetailsLoading?: boolean;
    catalogDetailsError?: string | null;
}

export interface ImportedOrderVariant {
    id: number;
    code: string;
    name: string;
    stockAvailability: number;
}

export interface ImportedOrderApproval {
    token: string;
    warnings: string[];
}

export interface CatalogSearchProduct {
    id: number;
    code: string;
    name: string;
    manufacturerCode?: string | null;
    description?: string | null;
    price?: number | null;
    categories?: string[];
    classifications?: string[];
}

export interface CatalogPriceOption {
    code?: string | null;
    price?: number | null;
    currencyCode?: string | null;
    currencySymbol?: string | null;
    currencyName?: string | null;
    isDefault?: boolean;
    buyerSSIN?: string | null;
    sellerSSIN?: string | null;
}

export interface CatalogProductDetails extends CatalogSearchProduct {
    stockAvailability?: number | null;
    minPrice?: number | null;
    maxPrice?: number | null;
    taxRate?: number | null;
    priceOptions?: CatalogPriceOption[];
}

export interface OrderImportDraft {
    provider: string;
    sourceReadDurationSeconds?: number | null;
    aiExtractionDurationSeconds?: number | null;
    catalogValidationDurationSeconds?: number | null;
    orderNumber: string | null;
    orderDate: string | null;
    reference: string | null;
    buyerCompanyName: string | null;
    buyerCompanyCode: string | null;
    buyerContactName: string | null;
    buyerEmail: string | null;
    sellerCompanyName: string | null;
    sellerCompanyCode: string | null;
    sellerContactName: string | null;
    sellerEmail: string | null;
    currencyCode: string | null;
    uncertainFields: string[];
    warnings: string[];
    items: OrderImportLineDraft[];
}
export interface OrderImportProgressEvent {
    stage: string;
    message: string;
    elapsedSeconds: number;
}

export interface OrderImportProgress {
    events: OrderImportProgressEvent[];
    elapsedSeconds: number;
    secondsSinceLastEvent: number;
    completed: boolean;
}
