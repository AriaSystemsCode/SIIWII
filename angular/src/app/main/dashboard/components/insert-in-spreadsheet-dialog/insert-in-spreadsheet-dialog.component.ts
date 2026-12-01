import { Component, EventEmitter, Input, Output, ViewEncapsulation } from '@angular/core';
import { Router } from '@angular/router';
import {
    TemporarySpreadsheetService
} from '@app/main/dashboard/services/temporary-spreadsheet.service';
import { firstValueFrom } from 'rxjs';
import { AppDashboardServiceProxy } from '@shared/service-proxies/service-proxies';
export interface WorkbookOption {
    dashboardId: number;
    title: string;
}
import { CreateOrEditDashboard } from '@shared/service-proxies/service-proxies';

type DestinationTab = 'spreadsheets' | 'dashboards';
type SpreadsheetRecord = Record<string, any>;

@Component({
    selector: 'app-insert-in-spreadsheet-dialog',
    templateUrl: './insert-in-spreadsheet-dialog.component.html',
    styleUrls: ['./insert-in-spreadsheet-dialog.component.scss'],
    encapsulation: ViewEncapsulation.None
})
export class InsertInSpreadsheetDialogComponent {

    @Output() busyChange = new EventEmitter<boolean>();

    visible = false;
    busy = false;
    sheetName = '';
    recordCount = 0;
    tab: DestinationTab = 'spreadsheets';
    destination: WorkbookOption | null = null;
    errorKey = '';
    spreadsheets: WorkbookOption[] = [];
    dashboards: WorkbookOption[] = [];
    loadingDashboards = false;
    dashboardLoadFailed = false;

    private createdSpreadsheetId: number | null = null;

    private loadRecords?: () => Promise<SpreadsheetRecord[]>;

    constructor(
        private router: Router,
        private temporarySpreadsheetService: TemporarySpreadsheetService,
        private dashboardService: AppDashboardServiceProxy
    ) { }



    private readonly loadingByTab: Record<DestinationTab, boolean> = {
        spreadsheets: false,
        dashboards: false
    };

    private readonly loadFailedByTab: Record<DestinationTab, boolean> = {
        spreadsheets: false,
        dashboards: false
    };

    get loadingOptions(): boolean {
        return this.loadingByTab[this.tab];
    }

    get optionsLoadFailed(): boolean {
        return this.loadFailedByTab[this.tab];
    }
    get options(): WorkbookOption[] {
        return this.tab === 'spreadsheets' ? this.spreadsheets : this.dashboards;
    }

    get invalidSheetName(): boolean {
        const name = this.sheetName.trim();

        return !name || name.length > 31 ||
            /[\\/:?*\[\]]/.test(name) ||
            name.startsWith("'") || name.endsWith("'");
    }

    open(
        defaultSheetName: string,
        recordCount: number,
        loadRecords: () => Promise<SpreadsheetRecord[]>
    ): void {
        if (this.busy || !recordCount) {
            return;
        }

        this.sheetName = defaultSheetName;
        this.recordCount = recordCount;
        this.loadRecords = loadRecords;
        this.errorKey = '';
        this.createdSpreadsheetId = null;
        this.changeTab('spreadsheets');
        this.visible = true;
    }



