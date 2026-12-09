import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Component, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import { TimelineSettingsModel, ToolbarService } from '@syncfusion/ej2-angular-gantt';
import { Subscription, finalize } from 'rxjs';

// The columns we ask the API for. The API returns each row as an array in this same order.
const FIELDS = [
    'CPRJ_TYP', 'CPRJ_ID', 'CSTYLE', 'CCTG_SEQ', 'COPRT_SEQ', 'COPRT_ID',
    'COPRT_DSC', 'COPRT_RES', 'CCAL_ID', 'DCLC_STRT', 'DCLC_FNSH',
    'DEST_STRT', 'DEST_FNSH', 'DACT_STRT', 'DACT_FNSH', 'NEST_DUR', 'NPRC_COMP'
];

type Scale = 'Day' | 'Month' | 'Quarter' | 'Year';
type DateRange = [Date | null, Date | null];

/** What GetTableData returns. */
interface ApiPage {
    Items: unknown[][];
    TotalCount: number;
    NextSkip: number | null;
}

/** One line in the Gantt. A project is a parent task, its operations are children. */
interface Task {
    id: number;
    name: string;
    operationId?: string;
    owner?: string;
    calendarId?: string;
    categorySequence?: string;
    operationSequence?: string;
    startDate?: Date | null;
    endDate?: Date | null;
    duration?: number;
    actualStart?: Date | null;
    actualFinish?: Date | null;
    progress?: number;
    children?: Task[];
}

@Component({
    selector: 'app-pmprjdt-gantt',
    providers: [ToolbarService],
    templateUrl: './pmprjdt-gantt.component.html',
    styleUrls: ['./pmprjdt-gantt.component.scss']
})
export class PmprjdtGanttComponent implements OnInit, OnChanges, OnDestroy {
    @Input() pageKey = '';

    // ---- Settings ----
    companyId = '01';
    projectId = '';   // leave empty to load all projects
    readonly apiUrl = 'https://webapi.siiwii.net/app.publish/api/DictionaryTable/GetTableData';
    readonly pageSize = 100;

    // ---- Gantt settings ----
    readonly dateFormat = 'dd MMM yyyy';
    readonly toolbar = ['ExpandAll', 'CollapseAll', 'ZoomIn', 'ZoomOut', 'ZoomToFit'];
    readonly taskFields = {
        id: 'id', name: 'name', startDate: 'startDate', endDate: 'endDate',
        duration: 'duration', progress: 'progress', child: 'children'
    };

    readonly scales: Scale[] = ['Day', 'Month', 'Quarter', 'Year'];
    private readonly timelines: Record<Scale, TimelineSettingsModel> = {
        Day: { topTier: { unit: 'Month', format: 'MMM yyyy' }, bottomTier: { unit: 'Day', format: 'dd' } },
        Month: { topTier: { unit: 'Year', format: 'yyyy' }, bottomTier: { unit: 'Month', format: 'MMM' } },
        Quarter: {
            topTier: { unit: 'Year', format: 'yyyy' },
            bottomTier: {
                unit: 'Month', count: 3,
                formatter: (date: Date) => 'Q' + (Math.floor(date.getMonth() / 3) + 1)
            }
        },
        Year: { topTier: { unit: 'None' }, bottomTier: { unit: 'Year', format: 'yyyy' } }
    };
    scale: Scale = 'Month';
    timelineSettings = this.timelines.Month;
    timelineStart: Date | null = null;

    // ---- Screen state ----
    tasks: Task[] = [];
    loading = false;
    error = '';
    totalCount = 0;

    // ---- Paging ----
    private currentSkip = 0;
    nextSkip: number | null = null;
    previousSkips: number[] = [];

    private initialized = false;
    private request?: Subscription;

    constructor(private readonly http: HttpClient) {}

    ngOnInit(): void {
        this.initialized = true;
        this.reload();
    }

    ngOnChanges(): void {
        if (this.initialized) {
            this.reload();
        }
    }

    ngOnDestroy(): void {
        this.request?.unsubscribe();
    }

