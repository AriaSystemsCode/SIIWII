import { Component, Injector, OnDestroy, OnInit } from '@angular/core';
import { AppComponentBase } from '@shared/common/app-component-base';
import {
    AppDashboardServiceProxy,
    GetDashboardForViewDto
} from '@shared/service-proxies/service-proxies';
import { Subject, Subscription, debounceTime, finalize } from 'rxjs';

interface SpreadsheetWrite {
    id?: number;
    title: string;
    isDashboard: false;
}

type PreviewValue = string | number | boolean;

interface WorkbookCell {
    index?: number;
    value?: PreviewValue | null;
}

interface WorkbookRow {
    index?: number;
    cells?: (WorkbookCell | null)[];
}

interface SpreadsheetWorkbook {
    spreadsheet?: {
        workbookJson?: {
            jsonObject?: {
                Workbook?: {
                    sheets?: { rows?: (WorkbookRow | null)[] }[];
                };
            };
        };
    };
}

type SpreadsheetBrowseItem = GetDashboardForViewDto & {
    preview?: PreviewValue[][];
};

@Component({
    selector: 'app-spreadsheet-browse',
    templateUrl: './spreadsheet-browse.component.html',
    styleUrls: ['./spreadsheet-browse.component.scss']
})
export class SpreadsheetBrowseComponent extends AppComponentBase implements OnInit, OnDestroy {
    spreadsheets: SpreadsheetBrowseItem[] = [];
    searchText = '';
    first = 0;
    pageSize = 12;
    readonly pageSizes = [12, 24, 36, 48, 60];
    totalRecords = 0;
    loading = false;
    loadFailed = false;

    editorOpen = false;
    editingId?: number;
    title = '';
    titleTouched = false;
    saving = false;
    saveFailed = false;
    readonly minTitleLength = 9;
    readonly maxTitleLength = 50;

    private appliedSearch = '';
    private originalTitle = '';
    private readonly searchChanges = new Subject<void>();
    private readonly browseSubscriptions = new Subscription();
    private listRequest?: Subscription;

    constructor(
        injector: Injector,
        private readonly dashboards: AppDashboardServiceProxy
    ) {
        super(injector);
    }

    ngOnInit(): void {
        this.browseSubscriptions.add(
            this.searchChanges.pipe(debounceTime(300)).subscribe(() => this.applySearch())
        );
        this.loadSpreadsheets();
    }

    ngOnDestroy(): void {
        this.listRequest?.unsubscribe();
        this.browseSubscriptions.unsubscribe();
    }

    onSearchChange(): void {
        this.searchChanges.next();
    }

    applySearch(): void {
        const search = this.searchText.trim();
        if (search !== this.appliedSearch) {
            this.appliedSearch = search;
            this.first = 0;
            this.loadSpreadsheets();
        }
    }

    onPageChange(event: { first?: number; rows?: number }): void {
        const size = event.rows ?? this.pageSize;
        this.first = size === this.pageSize ? (event.first ?? 0) : 0;
        this.pageSize = size;
        this.loadSpreadsheets();
    }

    loadSpreadsheets(): void {
        this.listRequest?.unsubscribe();
        this.loading = true;
        this.loadFailed = false;
        this.showMainSpinner()
        this.listRequest = this.dashboards.getAll(
            this.appliedSearch || null,
            0, // All spreadsheets visible to the current user.
            Intl.DateTimeFormat().resolvedOptions().timeZone,
            false, // isDashboard
            null,
            this.first,
            this.pageSize
        ).pipe(
            finalize(() =>{
this.loading = false
this.hideMainSpinner()
            } )
        ).subscribe({
            next: result => {
                this.spreadsheets = (result?.items ?? []).map(row => Object.assign(row, {
                    preview: this.buildFirstTabPreview(row as GetDashboardForViewDto & SpreadsheetWorkbook)
                }));
                this.totalRecords = result?.totalCount ?? 0;
            },
            error: () => {
                this.spreadsheets = [];
                this.loadFailed = true;
            }
        });
    }

    openEditor(row?: GetDashboardForViewDto): void {
        if (this.saving) {
            return;
        }

        this.editingId = row?.id;
        this.originalTitle = row?.title ?? '';
        this.title = this.originalTitle;
        this.titleTouched = false;
        this.saveFailed = false;
        this.editorOpen = true;
    }

    closeEditor(): void {
        if (!this.saving) {
            this.editorOpen = false;
        }
    }

    get titleValid(): boolean {
        const length = this.title.trim().length;
        return length >= this.minTitleLength && length <= this.maxTitleLength;
    }

    saveSpreadsheet(): void {
        this.titleTouched = true;
        if (!this.editorOpen || this.saving || !this.titleValid) {
            return;
        }

        const title = this.title.trim();
        const id = this.editingId;
        if (id != null && title === this.originalTitle.trim()) {
            this.closeEditor();
            return;
        }

        const input: SpreadsheetWrite = { id, title, isDashboard: false };
        this.saving = true;
        this.saveFailed = false;
        this.browseSubscriptions.add(
            // Dashboard browse sends a partial DTO to the same write endpoint.
            this.dashboards.createOrEdit(
                input as Parameters<AppDashboardServiceProxy['createOrEdit']>[0]
            ).pipe(
                finalize(() => this.saving = false)
            ).subscribe({
                next: () => {
                    this.editorOpen = false;
                    this.first = 0;
                    if (id == null) {
                        this.searchText = '';
                        this.appliedSearch = '';
                    }
                    this.loadSpreadsheets();
                },
                error: () => this.saveFailed = true
            })
        );
    }

    private buildFirstTabPreview(item: SpreadsheetWorkbook): PreviewValue[][] | undefined {
        const sheet = item.spreadsheet?.workbookJson?.jsonObject?.Workbook?.sheets?.[0];
        if (!sheet?.rows?.length) {
            return undefined;
        }

        const rowCount = 6;
        const columnCount = 5;
        const preview = Array.from(
            { length: rowCount },
            () => Array<PreviewValue>(columnCount).fill('')
        );

        let nextRow = 0;
        for (const row of sheet.rows) {
            const rowIndex = row?.index ?? nextRow;
            nextRow = rowIndex + 1;
            if (!row || rowIndex < 0 || rowIndex >= rowCount) {
                continue;
            }

            let nextColumn = 0;
            for (const cell of row.cells ?? []) {
                const columnIndex = cell?.index ?? nextColumn;
                nextColumn = columnIndex + 1;
                if (columnIndex >= 0 && columnIndex < columnCount) {
                    preview[rowIndex][columnIndex] = cell?.value ?? '';
                }
            }
        }

        return preview;
    }

    trackBySpreadsheetId(_: number, spreadsheet: GetDashboardForViewDto): number {
        return spreadsheet.id;
    }
}
