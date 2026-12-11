import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { AppConsts } from '@shared/AppConsts';
import { finalize, map, Subscription } from 'rxjs';
import { GanttModule, TimelineSettingsModel, ToolbarService } from '@syncfusion/ej2-angular-gantt';

type Scale = 'Day' | 'Month' | 'Quarter' | 'Year';

// GetTableStructure excerpt. The dictionary is alphabetical and supplies column labels.
const TABLE_STRUCTURE = [
    { Name: 'CCAL_ID', Description: 'Calender Id', DataType: 'C', DataTypeName: 'Character', Width: 4, Decimal: 0 },
    { Name: 'COPRT_DSC', Description: 'Operation Description', DataType: 'C', DataTypeName: 'Character', Width: 40, Decimal: 0 },
    { Name: 'COPRT_ID', Description: 'Operation ID', DataType: 'C', DataTypeName: 'Character', Width: 5, Decimal: 0 },
    { Name: 'COPRT_RES', Description: 'Operation responsible', DataType: 'C', DataTypeName: 'Character', Width: 10, Decimal: 0 },
    { Name: 'CPRJ_ID', Description: 'Project ID', DataType: 'C', DataTypeName: 'Character', Width: 6, Decimal: 0 },
    { Name: 'NPRC_COMP', Description: 'Percentage complete', DataType: 'N', DataTypeName: 'Numeric', Width: 3, Decimal: 0 }
] as const;

// Named tuple produced by the positional response adapter below.
type PmprjdtRow = readonly [
    projectType: string, projectId: string, style: string, categorySequence: string,
    operationSequence: string, operationId: string, description: string, owner: string,
    calendar: string,
    estimatedStart: string, estimatedFinish: string, actualStart: string,
    actualFinish: string, estimatedDuration: number, progress: number
];

interface PmprjdtPage {
    Items: unknown[][];
    TotalCount: number;
    NextSkip: number | null;
}

type PmprjdtResponse = PmprjdtPage | { result: PmprjdtPage };

const PAGE_COLUMN = {
    projectType: 0, projectId: 1, style: 2, categorySequence: 3,
    operationSequence: 5, code: 6, description: 7, calendar: 8,
    estimatedDuration: 10, owner: 12, estimatedStart: 15, estimatedFinish: 16,
    actualStart: 17, actualFinish: 18, progress: 11
} as const;

function decodePage(response: PmprjdtResponse, skipCount: number) {
    const page = 'result' in response ? response.result : response;
    if (!page || !Array.isArray(page.Items) || !Number.isSafeInteger(page.TotalCount)
        || page.TotalCount < 0 || (page.NextSkip !== null
            && (!Number.isSafeInteger(page.NextSkip) || page.NextSkip <= skipCount))) {
        throw new Error('Unexpected PMPRJDT pagination response.');
    }

    const rows = page.Items.map((row, index): PmprjdtRow => {
        if (!Array.isArray(row) || row.length <= PAGE_COLUMN.actualFinish) {
            throw new Error('Unexpected PMPRJDT column layout in row ' + (index + 1) + '.');
        }

        const text = (column: number): string => {
            const value = row[column];
            return typeof value === 'string' ? value.trim() : '';
        };
        const number = (column: number): number => {
            const value = row[column];
            const parsed = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
            return Number.isFinite(parsed) ? parsed : NaN;
        };
        const col = PAGE_COLUMN;
        const project = text(col.projectId);
        const code = text(col.code);
        if (!project || !code) {
            throw new Error('Missing project or operation code in row ' + (index + 1) + '.');
        }

        return [
            text(col.projectType), project, text(col.style), text(col.categorySequence),
            text(col.operationSequence), code, text(col.description), text(col.owner),
            text(col.calendar),
            text(col.estimatedStart), text(col.estimatedFinish), text(col.actualStart),
            text(col.actualFinish), number(col.estimatedDuration), number(col.progress)
        ];
    });

    return { rows, totalCount: page.TotalCount, nextSkip: page.NextSkip };
}