    // ==================== Buttons ====================

    setScale(scale: Scale): void {
        this.scale = scale;
        this.timelineSettings = { ...this.timelines[scale] };
    }

    reload(): void {
        this.tasks = [];
        this.totalCount = 0;
        this.nextSkip = null;
        this.loadPage(0, []);
    }

    next(): void {
        if (this.nextSkip !== null) {
            this.loadPage(this.nextSkip, [...this.previousSkips, this.currentSkip]);
        }
    }

    previous(): void {
        if (this.previousSkips.length) {
            const history = [...this.previousSkips];
            const skip = history.pop() as number;
            this.loadPage(skip, history);
        }
    }

    // ==================== API ====================

    private loadPage(skip: number, history: number[]): void {
        const company = this.companyId.trim();
        const project = this.projectId.trim();

        if (!company) {
            this.error = 'Enter a company code.';
            return;
        }
        // The project goes into a SQL-like filter, so only allow safe characters.
        if (project && !/^[A-Za-z0-9_-]{1,6}$/.test(project)) {
            this.error = 'Project ID can have up to 6 letters, digits, "_" or "-".';
            return;
        }

        let params = new HttpParams()
            .set('CompanyID', company)
            .set('tableName', 'PMPRJDT')
            .set('whereCondition', project ? `CPRJ_ID='${project}'` : '1=1')
            .set('fields', FIELDS.join(','))
            .set('pageSize', this.pageSize)
            .set('skip', skip);

        if (this.pageKey.trim()) {
            params = params.set('pageKey', this.pageKey.trim());
        }

        this.error = '';
        this.loading = true;
        this.request?.unsubscribe();
        this.request = this.http.get<ApiPage>(this.apiUrl, { params })
            .pipe(finalize(() => (this.loading = false)))
            .subscribe({
                next: page => this.showPage(page, skip, history),
                error: error => (this.error = this.getErrorText(error))
            });
    }

    private showPage(page: ApiPage, skip: number, history: number[]): void {
        try {
            this.tasks = this.buildTasks(page.Items);
        } catch (error) {
            this.error = error instanceof Error ? error.message : 'Could not read the schedule rows.';
            return;
        }

        this.currentSkip = skip;
        this.previousSkips = history;
        this.totalCount = page.TotalCount;
        this.nextSkip = page.NextSkip;
        this.timelineStart = this.getTimelineStart(this.tasks);
    }

    private getErrorText(error: unknown): string {
        if (!(error instanceof HttpErrorResponse)) {
            return 'Could not load the schedule.';
        }
        if (error.status === 0) {
            return 'Cannot reach the API. Check the network and the API CORS settings.';
        }
        const serverMessage = typeof error.error === 'string' ? error.error : error.error?.message;
        return `Request failed (HTTP ${error.status}).` + (serverMessage ? ' ' + serverMessage : '');
    }

    // ==================== Rows -> Gantt tasks ====================

    private buildTasks(items: unknown[][]): Task[] {
        if (!Array.isArray(items)) {
            throw new Error('The API must return an "Items" array.');
        }

        const projects = new Map<string, Task>();
        let nextId = 0;

        for (const values of items) {
            if (!Array.isArray(values) || values.length !== FIELDS.length) {
                throw new Error('Each row must have one value per requested field, in the same order.');
            }

            // Turn [a, b, c] into { CPRJ_TYP: a, CPRJ_ID: b, ... }
            const row: Record<string, unknown> = {};
            FIELDS.forEach((field, index) => (row[field] = values[index]));

            // One parent task per project (and style).
            const groupKey = [row.CPRJ_TYP, row.CPRJ_ID, row.CSTYLE].join('|');
            let project = projects.get(groupKey);
            if (!project) {
                project = { id: ++nextId, name: this.getProjectName(row), children: [] };
                projects.set(groupKey, project);
            }
            project.children!.push(this.buildOperation(row, ++nextId));
        }

        const result = [...projects.values()];
        result.forEach(project => project.children!.sort((a, b) => this.compareOperations(a, b)));
        return result;
    }

