import {
    Component,
    EventEmitter,
    Input,
    Output,
    OnInit,
    AfterViewInit,
    OnDestroy,
    ElementRef,
    ViewChild,
    ChangeDetectorRef,
    HostListener,
    OnChanges,
    SimpleChanges
} from '@angular/core';

import { CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';

import Moveable from 'moveable';
import Selecto from 'selecto';
import jsPDF from 'jspdf';

import { ProductCatalogueReportParams } from '../../models/product-Catalogue-Report-Params';

import {
    CatalogueDesign,
    CataloguePage,
    CatalogueElement,
    CatalogueProduct,
    A4_WIDTH,
    A4_HEIGHT,
    createCatalogueId,
    createDefaultProductSettings
} from '../../models/catalogue-designer.model';

import { CatalogueDesignerPdfService } from '../../services/catalogue-designer-pdf.service';
import { domToPng } from 'modern-screenshot';


type CataloguePaperSize = 'A3' | 'A4' | 'A5' | 'Letter';
type CatalogueOrientation = 'portrait' | 'landscape';

// All additions are optional. Existing CatalogueDesign JSON and parent inputs/outputs remain compatible.
type ShapeType = 'rectangle' | 'roundedRectangle' | 'circle' | 'ellipse' |
    'triangle' | 'diamond' | 'hexagon' | 'star' | 'arrow' | 'line';
type ImageFit = 'contain' | 'cover' | 'fill';
type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
type DesignerElement = CatalogueElement & {
    shapeType?: ShapeType;
    fontFamily?: string;
    fontStyle?: 'normal' | 'italic';
    textDecoration?: 'none' | 'underline' | 'line-through';
    lineHeight?: number;
    letterSpacing?: number;
    imageFit?: ImageFit;
    imageBorderWidth?: number;
    imageBorderColor?: string;
    imageRadius?: number;
    groupId?: string;
    locked?: boolean;
    layerName?: string;
    hidden?: boolean;
    opacity?: number;
    shadowEnabled?: boolean;
    shadowColor?: string;
    shadowX?: number;
    shadowY?: number;
    shadowBlur?: number;
    strokeColor?: string;
    strokeWidth?: number;
    flipX?: boolean;
    flipY?: boolean;
    cropX?: number;
    cropY?: number;
    cropZoom?: number;
    lockAspectRatio?: boolean;
    imageOverrideUrl?: string;
    textDirection?: 'auto' | 'ltr' | 'rtl';
};
type GuideAxis = 'x' | 'y';
type DesignerGuide = { id: string; axis: GuideAxis; position: number };
type GuideDrag = DesignerGuide & { pageId: string; pointerId: number; inside: boolean };
type DesignerPage = Omit<CataloguePage, 'elements'> & {
    elements: DesignerElement[];
    guides?: DesignerGuide[];
    safeMargin?: number;
};
type PageNumberSettings = {
    enabled: boolean;
    skipCover: boolean;
    position: 'left' | 'center' | 'right';
    format: 'number' | 'total';
    color: string;
};
type ExportScope = 'all' | 'current' | 'selected' | 'range';
type DesignerDesign = Omit<CatalogueDesign, 'pages'> & {
    pages: DesignerPage[];
    pageNumbering?: PageNumberSettings;
};
type HistoryEntry = { json: string; pageIndex: number };
type Bounds = { left: number; right: number; top: number; bottom: number; width: number; height: number };

@Component({
    selector: 'app-catalogue-designer',
    templateUrl: './catalogue-designer.component.html',
    styleUrls: ['./catalogue-designer.component.scss']
})
export class CatalogueDesignerComponent
    implements OnInit, OnChanges, AfterViewInit, OnDestroy {

    @Input() printInfoParam: ProductCatalogueReportParams;
    @Input() products: CatalogueProduct[] = [];
    @Input() initialDesign: CatalogueDesign;

    @Output() previous = new EventEmitter<void>();
    @Output() designChanged = new EventEmitter<CatalogueDesign>();

    @ViewChild('designerRoot') designerRoot: ElementRef<HTMLDivElement>;
    @ViewChild('workspace') workspace: ElementRef<HTMLDivElement>;
    @ViewChild('pageCanvas') pageCanvas: ElementRef<HTMLDivElement>;
    @ViewChild('pageStrip') pageStrip: ElementRef<HTMLDivElement>;
    @ViewChild('printRoot') printRoot: ElementRef<HTMLDivElement>;

    design: DesignerDesign;
    productsById: { [id: number]: CatalogueProduct } = {};

    activePageIndex = 0;
    selectedIds: string[] = [];
    editingTextId: string = null;

    searchText = '';
    showGrid = false;
    showLayers = true;
    showRulers = true;
    showGuides = true;
    showSafeArea = true;
    snapToPageGuides = true;
    alignToMargins = false;
    guideDrag: GuideDrag = null;
    contextMenu: { x: number; y: number } = null;
    exportScope: ExportScope = 'all';
    exportRange = '';
    selectedExportPageIds = new Set<DesignerPage['id']>();
    private pageScrollFrame = 0;
    private productImageCache = new WeakMap<DesignerElement, {
        source: CatalogueProduct; url: string; product: CatalogueProduct
    }>();
    readonly pageAlignments: { value: Alignment; label: string }[] = [
        { value: 'left', label: 'Left' }, { value: 'center', label: 'Center' },
        { value: 'right', label: 'Right' }, { value: 'top', label: 'Top' },
        { value: 'middle', label: 'Middle' }, { value: 'bottom', label: 'Bottom' }
    ];
    zoom = 1;
    private fitPageEnabled = false;
    readonly shapes: { value: ShapeType; label: string; glyph: string }[] = [
        { value: 'rectangle', label: 'Rectangle', glyph: '▰' },
        { value: 'roundedRectangle', label: 'Rounded rectangle', glyph: '▢' },
        { value: 'circle', label: 'Circle', glyph: '●' },
        { value: 'ellipse', label: 'Ellipse', glyph: '⬭' },
        { value: 'triangle', label: 'Triangle', glyph: '▲' },
        { value: 'diamond', label: 'Diamond', glyph: '◆' },
        { value: 'hexagon', label: 'Hexagon', glyph: '⬢' },
        { value: 'star', label: 'Star', glyph: '★' },
        { value: 'arrow', label: 'Arrow', glyph: '➜' },
        { value: 'line', label: 'Line', glyph: '━' }
    ];
    readonly fontFamilies = [
        { label: 'Default', value: 'inherit' },
        { label: 'Arial', value: 'Arial, sans-serif' },
        { label: 'Verdana', value: 'Verdana, sans-serif' },
        { label: 'Georgia', value: 'Georgia, serif' },
        { label: 'Times New Roman', value: '"Times New Roman", serif' },
        { label: 'Courier New', value: '"Courier New", monospace' },
        { label: 'Tahoma (Arabic)', value: 'Tahoma, Arial, sans-serif' },
        { label: 'Noto Sans Arabic (included)', value: '"Catalogue Noto Sans Arabic", Tahoma, Arial, sans-serif' }
    ];
    private undoStack: HistoryEntry[] = [];
    private redoStack: HistoryEntry[] = [];
    private lastHistory: HistoryEntry;
    private clipboard: DesignerElement[] = [];
    private pasteCount = 0;
    private selecto: Selecto;
    private rectFrame = 0;
    private resizeObserver: ResizeObserver;

    isExporting = false;
    exportError = '';

    // New fields
showProducts = true;
showProperties = true;
exportMenuOpen = false;

// Close the export menu when clicking elsewhere
@HostListener('document:click')
closeExportMenu(): void {
    this.exportMenuOpen = false;
    this.contextMenu = null;
}

    readonly paperSizes: { value: CataloguePaperSize; label: string; width: number; height: number }[] = [
        { value: 'A3', label: 'A3', width: 1123, height: 1587 },
        { value: 'A4', label: 'A4', width: A4_WIDTH, height: A4_HEIGHT },
        { value: 'A5', label: 'A5', width: 559, height: 794 },
        { value: 'Letter', label: 'US Letter', width: 816, height: 1056 }
    ];

    readonly productToggles = [
        { key: 'showImage', label: 'Image' },
        { key: 'showName', label: 'Name' },
        { key: 'showCode', label: 'Code' },
        { key: 'showPrice', label: 'Price' },
        { key: 'showDescription', label: 'Description' },
        { key: 'showSizes', label: 'Sizes' },
        { key: 'showColors', label: 'Colors' }
    ] as const;

    private moveable: Moveable;
    private selectionVersion = 0;
    productDragActive = false;
    private imageReader: FileReader;
    private destroyed = false;

    constructor(
        private cdr: ChangeDetectorRef,
        private pdfService: CatalogueDesignerPdfService
    ) {}

    // ==========================================
    // Lifecycle
    // ==========================================

    ngOnInit(): void {

        this.indexProducts();

        this.design = this.initialDesign?.pages?.length
            ? JSON.parse(JSON.stringify(this.initialDesign))
            : {
                version: 1,
                name: this.printInfoParam?.reportTitle || 'My Catalogue',
                pages: [this.createPage()]
            };
        this.restorePageNumberDefaults();
        this.lastHistory = this.snapshot();
    }

    ngOnChanges(changes: SimpleChanges): void {
        if (changes.products) { this.indexProducts(); }
    }

    private indexProducts(): void {
        this.productsById = {};
        (this.products || []).forEach(product => this.productsById[product.id] = product);
    }

    ngAfterViewInit(): void {
        this.initializeMoveable();
        this.initializeSelecto();
        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => {
                if (this.fitPageEnabled) { this.fitPage(); }
                else { this.scheduleRect(); }
            });
            this.resizeObserver.observe(this.workspace.nativeElement);
        }

        setTimeout(() => this.fitPage());
    }

    ngOnDestroy(): void {

        this.destroyed = true;
        this.cancelGuide();
        this.selectionVersion++;
        cancelAnimationFrame(this.rectFrame);
        cancelAnimationFrame(this.pageScrollFrame);
        this.resizeObserver?.disconnect();
        this.selecto?.destroy();
        this.moveable?.destroy();

        if (this.imageReader?.readyState === 1) {
            this.imageReader.abort();
        }
    }

    // ==========================================
    // Getters
    // ==========================================

    get activePage(): DesignerPage {
        return this.design?.pages[this.activePageIndex];
    }

    get pageOrientation(): CatalogueOrientation {
        return this.activePage.width > this.activePage.height ? 'landscape' : 'portrait';
    }

    get pagePaperSize(): CataloguePaperSize | 'custom' {
        const width = Math.min(this.activePage.width, this.activePage.height);
        const height = Math.max(this.activePage.width, this.activePage.height);
        return this.paperSizes.find(size =>
            Math.abs(size.width - width) <= 1 && Math.abs(size.height - height) <= 1
        )?.value || 'custom';
    }

    get pageSizeLabel(): string {
        const size = this.paperSizes.find(item => item.value === this.pagePaperSize);
        return `${size?.label || 'Custom'} — ${this.pageOrientation === 'portrait' ? 'Portrait' : 'Landscape'}`;
    }

    changePaperSize(size: CataloguePaperSize): void {
        const paper = this.paperSizes.find(item => item.value === size);
        if (!paper) { return; }
        const landscape = this.pageOrientation === 'landscape';
        this.resizePage(landscape ? paper.height : paper.width,
                        landscape ? paper.width : paper.height);
    }

    changePageOrientation(orientation: CatalogueOrientation): void {
        if (orientation === this.pageOrientation) { return; }
        this.resizePage(this.activePage.height, this.activePage.width);
    }

    private resizePage(width: number, height: number): void {
        if (this.isExporting || !this.activePage) { return; }
        this.clearSelection();
        const page = this.activePage;
        page.width = width;
        page.height = height;
        page.guides = (page.guides || []).filter(guide => guide.position <= (guide.axis === 'x' ? width : height));
        page.safeMargin = this.safeMargin;

        // Preserve element sizes and rotation. Move elements into the new page
        // where possible; oversized or rotated elements may still be clipped.
        const visited = new Set<string>();
        page.elements.forEach(element => {
            if (visited.has(element.id)) { return; }
            const unit = this.elementsInUnit(element);
            unit.forEach(item => visited.add(item.id));
            if (unit.some(item => item.locked)) { return; }
            const b = this.bounds(unit);
            const dx = b.width > width ? -b.left : Math.max(-b.left, Math.min(0, width - b.right));
            const dy = b.height > height ? -b.top : Math.max(-b.top, Math.min(0, height - b.bottom));
            this.translateUnit(unit, dx, dy);
        });
        this.emitDesign();
        this.refreshTargets();
        if (this.fitPageEnabled) { this.fitPage(); }
    }

    get filteredProducts(): CatalogueProduct[] {

        const search = this.searchText.trim().toLowerCase();

        if (!search) {
            return this.products;
        }

        return this.products.filter(product =>
            product.name?.toLowerCase().includes(search) ||
            product.code?.toLowerCase().includes(search)
        );
    }

    // ==========================================
    // Pages
    // ==========================================

    private createPage(): DesignerPage {
        return {
            id: createCatalogueId(),
            width: this.activePage?.width ?? A4_WIDTH,
            height: this.activePage?.height ?? A4_HEIGHT,
            background: '#ffffff',
            elements: []
        };
    }

    addPage(): void {
        this.clearSelection();
        this.design.pages.push(this.createPage());
        this.activePageIndex = this.design.pages.length - 1;
        this.emitDesign();
        this.pageChanged();
    }

    selectPage(index: number): void {
        if (this.isExporting || !Number.isInteger(index) || index < 0 ||
            index >= this.design.pages.length) { return; }
        if (index === this.activePageIndex) {
            this.revealActivePage();
            return;
        }
        this.clearSelection();
        this.activePageIndex = index;
        if (this.lastHistory) { this.lastHistory.pageIndex = index; }
        this.pageChanged();
    }

    duplicatePage(): void {

        this.clearSelection();

        const page: DesignerPage = JSON.parse(JSON.stringify(this.activePage));

        page.id = createCatalogueId();
        page.elements = this.cloneElements(page.elements, false);

        this.design.pages.splice(this.activePageIndex + 1, 0, page);
        this.activePageIndex++;
        this.emitDesign();
        this.pageChanged();
    }

    deletePage(): void {

        if (this.design.pages.length <= 1) {
            return;
        }

        this.clearSelection();
        this.design.pages.splice(this.activePageIndex, 1);
        this.activePageIndex = Math.max(0, this.activePageIndex - 1);
        this.emitDesign();
        this.pageChanged();
    }

    // Reorder design pages, not the live canvas DOM. Retain the active
    // page by ID and commit through the existing undo/redo history.
    onPageReorder(event: CdkDragDrop<DesignerPage[]>): void {
        if (!event.isPointerOverContainer ||
            event.previousContainer.id !== event.container.id) { return; }
        this.movePage(event.previousIndex, event.currentIndex);
    }

    onPageReorderKeyDown(event: KeyboardEvent, index: number): void {
        // Keyboard alternative to dragging a page button.
        if (!(event.ctrlKey || event.metaKey) || !event.shiftKey ||
            (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) { return; }
        event.preventDefault();
        event.stopPropagation();
        this.movePage(index, index + (event.key === 'ArrowLeft' ? -1 : 1));
    }

    private movePage(from: number, to: number): void {
        const pages = this.design?.pages;
        if (this.isExporting || this.destroyed || !pages || !this.activePage ||
            from === to || from < 0 || to < 0 ||
            from >= pages.length || to >= pages.length) { return; }

        const activeId = this.activePage.id;
        this.clearSelection();
        moveItemInArray(pages, from, to);
        this.activePageIndex = pages.findIndex(page => page.id === activeId);
        this.emitDesign();
        this.pageChanged();
    }

    // ==========================================
    // Product drag and drop
    // ==========================================

    // CDK owns the sidebar gesture and preview only. The placed card remains
    // a normal design element, so Moveable and Selecto keep working as before.
    onProductDragStarted(): void {
        this.productDragActive = true;
        this.clearSelection();
    }

    onProductDragEnded(): void {
        this.productDragActive = false;
    }

    onPageProductDrop(
        event: CdkDragDrop<DesignerElement[], CatalogueProduct[], CatalogueProduct>
    ): void {
        if (this.isExporting || this.destroyed || !this.activePage ||
            !event.isPointerOverContainer ||
            event.previousContainer.id === event.container.id) {
            return;
        }

        // Do not transfer or remove the product from the sidebar array.
        // Copy the existing product ID into a new layout element instead.
        const product = event.item.data;
        if (!product || !this.productsById[product.id]) { return; }

        const canvas = this.pageCanvas?.nativeElement;
        if (!canvas) { return; }
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) { return; }

        // getBoundingClientRect is viewport-relative; use client coordinates
        // from the native release event for both mouse and touch.
        const native = event.event;
        const point = 'changedTouches' in native
            ? native.changedTouches[0]
            : native;
        if (!point) { return; }

        const { clientX, clientY } = point;
        if (clientX < rect.left || clientX > rect.right ||
            clientY < rect.top || clientY > rect.bottom) {
            return;
        }

        // Undo the viewport zoom. addProduct already clamps the card to
        // the document bounds and records history through addElement().
        const x = (clientX - rect.left) * this.activePage.width / rect.width;
        const y = (clientY - rect.top) * this.activePage.height / rect.height;
        this.addProduct(this.productsById[product.id], x, y);
    }

    addProduct(product: CatalogueProduct, x = 40, y = 40): void {

        const width = 230;
        const height = 320;

        this.addElement({
            id: createCatalogueId(),
            type: 'product',
            productId: product.id,
            x: Math.max(0, Math.min(x, this.activePage.width - width)),
            y: Math.max(0, Math.min(y, this.activePage.height - height)),
            width,
            height,
            rotation: 0,
            zIndex: this.getNextZIndex(),
            settings: createDefaultProductSettings()
        });
    }

    // ==========================================
    // Add text / image / shape
    // ==========================================

    addText(): void {
        this.addElement({
            id: createCatalogueId(),
            type: 'text',
            x: 50,
            y: 50,
            width: 350,
            height: 80,
            rotation: 0,
            zIndex: this.getNextZIndex(),
            text: 'Enter your text',
            fontSize: 28,
            fontWeight: 'normal',
            color: '#222222',
            textAlign: 'left',
            fontFamily: 'inherit',
            fontStyle: 'normal',
            textDecoration: 'none',
            lineHeight: 1.3,
            letterSpacing: 0
        });
    }

    addShape(shapeType: ShapeType = 'rectangle'): void {
        if (!this.shapes.some(shape => shape.value === shapeType)) { return; }
        this.addElement({
            id: createCatalogueId(),
            type: 'shape',
            shapeType,
            x: 50,
            y: 100,
            width: 200,
            height: shapeType === 'circle' ? 200 : shapeType === 'line' ? 20 : 150,
            rotation: 0,
            zIndex: this.getNextZIndex(),
            background: '#4a0d4a'
        });
    }

    onImageSelected(event: Event): void {

        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];

        input.value = '';

        if (!file) {
            return;
        }

        const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

        if (!allowedTypes.includes(file.type)) {
            return;
        }

        if (file.size > 5 * 1024 * 1024) {
            this.exportError = 'Image must be smaller than 5 MB.';
            return;
        }

        if (this.imageReader?.readyState === 1) {
            this.imageReader.abort();
        }

        const pageId = this.activePage.id;

        this.imageReader = new FileReader();

        this.imageReader.onload = () => {

            const page = this.design.pages.find(item => item.id === pageId);

            if (this.destroyed || this.isExporting || !page) {
                return;
            }

            const element: DesignerElement = {
                id: createCatalogueId(),
                type: 'image',
                x: 50,
                y: 100,
                width: 300,
                height: 250,
                rotation: 0,
                zIndex: Math.max(0, ...page.elements.map(e => e.zIndex)) + 1,
                imageUrl: this.imageReader.result as string,
                imageFit: 'contain',
                imageBorderWidth: 0,
                imageBorderColor: '#333333',
                imageRadius: 0
            };

            if (this.activePage.id === pageId) {
                this.addElement(element);
            } else {
                page.elements.push(element);
                this.emitDesign();
            }
        };

        this.imageReader.readAsDataURL(file);
    }

    private addElement(element: DesignerElement): void {
        if (this.isExporting) { return; }
        this.activePage.elements.push(element);
        this.setSelection([element.id]);
        this.emitDesign();
    }

    // ==========================================
    // Selection, Moveable and Selecto
    // ==========================================

    get selectedElements(): DesignerElement[] {
        const ids = new Set(this.selectedIds);
        return (this.activePage?.elements || []).filter(element => ids.has(element.id));
    }

    get selectedElement(): DesignerElement | null {
        return this.selectedElements.length === 1 ? this.selectedElements[0] : null;
    }

    get editableSelection(): boolean {
        const selected = this.selectedElements;
        return !!selected.length && selected.every(element => !element.locked) && !this.isExporting;
    }

    get hasLockedSelection(): boolean {
        return this.selectedElements.some(element => element.locked);
    }

    get canGroup(): boolean { return this.editableSelection && this.selectionUnits().length > 1; }
    get canUngroup(): boolean { return this.editableSelection && this.selectedElements.some(e => !!e.groupId); }
    get canAlign(): boolean { return this.editableSelection && this.selectionUnits().length >= 2; }
    get canDistribute(): boolean { return this.editableSelection && this.selectionUnits().length >= 3; }

    isSelected(id: string): boolean { return this.selectedIds.includes(id); }

    private elementsInUnit(element: DesignerElement): DesignerElement[] {
        return element.groupId
            ? this.activePage.elements.filter(e => e.groupId === element.groupId)
            : [element];
    }

    private expandedIds(ids: string[]): string[] {
        const selected = new Set(ids);
        this.activePage.elements.forEach(e => {
            if (selected.has(e.id) && e.groupId) {
                this.elementsInUnit(e).forEach(child => selected.add(child.id));
            }
        });
        return this.activePage.elements.filter(e => selected.has(e.id)).map(e => e.id);
    }

    private pageTargets(): HTMLElement[] {
        return this.pageCanvas?.nativeElement
            ? Array.from(this.pageCanvas.nativeElement.querySelectorAll<HTMLElement>('.design-element'))
            : [];
    }

    private targetElement(target: HTMLElement | SVGElement): DesignerElement | undefined {
        return this.activePage?.elements.find(e => e.id === target.getAttribute('data-element-id'));
    }

    private initializeMoveable(): void {
        const workspace = this.workspace.nativeElement;
        this.moveable = new Moveable(workspace, {
            target: null,
            container: workspace,
            rootContainer: workspace,
            checkInput: true,
            dragArea: false,
            renderDirections: ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'],
            rotationPosition: 'top',
            draggable: true,
            resizable: true,
            rotatable: true,
            snappable: true,
            snapThreshold: 5,
            snapDirections: { top: true, left: true, bottom: true, right: true, center: true, middle: true },
            origin: false,
            keepRatio: false,
            throttleDrag: 0,
            throttleResize: 0,
            throttleRotate: 0
        });

        // Moveable events for both single targets and groups update the same JSON state.
        const blocked = (event: any): boolean =>
            !this.editableSelection || !!this.editingTextId ||
            !!(event.inputEvent?.ctrlKey || event.inputEvent?.metaKey || event.inputEvent?.shiftKey);
        const dragStart = (event: any) => {
            const element = this.targetElement(event.target);
            if (element && !element.locked) { event.set([element.x, element.y]); }
        };
        const resizeStart = (event: any) => {
            const element = this.targetElement(event.target);
            if (!element || element.locked) { return; }
            event.setMin([20, 20]);
            if (event.dragStart) { event.dragStart.set([element.x, element.y]); }
        };
        const rotateStart = (event: any) => {
            const element = this.targetElement(event.target);
            if (!element || element.locked) { return; }
            event.set(element.rotation || 0);
            if (event.dragStart) { event.dragStart.set([element.x, element.y]); }
        };
        const drag = (event: any) => {
            const element = this.targetElement(event.target);
            if (!element || element.locked) { return; }
            [element.x, element.y] = event.beforeTranslate;
            this.applyLiveTransform(event.target, element);
        };
        const resize = (event: any) => {
            const element = this.targetElement(event.target);
            if (!element || element.locked) { return; }
            element.width = Math.max(20, event.width);
            element.height = Math.max(20, event.height);
            [element.x, element.y] = event.drag.beforeTranslate;
            this.applyLiveTransform(event.target, element);
        };
        const rotate = (event: any) => {
            const element = this.targetElement(event.target);
            if (!element || element.locked) { return; }
            element.rotation = event.beforeRotate;
            [element.x, element.y] = event.drag.beforeTranslate;
            this.applyLiveTransform(event.target, element);
        };
        const finish = () => {
            this.emitDesign();     // One history entry per completed gesture.
            this.cdr.detectChanges();
            this.scheduleRect();
        };

        this.moveable.on('dragStart', event => {
            if (blocked(event)) { event.stopDrag(); return; }
            dragStart(event);
        });
        this.moveable.on('drag', drag);
        const finishDrag = (event: any) => {
            if (event.isDrag) { this.snapSelectionToGuides(); }
            finish();
        };
        this.moveable.on('dragEnd', finishDrag);

        this.moveable.on('resizeStart', event => {
            if (blocked(event)) { event.stopDrag(); return; }
            resizeStart(event);
        });
        this.moveable.on('resize', resize);
        this.moveable.on('resizeEnd', finish);

        this.moveable.on('rotateStart', event => {
            if (blocked(event)) { event.stopDrag(); return; }
            rotateStart(event);
        });
        this.moveable.on('rotate', rotate);
        this.moveable.on('rotateEnd', finish);

        this.moveable.on('dragGroupStart', event => {
            if (blocked(event)) { event.stopDrag(); return; }
            event.events.forEach(dragStart);
        });
        this.moveable.on('dragGroup', event => event.events.forEach(drag));
        this.moveable.on('dragGroupEnd', finishDrag);

        this.moveable.on('resizeGroupStart', event => {
            if (blocked(event)) { event.stopDrag(); return; }
            event.events.forEach(resizeStart);
        });
        this.moveable.on('resizeGroup', event => event.events.forEach(resize));
        this.moveable.on('resizeGroupEnd', finish);

        this.moveable.on('rotateGroupStart', event => {
            if (blocked(event)) { event.stopDrag(); return; }
            event.events.forEach(rotateStart);
        });
        this.moveable.on('rotateGroup', event => event.events.forEach(rotate));
        this.moveable.on('rotateGroupEnd', finish);
    }

    private applyLiveTransform(target: HTMLElement | SVGElement, element: DesignerElement): void {
        target.style.width = `${element.width}px`;
        target.style.height = `${element.height}px`;
        target.style.transform = this.getTransform(element);
    }

    private initializeSelecto(): void {
        const workspace = this.workspace.nativeElement;
        this.selecto = new Selecto({
            container: workspace,
            dragContainer: this.pageCanvas.nativeElement,
            selectableTargets: this.pageTargets(),
            selectByClick: false,
            selectFromInside: false,
            preventDragFromInside: true,
            hitRate: 10,
            checkInput: true
        });
        // Marquee selection begins on empty canvas only; Moveable owns element gestures.
        this.selecto.on('dragStart', event => {
            const target = event.inputEvent?.target as HTMLElement;
            if (this.isExporting || this.editingTextId || this.guideDrag || this.productDragActive || target?.closest('.design-element, .designer-guide, .designer-ruler') ||
                this.moveable?.isMoveableElement(target)) {
                event.stop();
            }
        });
        this.selecto.on('selectEnd', event => {
            if (this.isExporting) { return; }
            const ids = event.selected.map(target => target.getAttribute('data-element-id')).filter(Boolean);
            const input = event.inputEvent;
            const additive = input?.ctrlKey || input?.metaKey || input?.shiftKey;
            this.setSelection(additive ? [...this.selectedIds, ...ids] : ids);
        });
        this.refreshTargets();
    }

    selectElement(event: MouseEvent, element: DesignerElement): void {
        if (event.button !== 0 || this.isExporting || this.editingTextId === element.id) { return; }

        this.workspace.nativeElement.focus({ preventScroll: true });
        const unitIds = this.elementsInUnit(element).map(e => e.id);
        if (event.ctrlKey || event.metaKey || event.shiftKey) {
            // Toggle the entire group. No Moveable gesture should start on a modifier click.
            event.stopPropagation();
            event.preventDefault();
            const allSelected = unitIds.every(id => this.isSelected(id));
            this.setSelection(allSelected
                ? this.selectedIds.filter(id => !unitIds.includes(id))
                : [...this.selectedIds, ...unitIds]);
            return;
        }

        // Preserve a multi-selection when dragging one of its members.
        if (this.isSelected(element.id) && !this.editingTextId) { return; }
        this.setSelection(unitIds, event);
    }

    onCanvasMouseDown(event: MouseEvent): void {
        if (event.button !== 0 || this.isExporting || this.guideDrag) { return; }
        const target = event.target as HTMLElement;
        if (target.closest('.designer-guide')) { return; }
        if (!target.closest('.design-element') && !this.moveable?.isMoveableElement(target)) {
            this.workspace.nativeElement.focus({ preventScroll: true });
            if (!(event.ctrlKey || event.metaKey || event.shiftKey)) { this.clearSelection(); }
        }
    }

    private setSelection(ids: string[], dragEvent?: MouseEvent): void {
        if (this.editingTextId) { this.editingTextId = null; this.emitDesign(); }
        this.selectedIds = this.expandedIds(ids);
        const version = ++this.selectionVersion;
        this.cdr.detectChanges();
        if (!this.moveable) { return; }

        const clicked = dragEvent?.currentTarget as HTMLElement;
        const waiting = dragEvent && this.editableSelection ? this.moveable.waitToChangeTarget() : null;
        this.refreshTargets(false);
        if (waiting) {
            waiting.then(() => {
                if (!this.destroyed && version === this.selectionVersion && this.editableSelection) {
                    this.moveable.updateRect();
                    this.moveable.dragStart(dragEvent, clicked);
                }
            });
        }
    }

    private refreshTargets(render = true): void {
        if (this.destroyed) { return; }
        if (render) { this.cdr.detectChanges(); }
        const all = this.pageTargets();
        const selected = all.filter(node => this.selectedIds.includes(node.dataset.elementId));
        if (this.selecto) {
            this.selecto.selectableTargets = all;
            this.selecto.setSelectedTargets(selected);
        }
        if (!this.moveable) { return; }
        const targets = this.editableSelection && !this.editingTextId && !this.selectedElements.some(e => e.hidden) ? selected : [];
        this.moveable.target = targets.length === 1 ? targets[0] : targets.length ? targets : null;
        this.moveable.keepRatio = targets.length > 1 || this.selectedElement?.shapeType === 'circle' || !!this.selectedElement?.lockAspectRatio;
        this.moveable.elementGuidelines = all.filter(node => !selected.includes(node));
        this.scheduleRect();
    }

    clearSelection(): void {
        this.selectionVersion++;
        if (this.editingTextId) { this.editingTextId = null; this.emitDesign(); }
        this.selectedIds = [];
        if (this.moveable) { this.moveable.target = null; }
        this.selecto?.setSelectedTargets([]);
    }

    onWorkspaceScroll(): void { this.scheduleRect(); }

    private scheduleRect(): void {
        cancelAnimationFrame(this.rectFrame);
        this.rectFrame = requestAnimationFrame(() => {
            if (!this.destroyed) { this.moveable?.updateRect(); }
        });
    }

    startTextEditing(event: MouseEvent, element: DesignerElement): void {
        if (element.type !== 'text' || element.locked || element.groupId || this.isExporting) { return; }
        event.stopPropagation();
        this.setSelection([element.id]);
        this.editingTextId = element.id;
        if (this.moveable) { this.moveable.target = null; }
        this.cdr.detectChanges();
        const editor = Array.from(this.pageCanvas.nativeElement.querySelectorAll<HTMLTextAreaElement>('.inline-text-editor'))
            .find(node => node.dataset.textEditorId === element.id);
        editor?.focus();
        if (editor) { editor.setSelectionRange(editor.value.length, editor.value.length); }
    }

    finishTextEditing(element: DesignerElement): void {
        if (this.editingTextId !== element.id) { return; }
        this.editingTextId = null;
        this.emitDesign();
        this.refreshTargets();
    }

    onTextEditorKeyDown(event: KeyboardEvent, element: DesignerElement): void {
        event.stopPropagation();
        if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
            event.preventDefault();
            this.finishTextEditing(element);
        }
    }

    getTransform(element: CatalogueElement): string {
        return `translate(${element.x}px, ${element.y}px) rotate(${element.rotation || 0}deg)`;
    }

    // ==========================================
    // View-only zoom (never modifies saved layout or PDF dimensions)
    // ==========================================
    get zoomPercent(): number { return Math.round(this.zoom * 100); }

    setZoom(value: number): void {
        this.fitPageEnabled = false;
        this.zoom = Math.max(0.25, Math.min(2, Number(value) / 100 || 1));
        this.scheduleRect();
    }

    zoomBy(delta: number): void { this.setZoom(this.zoomPercent + delta); }

    fitPage(): void {
        if (this.destroyed || !this.workspace || !this.activePage) { return; }
        const workspace = this.workspace.nativeElement;
        if (!workspace.clientWidth || !workspace.clientHeight) { return; }
        this.fitPageEnabled = true;
        const rulerSpace = this.showRulers ? 24 : 0;
        const next = Math.max(0.1, Math.min(2,
            (workspace.clientWidth - 32 - rulerSpace) / this.activePage.width,
            (workspace.clientHeight - 32 - rulerSpace) / this.activePage.height));
        if (Math.abs(this.zoom - next) > 0.001) {
            this.zoom = next;
            this.cdr.detectChanges();
        }
        this.scheduleRect();
    }

    private pageChanged(): void {
        this.pruneExportSelection();
        this.revealActivePage();
        this.cancelGuide();
        this.contextMenu = null;
        this.refreshTargets();
        if (this.fitPageEnabled) { this.fitPage(); }
    }

    // ==========================================
    // Shared styles used by editor AND print template
    // ==========================================
    textStyles(element: DesignerElement): { [key: string]: string | number } {
        return {
            'font-size.px': element.fontSize || 16,
            'font-weight': element.fontWeight || 'normal',
            'font-family': this.effectiveFont(element),
            'font-style': element.fontStyle || 'normal',
            'text-decoration': element.textDecoration || 'none',
            'color': element.color || '#222222',
            'text-align': element.textAlign || 'left',
            'line-height': String(element.lineHeight ?? 1.3),
            'letter-spacing.px': element.letterSpacing ?? 0,
            'box-sizing': 'border-box',
            'border': `${Math.max(0, Number(element.strokeWidth || 0))}px solid ${element.strokeColor || '#333333'}`
        };
    }

    imageStyles(element: DesignerElement): { [key: string]: string } {
        return {
            '--catalogue-image-fit': element.imageFit || 'contain',
            '--catalogue-image-border': `${element.imageBorderWidth || 0}px solid ${element.imageBorderColor || '#333333'}`,
            '--catalogue-image-radius': `${element.imageRadius || 0}px`,
            '--catalogue-image-position': `${element.cropX ?? 50}% ${element.cropY ?? 50}%`,
            '--catalogue-image-transform': `scale(${(element.flipX ? -1 : 1) * (element.cropZoom || 1)}, ${(element.flipY ? -1 : 1) * (element.cropZoom || 1)})`
        };
    }

    shapePoints(shape: ShapeType): string {
        switch (shape) {
            case 'triangle': return '50,0 100,100 0,100';
            case 'diamond': return '50,0 100,50 50,100 0,50';
            case 'hexagon': return '25,0 75,0 100,50 75,100 25,100 0,50';
            case 'star': return '50,0 61,35 98,35 68,57 79,93 50,71 21,93 32,57 2,35 39,35';
            case 'arrow': return '0,30 60,30 60,0 100,50 60,100 60,70 0,70';
            default: return '0,0 100,0 100,100 0,100';
        }
    }

    updateSelectedElement(): void {
        const element = this.selectedElement;
        if (!element || element.locked) { return; }
        const number = (value: any, fallback: number) =>
            value == null || value === '' || !Number.isFinite(Number(value)) ? fallback : Number(value);
        const clamp = (value: any, fallback: number, min: number, max: number) =>
            Math.max(min, Math.min(max, number(value, fallback)));
        element.x = number(element.x, 0);
        element.y = number(element.y, 0);
        element.width = Math.max(20, number(element.width, 20));
        element.height = Math.max(20, number(element.height, 20));
        element.rotation = number(element.rotation, 0);
        if (element.opacity != null) { element.opacity = clamp(element.opacity, 1, 0, 1); }
        if (element.strokeWidth != null) { element.strokeWidth = clamp(element.strokeWidth, 0, 0, 30); }
        if (element.shadowBlur != null) { element.shadowBlur = clamp(element.shadowBlur, 8, 0, 60); }
        if (element.shadowX != null) { element.shadowX = clamp(element.shadowX, 3, -60, 60); }
        if (element.shadowY != null) { element.shadowY = clamp(element.shadowY, 3, -60, 60); }
        if (element.type === 'text') {
            element.fontSize = clamp(element.fontSize, 16, 8, 200);
            element.lineHeight = clamp(element.lineHeight, 1.3, 0.8, 3);
            element.letterSpacing = clamp(element.letterSpacing, 0, -5, 30);
        }
        if (element.type === 'image' || element.type === 'product') {
            element.imageBorderWidth = clamp(element.imageBorderWidth, 0, 0, 30);
            element.imageRadius = clamp(element.imageRadius, 0, 0, 200);
        }
        this.emitDesign();
        this.refreshTargets();
    }

    // ==========================================
    // Group / Ungroup, lock, layers
    // ==========================================
    groupSelected(): void {
        if (!this.canGroup) { return; }
        const groupId = createCatalogueId();
        this.selectedElements.forEach(element => element.groupId = groupId);
        this.emitDesign();
        this.refreshTargets();
    }

    ungroupSelected(): void {
        if (!this.canUngroup) { return; }
        this.selectedElements.forEach(element => delete element.groupId);
        this.emitDesign();
        this.refreshTargets();
    }

    toggleLock(): void {
        if (!this.selectedIds.length || this.isExporting) { return; }
        const lock = !this.hasLockedSelection;
        this.selectedElements.forEach(element => element.locked = lock);
        this.emitDesign();
        this.refreshTargets();
    }

    deleteSelectedElement(): void {
        if (!this.editableSelection) { return; }
        const ids = new Set(this.selectedIds);
        this.clearSelection();
        this.activePage.elements = this.activePage.elements.filter(element => !ids.has(element.id));
        this.emitDesign();
        this.refreshTargets();
    }

    bringToFront(): void { this.reorderSelection(true); }
    sendToBack(): void { this.reorderSelection(false); }

    private reorderSelection(front: boolean): void {
        if (!this.editableSelection) { return; }
        const ordered = [...this.activePage.elements].sort((a, b) => a.zIndex - b.zIndex);
        const selected = ordered.filter(e => this.isSelected(e.id));
        const other = ordered.filter(e => !this.isSelected(e.id));
        (front ? [...other, ...selected] : [...selected, ...other]).forEach((e, i) => e.zIndex = i + 1);
        this.emitDesign();
        this.refreshTargets();
    }

    private getNextZIndex(): number {
        return Math.max(0, ...this.activePage.elements.map(e => e.zIndex)) + 1;
    }

    // ==========================================
    // Alignment and equal-gap distribution, using rotated bounding boxes.
    // A saved group is treated as a single unit.
    // ==========================================
    private selectionUnits(): DesignerElement[][] {
        const units = new Map<string, DesignerElement[]>();
        this.selectedElements.forEach(e => {
            const key = e.groupId ? `group:${e.groupId}` : `element:${e.id}`;
            if (!units.has(key)) { units.set(key, []); }
            units.get(key).push(e);
        });
        return Array.from(units.values());
    }

    private bounds(elements: DesignerElement[]): Bounds {
        let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
        elements.forEach(e => {
            const angle = (e.rotation || 0) * Math.PI / 180;
            const w = Math.abs(e.width * Math.cos(angle)) + Math.abs(e.height * Math.sin(angle));
            const h = Math.abs(e.width * Math.sin(angle)) + Math.abs(e.height * Math.cos(angle));
            const cx = e.x + e.width / 2;
            const cy = e.y + e.height / 2;
            left = Math.min(left, cx - w / 2); right = Math.max(right, cx + w / 2);
            top = Math.min(top, cy - h / 2); bottom = Math.max(bottom, cy + h / 2);
        });
        return { left, right, top, bottom, width: right - left, height: bottom - top };
    }

    private translateUnit(unit: DesignerElement[], dx: number, dy: number): void {
        unit.forEach(e => { e.x += dx; e.y += dy; });
    }

    alignSelected(alignment: Alignment): void {
        if (!this.canAlign) { return; }
        const all = this.bounds(this.selectedElements);
        this.selectionUnits().forEach(unit => {
            const b = this.bounds(unit);
            let dx = 0, dy = 0;
            switch (alignment) {
                case 'left': dx = all.left - b.left; break;
                case 'center': dx = (all.left + all.right - b.left - b.right) / 2; break;
                case 'right': dx = all.right - b.right; break;
                case 'top': dy = all.top - b.top; break;
                case 'middle': dy = (all.top + all.bottom - b.top - b.bottom) / 2; break;
                case 'bottom': dy = all.bottom - b.bottom; break;
            }
            this.translateUnit(unit, dx, dy);
        });
        this.emitDesign();
        this.refreshTargets();
    }

    distributeSelected(axis: 'horizontal' | 'vertical'): void {
        if (!this.canDistribute) { return; }
        const horizontal = axis === 'horizontal';
        const start = (b: Bounds) => horizontal ? b.left : b.top;
        const extent = (b: Bounds) => horizontal ? b.width : b.height;
        const units = this.selectionUnits().map(unit => ({ unit, bounds: this.bounds(unit) }))
            .sort((a, b) => start(a.bounds) - start(b.bounds));
        const all = this.bounds(this.selectedElements);
        const gap = (extent(all) - units.reduce((n, u) => n + extent(u.bounds), 0)) / (units.length - 1);
        let position = start(all);
        units.forEach(u => {
            const delta = position - start(u.bounds);
            this.translateUnit(u.unit, horizontal ? delta : 0, horizontal ? 0 : delta);
            position += extent(u.bounds) + gap;
        });
        this.emitDesign();
        this.refreshTargets();
    }

    // ==========================================
    // Internal clipboard (works across pages)
    // ==========================================
    get canPaste(): boolean { return !!this.clipboard.length && !this.isExporting; }

    copySelection(): void {
        if (!this.selectedElements.length || this.isExporting) { return; }
        this.clipboard = JSON.parse(JSON.stringify(this.selectedElements));
        this.pasteCount = 0;
    }

    pasteSelection(): void {
        if (!this.canPaste) { return; }
        this.pasteCount++;
        this.insertCopies(this.clipboard, 20 * this.pasteCount);
    }

    duplicateSelectedElement(): void {
        if (!this.editableSelection) { return; }
        this.insertCopies(this.selectedElements, 20);
    }

    private cloneElements(elements: DesignerElement[], unlock: boolean): DesignerElement[] {
        const ids = new Map<string, string>();
        const clones: DesignerElement[] = JSON.parse(JSON.stringify(elements));
        clones.forEach(e => {
            e.id = createCatalogueId();
            if (e.groupId) {
                if (!ids.has(e.groupId)) { ids.set(e.groupId, createCatalogueId()); }
                e.groupId = ids.get(e.groupId);
            }
            if (unlock) { e.locked = false; }
        });
        return clones;
    }

    private insertCopies(source: DesignerElement[], offset: number): void {
        const elements = this.cloneElements(source, true).sort((a, b) => a.zIndex - b.zIndex);
        const b = this.bounds(elements);
        const dx = b.width > this.activePage.width ? -b.left :
            Math.max(-b.left, Math.min(offset, this.activePage.width - b.right));
        const dy = b.height > this.activePage.height ? -b.top :
            Math.max(-b.top, Math.min(offset, this.activePage.height - b.bottom));
        let z = this.getNextZIndex();
        this.translateUnit(elements, dx, dy);
        elements.forEach(e => e.zIndex = z++);
        this.activePage.elements.push(...elements);
        this.setSelection(elements.map(e => e.id));
        this.emitDesign();
    }

    // ==========================================
    // Undo / Redo (page changes included; zoom & grid are view-only)
    // ==========================================
    private snapshot(): HistoryEntry {
        return { json: JSON.stringify(this.design), pageIndex: this.activePageIndex };
    }

    get canUndo(): boolean { return this.undoStack.length > 0 && !this.isExporting; }
    get canRedo(): boolean { return this.redoStack.length > 0 && !this.isExporting; }

    emitDesign(): void {
        if (!this.design || this.destroyed) { return; }
        const next = this.snapshot();
        if (this.lastHistory?.json !== next.json) {
            if (this.lastHistory) { this.undoStack.push(this.lastHistory); }
            this.redoStack = [];
            this.lastHistory = next;
            // Cap the number and approximate serialized size of old snapshots.
            while (this.undoStack.length > 30 ||
                (this.undoStack.length > 1 && this.undoStack.reduce((n, h) => n + h.json.length, 0) > 20_000_000)) {
                this.undoStack.shift();
            }
            this.designChanged.emit(JSON.parse(next.json));
        }
    }

    undo(): void {
        if (!this.canUndo) { return; }
        const entry = this.undoStack.pop();
        this.redoStack.push(this.snapshot());
        this.restoreSnapshot(entry);
    }

    redo(): void {
        if (!this.canRedo) { return; }
        const entry = this.redoStack.pop();
        this.undoStack.push(this.snapshot());
        this.restoreSnapshot(entry);
    }

    private restoreSnapshot(entry: HistoryEntry): void {
        if (!entry) { return; }
        this.clearSelection();
        this.design = JSON.parse(entry.json);
        this.restorePageNumberDefaults();
        this.activePageIndex = Math.max(0, Math.min(entry.pageIndex, this.design.pages.length - 1));
        this.lastHistory = this.snapshot();
        this.designChanged.emit(JSON.parse(entry.json));
        this.pageChanged();
    }

    // ==========================================
    // Layers, context menu and keyboard precision
    // ==========================================
    visibleElements(page: DesignerPage): DesignerElement[] {
        return (page?.elements || []).filter(element => !element.hidden);
    }

    get layerElements(): DesignerElement[] {
        return [...(this.activePage?.elements || [])].sort((a, b) => b.zIndex - a.zIndex);
    }

    layerName(element: DesignerElement): string {
        if (element.layerName) { return element.layerName; }
        if (element.type === 'product') { return this.productsById[element.productId]?.name || 'Product'; }
        if (element.type === 'text') { return (element.text || 'Text').slice(0, 32); }
        if (element.type === 'shape') { return element.shapeType || 'Rectangle'; }
        return 'Image';
    }

    selectLayer(event: MouseEvent, element: DesignerElement): void {
        if (this.isExporting) { return; }
        const ids = this.elementsInUnit(element).map(item => item.id);
        if (event.ctrlKey || event.metaKey || event.shiftKey) {
            this.setSelection(ids.every(id => this.isSelected(id))
                ? this.selectedIds.filter(id => !ids.includes(id))
                : [...this.selectedIds, ...ids]);
        } else {
            this.setSelection(ids);
        }
    }

    selectLayerOnFocus(element: DesignerElement): void {
        if (!this.isExporting && !this.isSelected(element.id)) { this.setSelection([element.id]); }
    }

    renameLayer(element: DesignerElement, value: string): void {
        if (this.isExporting) { return; }
        element.layerName = value.trim().slice(0, 120) || undefined;
        this.emitDesign();
    }

    toggleLayerVisibility(element: DesignerElement): void {
        if (this.isExporting) { return; }
        element.hidden = !element.hidden;
        if (this.editingTextId === element.id) { this.editingTextId = null; }
        this.emitDesign();
        this.refreshTargets();
    }

    toggleLayerLock(element: DesignerElement): void {
        if (this.isExporting) { return; }
        const lock = !element.locked;
        this.elementsInUnit(element).forEach(item => item.locked = lock);
        if (lock && this.editingTextId === element.id) { this.editingTextId = null; }
        this.emitDesign();
        this.refreshTargets();
    }

    reorderLayers(event: CdkDragDrop<DesignerElement[]>): void {
        if (this.isExporting || !event.isPointerOverContainer ||
            event.previousContainer.id !== event.container.id ||
            event.previousIndex === event.currentIndex) { return; }
        const ordered = this.layerElements;
        if (event.previousIndex < 0 || event.currentIndex < 0 ||
            event.previousIndex >= ordered.length || event.currentIndex >= ordered.length) { return; }
        const dragged = event.item.data as DesignerElement;
        if (!dragged || dragged.locked || ordered[event.previousIndex]?.id !== dragged.id) { return; }
        moveItemInArray(ordered, event.previousIndex, event.currentIndex);
        ordered.forEach((element, index) => element.zIndex = ordered.length - index);
        this.emitDesign();
        this.refreshTargets();
    }

    openContextMenu(event: MouseEvent, element?: DesignerElement): void {
        if (this.isExporting || (event.target as HTMLElement)?.closest('input, textarea, select, [contenteditable]')) { return; }
        event.preventDefault();
        event.stopPropagation();
        this.exportMenuOpen = false;
        if (element && !this.isSelected(element.id)) {
            this.setSelection([element.id]);
        } else if (!element) {
            this.clearSelection();
        }
        const rect = this.designerRoot.nativeElement.getBoundingClientRect();
        this.contextMenu = {
            x: Math.max(4, Math.min(event.clientX - rect.left, rect.width - 210)),
            y: Math.max(4, Math.min(event.clientY - rect.top, rect.height - 280))
        };
    }

    runContextAction(action: string): void {
        this.contextMenu = null;
        switch (action) {
            case 'copy': this.copySelection(); break;
            case 'paste': this.pasteSelection(); break;
            case 'duplicate': this.duplicateSelectedElement(); break;
            case 'delete': this.deleteSelectedElement(); break;
            case 'front': this.bringToFront(); break;
            case 'back': this.sendToBack(); break;
            case 'lock': this.toggleLock(); break;
        }
        this.workspace?.nativeElement.focus({ preventScroll: true });
    }

    private nudge(dx: number, dy: number): void {
        if (!this.editableSelection) { return; }
        this.translateUnit(this.selectedElements, dx, dy);
        this.emitDesign();
        this.refreshTargets();
    }

    // Align the complete selection as one unit, preserving relative positions.
    alignToPage(alignment: Alignment, toMargin: boolean): void {
        if (!this.editableSelection) { return; }
        const b = this.bounds(this.selectedElements);
        const margin = toMargin ? this.safeMargin : 0;
        const w = this.activePage.width, h = this.activePage.height;
        let dx = 0, dy = 0;
        switch (alignment) {
            case 'left': dx = margin - b.left; break;
            case 'center': dx = (w - b.left - b.right) / 2; break;
            case 'right': dx = w - margin - b.right; break;
            case 'top': dy = margin - b.top; break;
            case 'middle': dy = (h - b.top - b.bottom) / 2; break;
            case 'bottom': dy = h - margin - b.bottom; break;
        }
        this.translateUnit(this.selectedElements, dx, dy);
        this.emitDesign();
        this.refreshTargets();
    }

    // ==========================================
    // Editor-only rulers, margins and guides
    // ==========================================
    get safeMargin(): number {
        const value = this.activePage?.safeMargin ?? 40;
        const max = Math.max(0, Math.min(this.activePage.width, this.activePage.height) / 2 - 1);
        return Math.max(0, Math.min(max, Number.isFinite(Number(value)) ? Number(value) : 40));
    }

    setSafeMargin(value: number): void {
        if (this.isExporting || !this.activePage) { return; }
        this.activePage.safeMargin = Number(value);
        this.activePage.safeMargin = this.safeMargin;
        this.emitDesign();
    }

    toggleRulers(): void {
        this.showRulers = !this.showRulers;
        if (this.fitPageEnabled) {
            this.cdr.detectChanges();
            this.fitPage();
        } else { this.scheduleRect(); }
    }

    rulerTicks(length: number): number[] {
        const step = this.zoom < .35 ? 250 : this.zoom < .75 ? 100 : 50;
        return Array.from({ length: Math.floor(length / step) + 1 }, (_, i) => i * step);
    }

    get displayGuides(): DesignerGuide[] {
        const saved = this.activePage?.guides || [];
        const drag = this.guideDrag;
        if (!drag || drag.pageId !== this.activePage.id) { return saved; }
        const live = { id: drag.id, axis: drag.axis, position: drag.position };
        // Preserve the captured guide's DOM position while moving it.
        return saved.some(guide => guide.id === drag.id)
            ? saved.map(guide => guide.id === drag.id ? live : guide)
            : [...saved, live];
    }

    startGuide(event: PointerEvent, axis: GuideAxis, guide?: DesignerGuide): void {
        if (event.button !== 0 || this.isExporting || this.productDragActive || this.guideDrag) { return; }
        event.preventDefault();
        event.stopPropagation();
        this.showGuides = true;
        this.guideDrag = { id: guide?.id || createCatalogueId(), axis,
            pageId: this.activePage.id, pointerId: event.pointerId,
            position: guide?.position ?? 0, inside: false };
        (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
        this.moveGuide(event);
    }

    moveGuide(event: PointerEvent): void {
        const drag = this.guideDrag;
        if (!drag || drag.pointerId !== event.pointerId || drag.pageId !== this.activePage.id) { return; }
        const rect = this.pageCanvas.nativeElement.getBoundingClientRect();
        if (!rect.width || !rect.height) { return; }
        const x = (event.clientX - rect.left) * this.activePage.width / rect.width;
        const y = (event.clientY - rect.top) * this.activePage.height / rect.height;
        drag.inside = x >= 0 && x <= this.activePage.width && y >= 0 && y <= this.activePage.height;
        const end = drag.axis === 'x' ? this.activePage.width : this.activePage.height;
        drag.position = Math.round(Math.max(0, Math.min(end, drag.axis === 'x' ? x : y)));
    }

    finishGuide(event: PointerEvent): void {
        if (!this.guideDrag || this.guideDrag.pointerId !== event.pointerId) { return; }
        this.moveGuide(event);
        const drag = this.guideDrag;
        this.guideDrag = null;
        if (this.isExporting || this.activePage.id !== drag.pageId) { return; }
        const guides = (this.activePage.guides || []).filter(guide => guide.id !== drag.id);
        // Releasing an existing guide outside the page removes it.
        if (drag.inside) { guides.push({ id: drag.id, axis: drag.axis, position: drag.position }); }
        this.activePage.guides = guides;
        this.emitDesign();
    }

    cancelGuide(): void { this.guideDrag = null; }

    clearGuides(): void {
        if (this.isExporting) { return; }
        this.cancelGuide();
        this.activePage.guides = [];
        this.emitDesign();
    }

    removeGuide(guide: DesignerGuide): void {
        if (this.isExporting) { return; }
        this.activePage.guides = (this.activePage.guides || []).filter(item => item.id !== guide.id);
        this.emitDesign();
    }

    // Moveable already snaps to other element bounds. This additional snap
    // works in print-pixel coordinates at drag end, regardless of editor zoom.
    private snapSelectionToGuides(): void {
        if (!this.snapToPageGuides || !this.editableSelection) { return; }
        const b = this.bounds(this.selectedElements);
        const w = this.activePage.width, h = this.activePage.height;
        const xs = [0, w / 2, w], ys = [0, h / 2, h];
        if (this.showSafeArea) {
            xs.push(this.safeMargin, w - this.safeMargin);
            ys.push(this.safeMargin, h - this.safeMargin);
        }
        if (this.showGuides) {
            (this.activePage.guides || []).forEach(g => (g.axis === 'x' ? xs : ys).push(g.position));
        }
        const threshold = 6 / Math.max(.1, this.zoom);
        const nearest = (lines: number[], edges: number[]) => {
            let best = Infinity;
            lines.forEach(line => edges.forEach(edge => {
                const delta = line - edge;
                if (Math.abs(delta) < Math.abs(best)) { best = delta; }
            }));
            return Math.abs(best) <= threshold ? best : 0;
        };
        this.translateUnit(this.selectedElements,
            nearest(xs, [b.left, (b.left + b.right) / 2, b.right]),
            nearest(ys, [b.top, (b.top + b.bottom) / 2, b.bottom]));
        this.pageTargets().forEach(target => {
            const element = this.targetElement(target);
            if (element && this.isSelected(element.id)) { this.applyLiveTransform(target, element); }
        });
    }

    // ==========================================
    // Thumbnails, appearance, images and Arabic
    // ==========================================
    thumbnailScale(page: DesignerPage): number {
        return Math.min(88 / Math.max(1, page.width), 74 / Math.max(1, page.height));
    }

    private revealActivePage(): void {
        cancelAnimationFrame(this.pageScrollFrame);
        this.pageScrollFrame = requestAnimationFrame(() => {
            const rail = this.pageStrip?.nativeElement;
            const item = rail?.querySelector<HTMLElement>('.page-thumbnail.active');
            if (!rail || !item || this.destroyed) { return; }
            // Scroll only the thumbnail strip, not the whole wizard.
            const viewport = rail.getBoundingClientRect();
            const card = item.getBoundingClientRect();
            if (card.left < viewport.left + 6) {
                rail.scrollLeft += card.left - viewport.left - 6;
            } else if (card.right > viewport.right - 6) {
                rail.scrollLeft += card.right - viewport.right + 6;
            }
        });
    }

    onPagePreviewKeyDown(event: KeyboardEvent, index: number): void {
        if (event.ctrlKey || event.metaKey) {
            this.onPageReorderKeyDown(event, index);
            return;
        }
        if (event.shiftKey || event.altKey ||
            (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) { return; }
        event.preventDefault();
        event.stopPropagation();
        const next = index + (event.key === 'ArrowLeft' ? -1 : 1);
        if (next < 0 || next >= this.design.pages.length) { return; }
        this.selectPage(next);
        requestAnimationFrame(() => {
            const buttons = this.pageStrip?.nativeElement.querySelectorAll<HTMLButtonElement>('.page-preview-button');
            buttons?.[next]?.focus({ preventScroll: true });
        });
    }

    // Export selection is independent of the currently edited page.
    // IDs are stable when the user reorders pages.
    changeExportScope(scope: ExportScope): void {
        if (this.isExporting || scope === this.exportScope) { return; }
        this.exportScope = scope;
        if (scope === 'selected' && !this.selectedPageCount && this.activePage) {
            this.selectedExportPageIds.add(this.activePage.id);
        }
    }

    togglePageSelectionMode(): void {
        this.changeExportScope(this.exportScope === 'selected' ? 'all' : 'selected');
    }

    isExportPageSelected(page: DesignerPage): boolean {
        return this.selectedExportPageIds.has(page.id);
    }

    setExportPageSelected(page: DesignerPage, checked: boolean): void {
        if (this.isExporting || !this.design.pages.some(p => p.id === page.id)) { return; }
        this.exportScope = 'selected';
        if (checked) { this.selectedExportPageIds.add(page.id); }
        else { this.selectedExportPageIds.delete(page.id); }
    }

    selectAllExportPages(): void {
        if (this.isExporting) { return; }
        this.exportScope = 'selected';
        this.selectedExportPageIds = new Set(this.design.pages.map(page => page.id));
    }

    clearExportPageSelection(): void {
        if (this.isExporting) { return; }
        this.exportScope = 'selected';
        this.selectedExportPageIds.clear();
    }

    private pruneExportSelection(): void {
        const validIds = new Set(this.design.pages.map(page => page.id));
        this.selectedExportPageIds.forEach(id => {
            if (!validIds.has(id)) { this.selectedExportPageIds.delete(id); }
        });
    }

    get selectedPageCount(): number {
        return this.design?.pages.filter(page => this.isExportPageSelected(page)).length || 0;
    }

    get canExportPages(): boolean {
        return !this.isExporting &&
            (this.exportScope !== 'selected' || this.selectedPageCount > 0);
    }

    // Page numbering is a design-level setting and participates in undo/redo.
    private restorePageNumberDefaults(): void {
        this.design.pageNumbering = {
            enabled: false,
            skipCover: false,
            position: 'center',
            format: 'number',
            color: '#333333',
            ...this.design.pageNumbering
        };
    }

    get pageNumbering(): PageNumberSettings {
        return this.design.pageNumbering;
    }

    updatePageNumbering(changes: Partial<PageNumberSettings>): void {
        if (this.isExporting) { return; }
        this.design.pageNumbering = { ...this.pageNumbering, ...changes };
        this.emitDesign();
    }

    pageNumberText(index: number): string {
        const settings = this.pageNumbering;
        const offset = settings?.skipCover ? 1 : 0;
        if (!settings?.enabled || index < offset || index >= this.design.pages.length) { return ''; }
        const number = index + 1 - offset;
        const total = this.design.pages.length - offset;
        return settings.format === 'total' ? `Page ${number} of ${total}` : String(number);
    }

    appearanceStyles(element: DesignerElement): { [key: string]: string } {
        const opacity = Math.min(1, Math.max(0, Number(element.opacity ?? 1)));
        const blur = Math.max(0, Number(element.shadowBlur ?? 8));
        const shadow = element.shadowEnabled
            ? `drop-shadow(${Number(element.shadowX ?? 3)}px ${Number(element.shadowY ?? 3)}px ${blur}px ${element.shadowColor || '#555555'})`
            : 'none';
        return { opacity: String(opacity), filter: shadow };
    }

    shapeViewBox(element: DesignerElement): string {
        // Leave room for the stroke to remain inside the SVG viewport.
        const padding = Math.max(0, Number(element.strokeWidth || 0)) * 55 /
            Math.max(20, Math.min(element.width, element.height));
        return `${-padding} ${-padding} ${100 + 2 * padding} ${100 + 2 * padding}`;
    }

    effectiveFont(element: DesignerElement): string {
        if (element.fontFamily && element.fontFamily !== 'inherit') { return element.fontFamily; }
        if (element.textDirection === 'rtl' || /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/.test(element.text || '')) {
            return '"Catalogue Noto Sans Arabic", Tahoma, Arial, sans-serif';
        }
        return 'inherit';
    }

    changeElementDimension(element: DesignerElement, axis: 'width' | 'height', raw: string): void {
        if (element.locked || this.isExporting || !Number.isFinite(Number(raw)) || raw === '') { return; }
        const value = Math.max(20, Number(raw));
        if (element.lockAspectRatio || element.shapeType === 'circle') {
            const factor = Math.max(value / Math.max(20, element[axis]), 20 / element.width, 20 / element.height);
            element.width = Math.max(20, element.width * factor);
            element.height = Math.max(20, element.height * factor);
        } else { element[axis] = value; }
        this.updateSelectedElement();
    }

    setCrop(element: DesignerElement, key: 'cropX' | 'cropY' | 'cropZoom', value: number): void {
        if (element.locked || this.isExporting) { return; }
        element.imageFit = 'cover';
        const n = Number(value);
        element[key] = key === 'cropZoom' ? Math.max(1, Math.min(3, n || 1)) : Math.max(0, Math.min(100, n || 0));
    }

    resetCrop(element: DesignerElement): void {
        if (element.locked || this.isExporting) { return; }
        element.cropX = 50; element.cropY = 50; element.cropZoom = 1; element.imageFit = 'contain';
        this.emitDesign();
    }

    productDirection(element: DesignerElement): 'ltr' | 'rtl' | 'auto' {
        if (element.textDirection === 'ltr' || element.textDirection === 'rtl') { return element.textDirection; }
        return this.productHasArabic(element) ? 'rtl' : 'ltr';
    }

    private productHasArabic(element: DesignerElement): boolean {
        const product = this.productsById[element.productId];
        return element.type === 'product' && !!product &&
            /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/.test([product.name, product.code, (product as any).description].join(' '));
    }

    productForElement(element: DesignerElement): CatalogueProduct {
        const source = this.productsById[element.productId];
        if (!source || !element.imageOverrideUrl) { return source; }
        const cached = this.productImageCache.get(element);
        if (cached?.source === source && cached.url === element.imageOverrideUrl) { return cached.product; }
        const product = { ...source, imageUrl: element.imageOverrideUrl };
        this.productImageCache.set(element, { source, url: element.imageOverrideUrl, product });
        return product;
    }

    replaceImage(event: Event, element: DesignerElement): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        input.value = '';
        if (!file || this.isExporting || element.locked || !['image', 'product'].includes(element.type)) { return; }
        if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) || file.size > 5 * 1024 * 1024) {
            this.exportError = 'Choose a PNG, JPEG, WebP or GIF image smaller than 5 MB.';
            return;
        }
        const pageId = this.activePage.id, elementId = element.id;
        if (this.imageReader?.readyState === 1) { this.imageReader.abort(); }
        const reader = this.imageReader = new FileReader();
        reader.onload = () => {
            const target = this.design.pages.find(page => page.id === pageId)?.elements.find(e => e.id === elementId);
            if (!target || target !== element || target.locked || this.isExporting || this.destroyed) { return; }
            if (target.type === 'product') { target.imageOverrideUrl = reader.result as string; }
            else { target.imageUrl = reader.result as string; }
            this.emitDesign();
            this.refreshTargets();
        };
        reader.onerror = () => { this.exportError = 'Unable to read the replacement image.'; };
        reader.readAsDataURL(file);
    }

    resetProductImage(element: DesignerElement): void {
        if (element.locked || this.isExporting) { return; }
        delete element.imageOverrideUrl;
        this.emitDesign();
    }

    // ==========================================
    // Export selection shared by every export path
    // ==========================================
    private exportIndices(): number[] {
        const count = this.design.pages.length;
        if (this.exportScope === 'current') { return [this.activePageIndex]; }
        if (this.exportScope === 'all') { return Array.from({ length: count }, (_, i) => i); }
        if (this.exportScope === 'selected') {
            const indices = this.design.pages.reduce<number[]>((result, page, index) => {
                if (this.isExportPageSelected(page)) { result.push(index); }
                return result;
            }, []);
            if (!indices.length) { throw new Error('Select at least one page.'); }
            return indices;
        }
        const selected = new Set<number>();
        for (const part of this.exportRange.split(',')) {
            const match = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
            if (!match) { throw new Error('Enter page numbers or ranges, e.g. 1-3, 5.'); }
            const first = Number(match[1]), last = Number(match[2] || match[1]);
            if (first < 1 || last < first || last > count) {
                throw new Error(`Page range must be between 1 and ${count}.`);
            }
            for (let n = first; n <= last; n++) { selected.add(n - 1); }
        }
        if (!selected.size) { throw new Error('Select at least one page.'); }
        return Array.from(selected).sort((a, b) => a - b);
    }

    private selectedExportNodes(indices: number[]): HTMLElement[] {
        const all = Array.from(this.printRoot.nativeElement.querySelectorAll<HTMLElement>('.export-page'));
        const pages = indices.map(index => all[index]);
        if (!pages.length || pages.some(page => !page)) { throw new Error('No selected catalogue pages found.'); }
        return pages;
    }

    private exportFileName(): string {
        return (this.design.name || 'My Catalogue').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 100);
    }

    private needsArabicFont(element: DesignerElement): boolean {
        return element.type === 'text' && this.effectiveFont(element).includes('Catalogue Noto Sans Arabic') ||
            element.type === 'product' && this.productDirection(element) === 'rtl';
    }

    private async ensureExportFonts(indices: number[]): Promise<void> {
        const needsFont = indices.some(index => this.visibleElements(this.design.pages[index]).some(e => this.needsArabicFont(e)));
        if (needsFont) {
            const faces = await Promise.all([
                document.fonts.load('400 16px "Catalogue Noto Sans Arabic"', 'مرحبا'),
                document.fonts.load('700 16px "Catalogue Noto Sans Arabic"', 'مرحبا')
            ]);
            if (faces.some(list => !list.length)) {
                throw new Error('Install the included Catalogue Noto Arabic font assets before exporting Arabic text.');
            }
        }
        await document.fonts.ready;
    }

    private async prepareCapture(indices: number[]): Promise<{ root: HTMLElement; pages: HTMLElement[] }> {
        await this.ensureExportFonts(indices);
        const sources = this.selectedExportNodes(indices);
        for (const page of sources) {
            await this.waitForImages(Array.from(page.querySelectorAll<HTMLImageElement>('img')));
            this.assertExpectedProductImages(page);
        }
        const root = this.printRoot.nativeElement.cloneNode(false) as HTMLElement;
        sources.forEach(page => root.appendChild(page.cloneNode(true)));
        this.printRoot.nativeElement.parentElement.appendChild(root);
        try {
            const images = Array.from(root.querySelectorAll<HTMLImageElement>('img'));
            const cache = new Map<string, Promise<string>>();
            await Promise.all(images.map(async image => {
                const url = image.currentSrc || image.src;
                if (!url) { return; }
                if (!cache.has(url)) { cache.set(url, this.exportImageData(url)); }
                image.removeAttribute('srcset'); image.removeAttribute('sizes');
                image.loading = 'eager';
                image.src = await cache.get(url);
            }));
            await this.waitForImages(images);
            if (images.some(image => !image.naturalWidth)) {
                throw new Error('One or more selected-page images failed to load. Check image URL/CORS or try Print / Save PDF.');
            }
            return { root, pages: Array.from(root.querySelectorAll<HTMLElement>('.export-page')) };
        } catch (error) {
            root.remove();
            throw error;
        }
    }

    private async capturePage(page: HTMLElement): Promise<string> {
        const width = page.offsetWidth, height = page.offsetHeight;
        if (!width || !height) { throw new Error('A selected page has invalid dimensions.'); }
        return domToPng(page, { width, height, scale: 2 });
    }

    private async toJpeg(png: string): Promise<Blob> {
        const image = new Image();
        await new Promise<void>((resolve, reject) => {
            image.onload = () => resolve();
            image.onerror = () => reject(new Error('Unable to convert page to JPG.'));
            image.src = png;
        });
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        if (!context) { throw new Error('Image conversion unavailable.'); }
        context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0);
        try {
            return await new Promise<Blob>((resolve, reject) =>
                canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Unable to encode JPG.')), 'image/jpeg', .92));
        } finally { canvas.width = 0; canvas.height = 0; }
    }

    private downloadBlob(blob: Blob, filename: string): void {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url; link.download = filename;
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    // Store already-compressed PNG/JPEG files in a standard ZIP archive.
    // One download avoids browser blocking of multiple automatic downloads.
    private async zipImages(files: { name: string; blob: Blob }[]): Promise<Blob> {
        if (files.length > 65535) { throw new Error('Too many files for one image ZIP.'); }
        const chunks: BlobPart[] = [], central: BlobPart[] = [];
        let offset = 0, centralSize = 0;
        const table = new Uint32Array(256);
        for (let i = 0; i < 256; i++) {
            let crc = i;
            for (let bit = 0; bit < 8; bit++) { crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
            table[i] = crc >>> 0;
        }
        for (const file of files) {
            const bytes = new Uint8Array(await file.blob.arrayBuffer());
            const name = new TextEncoder().encode(file.name);
            const length = bytes.length;
            let crc = 0xffffffff;
            for (const byte of bytes) { crc = (crc >>> 8) ^ table[(crc ^ byte) & 255]; }
            crc = (crc ^ 0xffffffff) >>> 0;
            if (offset + length + 30 + name.length > 0xffffffff) { throw new Error('Image ZIP exceeds 4 GB. Export fewer pages.'); }
            const local = new DataView(new ArrayBuffer(30));
            local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true);
            local.setUint16(6, 0x0800, true); local.setUint16(12, 33, true);
            local.setUint32(14, crc, true); local.setUint32(18, length, true);
            local.setUint32(22, length, true); local.setUint16(26, name.length, true);
            chunks.push(local.buffer, name, file.blob);
            const entry = new DataView(new ArrayBuffer(46));
            entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true);
            entry.setUint16(6, 20, true); entry.setUint16(8, 0x0800, true);
            entry.setUint16(14, 33, true); entry.setUint32(16, crc, true);
            entry.setUint32(20, length, true); entry.setUint32(24, length, true);
            entry.setUint16(28, name.length, true); entry.setUint32(42, offset, true);
            central.push(entry.buffer, name);
            centralSize += 46 + name.length;
            offset += 30 + name.length + length;
        }
        if (offset + centralSize + 22 > 0xffffffff) { throw new Error('Image ZIP exceeds 4 GB.'); }
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true);
        end.setUint16(10, files.length, true); end.setUint32(12, centralSize, true);
        end.setUint32(16, offset, true);
        return new Blob([...chunks, ...central, end.buffer], { type: 'application/zip' });
    }

    async exportPageImages(format: 'png' | 'jpg'): Promise<void> {
        if (this.isExporting) { return; }
        this.contextMenu = null; this.cancelGuide(); this.exportMenuOpen = false;
        this.isExporting = true; this.exportError = '';
        this.clearSelection(); this.cdr.detectChanges();
        let root: HTMLElement = null;
        try {
            const indices = this.exportIndices();
            const capture = await this.prepareCapture(indices);
            root = capture.root;
            const files: { name: string; blob: Blob }[] = [];
            for (let i = 0; i < capture.pages.length; i++) {
                const png = await this.capturePage(capture.pages[i]);
                const blob = format === 'png' ? await (await fetch(png)).blob() : await this.toJpeg(png);
                files.push({ name: `${this.exportFileName()}-page-${indices[i] + 1}.${format}`, blob });
                await new Promise<void>(resolve => setTimeout(resolve, 0));
            }
            if (files.length === 1) { this.downloadBlob(files[0].blob, files[0].name); }
            else { this.downloadBlob(await this.zipImages(files), `${this.exportFileName()}-${format}-pages.zip`); }
        } catch (error) {
            console.error('Image export failed:', error);
            this.exportError = error instanceof Error ? error.message : 'Unable to export catalogue images.';
        } finally {
            root?.remove(); this.isExporting = false;
            if (!this.destroyed) { this.cdr.detectChanges(); }
        }
    }

    @HostListener('keydown', ['$event'])
    onDesignerKeyDown(event: KeyboardEvent): void {
        if (this.isExporting) { return; }
        const target = event.target as HTMLElement;
        // Never intercept normal text editing, browser clipboard, or form shortcuts.
        if (target?.closest('input, textarea, select, .designer-footer, .export-dropdown, [contenteditable="true"], [contenteditable=""]')) { return; }
        const ctrl = event.ctrlKey || event.metaKey;
        const key = event.key.toLowerCase();
        let handled = true;
        if (ctrl && key === 'z') { event.shiftKey ? this.redo() : this.undo(); }
        else if (ctrl && key === 'y') { this.redo(); }
        else if (ctrl && key === 'c') { this.copySelection(); }
        else if (ctrl && key === 'v') { this.pasteSelection(); }
        else if (ctrl && key === 'd') { this.duplicateSelectedElement(); }
        else if (ctrl && key === 'g') { event.shiftKey ? this.ungroupSelected() : this.groupSelected(); }
        else if (ctrl && key === 'a') { this.setSelection(this.visibleElements(this.activePage).map(e => e.id)); }
        else if (!ctrl && !event.altKey && ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key) && this.editableSelection) {
            const step = event.shiftKey ? 10 : 1;
            this.nudge(key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0,
                key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0);
        }
        else if (key === 'delete' || key === 'backspace') { this.deleteSelectedElement(); }
        else if (key === 'escape') { this.contextMenu = null; this.cancelGuide(); this.clearSelection(); }
        else { handled = false; }
        if (handled) { event.preventDefault(); }
    }

    // ==========================================
    // PDF export
    // ==========================================

    private async exportImageData(url: string): Promise<string> {
        if (url.startsWith('data:')) { return url; }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
            const response = await fetch(url, { mode: 'cors', credentials: 'same-origin', signal: controller.signal });
            if (!response.ok) { throw new Error(`HTTP ${response.status}`); }
            const blob = await response.blob();
            if (!blob.type.startsWith('image/')) { throw new Error('Invalid image response'); }
            return await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result as string);
                reader.onerror = () => reject(reader.error);
                reader.readAsDataURL(blob);
            });
        } catch (error) {
            console.error('Cannot embed catalogue image:', url, error);
            throw new Error('Cannot embed a catalogue image. Check image URL and CORS configuration.');
        } finally { clearTimeout(timer); }
    }



    private assertExpectedProductImages(root: HTMLElement): void {
        const missing = Array.from(root.querySelectorAll<HTMLElement>('[data-expected-image="true"]'))
            .filter(card => !card.querySelector('img'));
        if (missing.length) {
            throw new Error(`${missing.length} product image(s) are missing from the page. Check their image URLs and permissions.`);
        }
    }

    private waitForImages(images: HTMLImageElement[]): Promise<unknown> {

        return Promise.all(images.map(image => new Promise<void>(resolve => {

            if (image.complete) {
                resolve();
                return;
            }

            const done = () => {
                clearTimeout(timer);
                image.removeEventListener('load', done);
                image.removeEventListener('error', done);
                resolve();
            };

            const timer = setTimeout(done, 10000);

            image.addEventListener('load', done);
            image.addEventListener('error', done);
        })));
    }

    // ==========================================
    // Navigation
    // ==========================================

    previousStep(): void {
        this.clearSelection();
        this.emitDesign();
        this.designChanged.emit(JSON.parse(JSON.stringify(this.design)));
        this.previous.emit();
    }

    trackById(index: number, item: { id: string | number }): string | number {
        return item.id;
    }

    async exportModernPdf(): Promise<void> {
        if (this.isExporting) { return; }
        this.contextMenu = null; this.cancelGuide(); this.exportMenuOpen = false;
        this.isExporting = true; this.exportError = '';
        this.clearSelection(); this.cdr.detectChanges();
        let root: HTMLElement = null;
        try {
            const indices = this.exportIndices();
            const capture = await this.prepareCapture(indices);
            root = capture.root;
            let pdf: jsPDF;
            for (let i = 0; i < capture.pages.length; i++) {
                const page = capture.pages[i], width = page.offsetWidth, height = page.offsetHeight;
                const orientation = width > height ? 'landscape' : 'portrait';
                const png = await this.capturePage(page);
                if (i === 0) {
                    pdf = new jsPDF({ orientation, unit: 'px', format: [width, height],
                        hotfixes: ['px_scaling'], compress: true });
                } else { pdf.addPage([width, height], orientation); }
                pdf.addImage(png, 'PNG', 0, 0, width, height, undefined, 'FAST');
                await new Promise<void>(resolve => setTimeout(resolve, 0));
            }
            pdf.save(`${this.exportFileName()}.pdf`);
        } catch (error) {
            console.error('Modern catalogue PDF export failed:', error);
            this.exportError = (error instanceof Error ? error.message : 'Failed to export PDF.') +
                ' If images are blocked by CORS, try Print / Save PDF.';
        } finally {
            root?.remove(); this.isExporting = false;
            if (!this.destroyed) { this.cdr.detectChanges(); }
        }
    }
}