export interface OrderImportLineDraft {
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
}

export interface OrderImportDraft {
    provider: string;
    sourceReadDurationSeconds?: number | null;
    aiExtractionDurationSeconds?: number | null;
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