    private getProjectName(row: Record<string, unknown>): string {
        const id = this.text(row.CPRJ_ID);
        const type = this.text(row.CPRJ_TYP);
        const style = this.text(row.CSTYLE);

        let name = 'Project ' + id;
        if (type) {
            name += ` (${type})`;
        }
        if (style && !/^\*+$/.test(style)) {   // "***" means "no style"
            name += ` / Style ${style}`;
        }
        return name;
    }

    private buildOperation(row: Record<string, unknown>, id: number): Task {
        const [startDate, endDate] = this.pickDates(row);
        const actualStart = this.date(row.DACT_STRT);
        const actualFinish = this.date(row.DACT_FNSH);

        // Zero duration and same start and end day = milestone (shown as a diamond).
        const isMilestone = this.number(row.NEST_DUR) === 0
            && !!startDate && !!endDate && startDate.getTime() === endDate.getTime();

        const operationId = this.text(row.COPRT_ID);
        const progress = this.number(row.NPRC_COMP) ?? 0;

        return {
            id,
            name: this.text(row.COPRT_DSC) || operationId,
            operationId,
            owner: this.text(row.COPRT_RES),
            calendarId: this.text(row.CCAL_ID),
            categorySequence: this.text(row.CCTG_SEQ),
            operationSequence: this.text(row.COPRT_SEQ),
            startDate,
            endDate,
            duration: isMilestone ? 0 : undefined,
            actualStart,
            actualFinish,
            progress: Math.min(100, Math.max(0, progress))
        };
    }

    /** Use calculated dates first, then estimated, then actual. Prefer a complete, valid range. */
    private pickDates(row: Record<string, unknown>): DateRange {
        const ranges: DateRange[] = [
            [this.date(row.DCLC_STRT), this.date(row.DCLC_FNSH)],
            [this.date(row.DEST_STRT), this.date(row.DEST_FNSH)],
            [this.date(row.DACT_STRT), this.date(row.DACT_FNSH)]
        ];

        const complete = ranges.find(([start, end]) => start && end && end >= start);
        if (complete) {
            return complete;
        }

        const partial = ranges.find(([start, end]) => start || end);
        if (!partial) {
            return [null, null];
        }

        const [start, end] = partial;
        return [start, start && end && end < start ? null : end];
    }

    private compareOperations(a: Task, b: Task): number {
        const byCategory = (a.categorySequence ?? '').localeCompare(b.categorySequence ?? '', undefined, { numeric: true });
        return byCategory || (a.operationSequence ?? '').localeCompare(b.operationSequence ?? '', undefined, { numeric: true });
    }

    /** The timeline starts on 1 January of the earliest year, so Quarter view looks tidy. */
    private getTimelineStart(projects: Task[]): Date | null {
        const years = projects
            .flatMap(project => project.children ?? [])
            .flatMap(task => [task.startDate, task.endDate])
            .filter((value): value is Date => value instanceof Date)
            .map(date => date.getFullYear());

        return years.length ? new Date(Math.min(...years), 0, 1) : null;
    }

    // ==================== Small helpers ====================

    private text(value: unknown): string {
        return typeof value === 'string' ? value.trim() : '';
    }

    private number(value: unknown): number | null {
        if (value === null || value === '' || (typeof value !== 'number' && typeof value !== 'string')) {
            return null;
        }
        const result = Number(value);
        return Number.isFinite(result) ? result : null;
    }

    /** Reads "2026-03-15" or "2026-03-15T00:00:00" as a local calendar day. Empty/placeholder dates give null. */
    private date(value: unknown): Date | null {
        const day = this.text(value).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day === '1900-01-01' || day === '0001-01-01') {
            return null;
        }

        const [year, month, dayOfMonth] = day.split('-').map(Number);
        const result = new Date(year, month - 1, dayOfMonth);

        // Reject impossible dates such as 2026-02-31.
        const isReal = result.getFullYear() === year
            && result.getMonth() === month - 1
            && result.getDate() === dayOfMonth;
        return isReal ? result : null;
    }
}