export type CatalogueElementType =
    'product' | 'text' | 'image' | 'shape';

export interface CatalogueProduct {

    id: number;

    name: string;

    code: string;

    description: string;

    imageUrl: string;

    price?: number;

    currency?: string;

    ssin?: string;

    manufacturerCode?: string;

    categories?: string[];

    classifications?: string[];

    sizes?: string[];

    colors?: string[];
}

export interface CatalogueProductSettings {
    showImage: boolean;
    showName: boolean;
    showCode: boolean;
    showPrice: boolean;
    showDescription: boolean;
    showSizes: boolean;
    showColors: boolean;
}

export interface CatalogueElement {
    id: string;
    type: CatalogueElementType;

    // Product reference
    productId?: number;

    // Position and dimensions
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    zIndex: number;

    // Text properties
    text?: string;
    fontSize?: number;
    fontWeight?: string;
    color?: string;
    textAlign?: 'left' | 'center' | 'right';

    // Image properties
    imageUrl?: string;

    // Background properties
    background?: string;

    // Product visibility settings
    settings?: CatalogueProductSettings;
}

export interface CataloguePage {
    id: string;
    width: number;
    height: number;
    background: string;
    elements: CatalogueElement[];
}

export interface CatalogueDesign {
    version: number;
    name: string;
    pages: CataloguePage[];
}

// A4 dimensions in pixels at approximately 96 DPI
export const A4_WIDTH = 794;
export const A4_HEIGHT = 1123;

// Generate a unique ID for pages and elements
export function createCatalogueId(): string {
    return Date.now().toString(36) +
        Math.random().toString(36).substring(2, 10);
}

// Default product card visibility settings
export function createDefaultProductSettings():
    CatalogueProductSettings {

    return {
        showImage: true,
        showName: true,
        showCode: true,
        showPrice: true,
        showDescription: false,
        showSizes: true,
        showColors: true
    };
}