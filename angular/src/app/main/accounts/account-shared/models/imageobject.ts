export class ImageObject{
    image:string;
    thumbImage:string;
    title:string;
}

export type AccountsViewMode = 'cards' | 'list' | 'table';

export interface AccountsBrowseState {
    filters: any;

    first: number;
    page: number;
    rows: number;

    cardsViewMode?: boolean;          // legacy, kept so old saved states still load
    viewMode?: AccountsViewMode;      // NEW
    filterVisiblelg: boolean;
}