const DEMO_THUMBNAILS = {
    ACT01: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAdUlEQVR42mP88OoXAy0BEwONwagFoxZQDlhwSbSGL0fmFnWEoCnoq1iDJlK9MpJYH6CZTiTAqouJWqbj0juaikaABYyY9cH3+78pMZFTkXWgczJmFiUJoOXn0VQ0agFNLMBab5CXRnH6gDw7sOpiHG06Dn8LANUvIO0KntH1AAAAAElFTkSuQmCC',
    ACT02: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAZUlEQVR42mP88OoXAy0BEwONwagFBAELfmn/jgXEmLKxIoEcHxBpOn6VTJSbjl/9sI9kCDjQm4pLyqF49lDwAUFnjuScPBrJo5E8GsmjlT5eC/DU4ySpZyKvrUC8SsbRtumAWwAAiaMh38dAmKkAAAAASUVORK5CYII='
} as const;

interface GanttRow {
    id: number;
    name: string;
    operationCode?: string;
    responsible?: string;
    calendar?: string;
    startDate?: Date | null;
    endDate?: Date | null;
    duration?: number;
    progress?: number;
    estimatedDuration?: number;
    resourceIds?: number[];
    isMilestone?: boolean;
    predecessor?: string;
    thumbnailUrl?: string;
    children?: GanttRow[];
}

function readDate(value: string, hour: number): Date | null {
    const day = value.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day === '1900-01-01') {
        return null;
    }

    const [year, month, date] = day.split('-').map(Number);
    return new Date(year, month - 1, date, hour);
}

interface GanttResource {
    id: number;
    name: string;
}

function makeGanttRows(
    rows: PmprjdtRow[],
    resources: GanttResource[],
    includeDemo: boolean
): GanttRow[] {
    const projects = new Map<string, GanttRow & { children: GanttRow[] }>();
    let id = 0;
    const orderedRows = [...rows].sort((a, b) =>
        a[1].localeCompare(b[1]) || a[3].localeCompare(b[3]) || a[4].localeCompare(b[4])
    );

    for (const row of orderedRows) {
        const [projectType, projectId, style, , , code, description, owner, calendar,
            estimatedStart, estimatedFinish,
            actualStart, actualFinish, estimatedDuration, progress] = row;
        const styleCode = style.trim();
        const key = [projectType, projectId, styleCode].join(':');

        let project = projects.get(key);
        if (!project) {
            const styleLabel = styleCode && !/^\*+$/.test(styleCode) ? ' / Style ' + styleCode : '';
            project = { id: ++id, name: 'Project ' + projectId + styleLabel, children: [] };
            projects.set(key, project);
        }

        const ranges = [[estimatedStart, estimatedFinish], [actualStart, actualFinish]]
            .map(([start, finish]) => ({ start: readDate(start, 8), finish: readDate(finish, 17) }));
        const selected = ranges.find(range => range.start && range.finish && range.start <= range.finish)
            ?? ranges.find(range => range.start || range.finish);
        const startDate = selected?.start ?? null;
        const finish = selected?.finish ?? null;
        const endDate = startDate && finish && finish < startDate ? null : finish;
        const isMilestone = estimatedDuration === 0 && startDate !== null && endDate !== null
            && startDate.toDateString() === endDate.toDateString();
        const operationCode = code.trim();
        const responsible = owner.trim();
        const resource = resources.find(item => item.name === responsible);
        const predecessor = includeDemo && projectId === '030015' && operationCode === 'ACT02'
            ? project.children.find(task => task.operationCode === 'ACT01')
            : undefined;
        const thumbnailUrl = includeDemo && projectId === '030015'
            ? DEMO_THUMBNAILS[operationCode as keyof typeof DEMO_THUMBNAILS]
            : undefined;

        project.children.push({
            id: ++id,
            name: description.trim() || operationCode,
            operationCode,
            responsible,
            calendar,
            startDate,
            endDate: isMilestone ? startDate : endDate,
            duration: isMilestone ? 0 : undefined,
            estimatedDuration: Number.isFinite(estimatedDuration) ? estimatedDuration : undefined,
            isMilestone,
            progress: Number.isFinite(progress) ? Math.max(0, Math.min(100, progress)) : 0,
            resourceIds: resource ? [resource.id] : [],
            predecessor: predecessor ? predecessor.id + 'FS' : undefined,
            thumbnailUrl
        });
    }

    return [...projects.values()];
}