  changeTab(tab: DestinationTab): void {
    this.tab = tab;
    this.destination = null;
    this.searchText = '';
    this.optionPage = 0;

    void this.loadDestinationOptions(tab);
}

private async loadDestinationOptions(tab: DestinationTab): Promise<void> {
    if (this.loadingByTab[tab]) {
        return;
    }

    this.loadingByTab[tab] = true;
    this.loadFailedByTab[tab] = false;

    const isDashboard = tab === 'dashboards';
    const pageSize = 50;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const options = new Map<number, WorkbookOption>();

    try {
        let skipCount = 0;

        while (true) {
            const result = await firstValueFrom(
                this.dashboardService.getAll(
                    null,
                    0,
                    timeZone,
                    isDashboard,
                    null,
                    skipCount,
                    pageSize
                )
            );

            const rows = result?.items ?? [];

            for (const row of rows) {
                if (row.id > 0 && (row.isTheOwner || row.isEditable)) {
                    options.set(row.id, {
                        dashboardId: row.id,
                        title: row.title ?? ''
                    });
                }
            }

            skipCount += rows.length;

            if (!rows.length || skipCount >= result.totalCount) {
                break;
            }
        }

        if (isDashboard) {
            this.dashboards = Array.from(options.values());
        } else {
            this.spreadsheets = Array.from(options.values());
        }
    } catch {
        this.loadFailedByTab[tab] = true;
    } finally {
        this.loadingByTab[tab] = false;
    }
}
  async insert(): Promise<void> {
    if (
        this.busy ||
        this.invalidSheetName ||
        !this.loadRecords ||
        (this.tab === 'dashboards' && !this.destination)
    ) {
        return;
    }

    const sheetName = this.sheetName.trim();
    const destination = this.destination;
    const createBlank = this.tab === 'spreadsheets' && destination === null;
    const returnUrl = this.router.url;

    this.busy = true;
    this.busyChange.emit(true);
    this.errorKey = '';

    let payloadStored = false;

    try {
        const records = await this.loadRecords();

        if (!records.length) {
            this.errorKey = 'NoSelectedRecords';
            return;
        }

        const title = destination?.title ?? 'Untitled spreadsheet';
        let destinationDashboardId = destination?.dashboardId;

        if (createBlank) {
            if (this.createdSpreadsheetId === null) {
               const created = await firstValueFrom(
    this.dashboardService.createOrEdit(
        CreateOrEditDashboard.fromJS({
            title: 'Untitled spreadsheet',
            isDashboard: false
        })
    )
);

if (!created) {
    throw new Error('Unable to create spreadsheet.');
}
                // Match this to the create response in your generated proxy.
                const response = created as unknown as number | { id: number } | null;
                const id = typeof response === 'number' ? response : response?.id;

                if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
                    throw new Error('Create spreadsheet did not return a valid ID.');
                }

                this.createdSpreadsheetId = id;
            }

            destinationDashboardId = this.createdSpreadsheetId;
        }

        if (!destinationDashboardId) {
            throw new Error('Missing spreadsheet destination.');
        }

        this.temporarySpreadsheetService.set({
            title,
            sheetName,
            returnUrl,
            records,
            destinationDashboardId
        });
        payloadStored = true;

       const navigated = await this.router.navigate(
    ['/app/main/dashboards/dashboard-edit', destinationDashboardId],
    {
        queryParams: {
            mode: 'insert',
            isDashboard: this.tab === 'dashboards',
            rename: createBlank ? '1' : null
        }
    }
);

        if (!navigated) {
            throw new Error('Spreadsheet navigation was cancelled.');
        }

        this.visible = false;
    } catch (error) {
        if (payloadStored) {
            this.temporarySpreadsheetService.clear();
        }

        console.error('[Insert in Spreadsheet]', error);
        this.errorKey = 'UnableToOpenSpreadsheet';
    } finally {
        this.busy = false;
        this.busyChange.emit(false);
    }
}

    searchText = '';
    optionPage = 0;
    readonly pageSize = 8;

    get filteredOptions(): WorkbookOption[] {
        const search = this.searchText.trim().toLocaleLowerCase();

        return search
            ? this.options.filter(option =>
                option.title.toLocaleLowerCase().includes(search))
            : this.options;
    }

    get visibleOptions(): WorkbookOption[] {
        const start = this.optionPage * this.pageSize;
        return this.filteredOptions.slice(start, start + this.pageSize);
    }

    get pageEnd(): number {
        return Math.min(
            (this.optionPage + 1) * this.pageSize,
            this.filteredOptions.length
        );
    }

}


export interface WorkbookOption {
    dashboardId: number;
    title: string;
    previewUrl?: string;
}