@Component({
    selector: 'app-pmprjdt-gantt',
    providers: [ToolbarService],
    templateUrl: './pmprjdt-gantt.component.html'
})
export class PmprjdtGanttComponent implements OnInit, OnDestroy {
    showDemo = false;
    resourceView = false;
    rows: GanttRow[] = [];
    chartRows: GanttRow[] = [];
    resources: GanttResource[] = [];
    totalOperations = 0;
    loading = false;
    error = '';
    private pageRows: PmprjdtRow[] = [];
    private skipCount = 0;
    nextSkip: number | null = null;
    previousOffsets: number[] = [];
    private request?: Subscription;

    readonly resourceFields = { id: 'id', name: 'name' };
    readonly labelSettings = { leftLabel: 'name' };
    readonly columnLabels = Object.fromEntries(
        TABLE_STRUCTURE.map(field => [field.Name, field.Description])
    );
    readonly dateFormat = 'dd MMM yyyy';
    readonly taskFields = {
        id: 'id', name: 'name', child: 'children',
        startDate: 'startDate', endDate: 'endDate',
        duration: 'duration', progress: 'progress', milestone: 'isMilestone',
        dependency: 'predecessor', resourceInfo: 'resourceIds'
    };
    readonly toolbar: string[] = ['ExpandAll', 'CollapseAll', 'ZoomIn', 'ZoomOut', 'ZoomToFit'];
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
    scale: Scale = 'Day';
    timelineSettings = this.timelines.Day;

    constructor(private readonly http: HttpClient) {}

    ngOnInit(): void {
        this.loadPage(0, []);
    }

    ngOnDestroy(): void {
        this.request?.unsubscribe();
    }

    reload(): void {
        this.loadPage(this.skipCount, this.previousOffsets);
    }

    nextPage(): void {
        if (this.nextSkip !== null) {
            this.loadPage(this.nextSkip, [...this.previousOffsets, this.skipCount]);
        }
    }

    previousPage(): void {
        const previous = this.previousOffsets[this.previousOffsets.length - 1];
        if (previous !== undefined) {
            this.loadPage(previous, this.previousOffsets.slice(0, -1));
        }
    }

    private loadPage(skipCount: number, previousOffsets: number[]): void {
        if (this.loading) {
            return;
        }

        this.loading = true;
        this.error = '';
        const baseUrl = AppConsts.remoteServiceBaseUrl.replace(/\/+$/, '');
        const url = baseUrl + '/api/services/app/ErpDictionaryTable/GetPmprjdtPage';

        this.request = this.http.get<PmprjdtResponse>(url, { params: { skipCount: String(skipCount) } })
            .pipe(
                map(response => decodePage(response, skipCount)),
                finalize(() => this.loading = false)
            )
            .subscribe({
                next: page => {
                    this.pageRows = page.rows;
                    this.resources = [...new Set(page.rows.map(row => row[7]).filter(Boolean))]
                        .map((name, index) => ({ id: index + 1, name }));
                    this.totalOperations = page.totalCount;
                    this.nextSkip = page.nextSkip;
                    this.skipCount = skipCount;
                    this.previousOffsets = previousOffsets;
                    this.refreshRows();
                },
                error: (error: unknown) => {
                    this.error = error instanceof Error ? error.message : 'Unable to load PMPRJDT operations.';
                }
            });
    }

    setView(resourceView: boolean): void {
        this.resourceView = resourceView;
        this.refreshRows();
    }

    setDemo(showDemo: boolean): void {
        this.showDemo = showDemo;
        this.refreshRows();
    }

    private refreshRows(): void {
        this.rows = makeGanttRows(this.pageRows, this.resources, this.showDemo);
        this.chartRows = this.resourceView ? this.rows.flatMap(row => row.children ?? []) : this.rows;
    }

    setScale(scale: Scale): void {
        this.scale = scale;
        this.timelineSettings = { ...this.timelines[scale] };
    }
}
