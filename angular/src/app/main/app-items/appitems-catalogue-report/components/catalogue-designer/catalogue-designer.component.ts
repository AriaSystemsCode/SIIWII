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
};
type DesignerPage = Omit<CataloguePage, 'elements'> & { elements: DesignerElement[] };
type DesignerDesign = Omit<CatalogueDesign, 'pages'> & { pages: DesignerPage[] };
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

    @ViewChild('workspace') workspace: ElementRef<HTMLDivElement>;
    @ViewChild('pageCanvas') pageCanvas: ElementRef<HTMLDivElement>;
    @ViewChild('printRoot') printRoot: ElementRef<HTMLDivElement>;

    design: DesignerDesign;
    productsById: { [id: number]: CatalogueProduct } = {};

    activePageIndex = 0;
    selectedIds: string[] = [];
    editingTextId: string = null;

    searchText = '';
    showGrid = false;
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
        { label: 'Tahoma (Arabic)', value: 'Tahoma, Arial, sans-serif' }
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
        this.selectionVersion++;
        cancelAnimationFrame(this.rectFrame);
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
        this.moveable.on('dragEnd', finish);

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
        this.moveable.on('dragGroupEnd', finish);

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
            if (this.isExporting || this.editingTextId || target?.closest('.design-element') ||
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
        if (event.button !== 0 || this.isExporting) { return; }
        const target = event.target as HTMLElement;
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
        const targets = this.editableSelection && !this.editingTextId ? selected : [];
        this.moveable.target = targets.length === 1 ? targets[0] : targets.length ? targets : null;
        this.moveable.keepRatio = targets.length > 1 || this.selectedElement?.shapeType === 'circle';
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
        const next = Math.max(0.1, Math.min(2,
            (workspace.clientWidth - 32) / this.activePage.width,
            (workspace.clientHeight - 32) / this.activePage.height));
        if (Math.abs(this.zoom - next) > 0.001) {
            this.zoom = next;
            this.cdr.detectChanges();
        }
        this.scheduleRect();
    }

    private pageChanged(): void {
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
            'font-family': element.fontFamily || 'inherit',
            'font-style': element.fontStyle || 'normal',
            'text-decoration': element.textDecoration || 'none',
            'color': element.color || '#222222',
            'text-align': element.textAlign || 'left',
            'line-height': String(element.lineHeight ?? 1.3),
            'letter-spacing.px': element.letterSpacing ?? 0
        };
    }

    imageStyles(element: DesignerElement): { [key: string]: string } {
        return {
            '--catalogue-image-fit': element.imageFit || 'contain',
            '--catalogue-image-border': `${element.imageBorderWidth || 0}px solid ${element.imageBorderColor || '#333333'}`,
            '--catalogue-image-radius': `${element.imageRadius || 0}px`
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
        this.activePageIndex = Math.max(0, Math.min(entry.pageIndex, this.design.pages.length - 1));
        this.lastHistory = this.snapshot();
        this.designChanged.emit(JSON.parse(entry.json));
        this.pageChanged();
    }

    @HostListener('keydown', ['$event'])
    onDesignerKeyDown(event: KeyboardEvent): void {
        if (this.isExporting) { return; }
        const target = event.target as HTMLElement;
        // Never intercept normal text editing, browser clipboard, or form shortcuts.
        if (target?.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) { return; }
        const ctrl = event.ctrlKey || event.metaKey;
        const key = event.key.toLowerCase();
        let handled = true;
        if (ctrl && key === 'z') { event.shiftKey ? this.redo() : this.undo(); }
        else if (ctrl && key === 'y') { this.redo(); }
        else if (ctrl && key === 'c') { this.copySelection(); }
        else if (ctrl && key === 'v') { this.pasteSelection(); }
        else if (ctrl && key === 'd') { this.duplicateSelectedElement(); }
        else if (ctrl && key === 'g') { event.shiftKey ? this.ungroupSelected() : this.groupSelected(); }
        else if (ctrl && key === 'a') { this.setSelection(this.activePage.elements.map(e => e.id)); }
        else if (key === 'delete' || key === 'backspace') { this.deleteSelectedElement(); }
        else if (key === 'escape') { this.clearSelection(); }
        else { handled = false; }
        if (handled) { event.preventDefault(); }
    }

    // ==========================================
    // PDF export
    // ==========================================

    // Dashboard-inspired SVG -> PNG -> jsPDF export.
    // Legacy direct PDF remains available for basic designs.
    private requiresDomPdf(element: DesignerElement): boolean {
        return (element.type === 'shape' && !!element.shapeType && element.shapeType !== 'rectangle') ||
            (element.type === 'text' && (!!element.fontFamily && element.fontFamily !== 'inherit' ||
                element.fontStyle === 'italic' || !!element.textDecoration && element.textDecoration !== 'none' ||
                (element.lineHeight ?? 1.3) !== 1.3 || !!element.letterSpacing)) ||
            ((element.type === 'image' || element.type === 'product') &&
                (!!element.imageFit && element.imageFit !== 'contain' || !!element.imageBorderWidth || !!element.imageRadius));
    }

    async exportCataloguePdf(): Promise<void> {
        if (this.isExporting) { return; }
        this.isExporting = true;
        this.exportError = '';
        this.clearSelection();
        this.cdr.detectChanges();
        try {
            await document.fonts.ready;
            const pages = Array.from(this.printRoot.nativeElement
                .querySelectorAll<HTMLElement>('.export-page'));
            if (!pages.length) { throw new Error('No catalogue pages found.'); }
            await this.waitForImages(Array.from(this.printRoot.nativeElement.querySelectorAll<HTMLImageElement>('img')));
            this.assertExpectedProductImages(this.printRoot.nativeElement);
            const dimensions = pages.map(page => ({
                width: page.offsetWidth, height: page.offsetHeight
            }));
            const first = dimensions[0];
            const pdf = new jsPDF({ unit: 'px', format: [first.width, first.height],
                orientation: first.width > first.height ? 'landscape' : 'portrait',
                hotfixes: ['px_scaling'], compress: true });
            const cache = new Map<string, Promise<string>>();
            // Clone every page before asynchronous image loading starts.
            const copies = pages.map(page => this.cloneExportPage(page));
            for (let i = 0; i < copies.length; i++) {
                const { width, height } = dimensions[i];
                if (!width || !height) { throw new Error(`Page ${i + 1} has no dimensions.`); }
                const copy = copies[i];
                await Promise.all(Array.from(copy.querySelectorAll('img')).map(async img => {
                    const url = img.getAttribute('src');
                    if (!url) { return; }
                    if (!cache.has(url)) { cache.set(url, this.exportImageData(url)); }
                    img.removeAttribute('srcset');
                    img.removeAttribute('sizes');
                    img.setAttribute('src', await cache.get(url));
                }));
                const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                svg.setAttribute('width', String(width));
                svg.setAttribute('height', String(height));
                svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
                const foreign = document.createElementNS(svg.namespaceURI, 'foreignObject');
                foreign.setAttribute('width', '100%');
                foreign.setAttribute('height', '100%');
                foreign.appendChild(copy);
                svg.appendChild(foreign);
                const png = await this.catalogueSvgToPng(svg, width, height);
                if (i > 0) { pdf.addPage([width, height], width > height ? 'landscape' : 'portrait'); }
                pdf.addImage(png, 'PNG', 0, 0, width, height, undefined, 'FAST');
                await new Promise<void>(resolve => setTimeout(resolve, 0));
            }
            const name = (this.design.name || 'My Catalogue').replace(/[\\/:*?"<>|]/g, '_');
            pdf.save(`${name}.pdf`);
        } catch (error) {
            console.error('SVG catalogue export failed:', error);
            this.exportError = error instanceof Error ? error.message : 'Export PDF failed.';
        } finally {
            this.isExporting = false;
            if (!this.destroyed) { this.cdr.detectChanges(); }
        }
    }

    private cloneExportPage(page: HTMLElement): HTMLElement {
        const copy = page.cloneNode(true) as HTMLElement;
        const sources = [page, ...Array.from(page.querySelectorAll('*'))];
        const targets = [copy, ...Array.from(copy.querySelectorAll('*'))];
        sources.forEach((source, i) => {
            const target = targets[i] as HTMLElement;
            const computed = window.getComputedStyle(source);
            for (let j = 0; j < computed.length; j++) {
                const property = computed.item(j);
                target.style.setProperty(property, computed.getPropertyValue(property));
            }
            target.style.setProperty('animation', 'none');
            target.style.setProperty('transition', 'none');
            if (source instanceof HTMLImageElement) {
                target.setAttribute('src', source.currentSrc || source.src);
            }
        });
        copy.style.position = 'relative';
        copy.style.left = '0';
        copy.style.top = '0';
        copy.style.margin = '0';
        copy.style.transform = 'none';
        copy.style.overflow = 'hidden';
        copy.style.backgroundImage = 'none';
        copy.classList.remove('show-grid');
        return copy;
    }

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

    private catalogueSvgToPng(svg: SVGSVGElement, width: number, height: number): Promise<string> {
        return new Promise((resolve, reject) => {
            const xml = new XMLSerializer().serializeToString(svg);
            const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
            const img = new Image();
            const cleanup = () => { clearTimeout(timer); URL.revokeObjectURL(url); };
            const timer = setTimeout(() => { cleanup(); reject(new Error('SVG rendering timed out.')); }, 15000);
            img.onload = () => {
                try {
                    const scale = 2;
                    const canvas = document.createElement('canvas');
                    canvas.width = Math.ceil(width * scale);
                    canvas.height = Math.ceil(height * scale);
                    const ctx = canvas.getContext('2d');
                    if (!ctx) { throw new Error('Canvas context unavailable.'); }
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.scale(scale, scale);
                    ctx.drawImage(img, 0, 0, width, height);
                    const png = canvas.toDataURL('image/png');
                    canvas.width = canvas.height = 0;
                    resolve(png);
                } catch (error) { reject(error); }
                finally { cleanup(); }
            };
            img.onerror = () => { cleanup(); reject(new Error('Failed to render catalogue SVG.')); };
            img.src = url;
        });
    }

    async downloadPdf(): Promise<void> {

        if (this.isExporting) {
            return;
        }

        // The legacy direct renderer does not understand all CSS/SVG design styles.
        // Use the shared DOM renderer for enhanced visual features.
        if (this.design.pages.some(page => page.elements.some(element => this.requiresDomPdf(element)))) {
            await this.exportModernPdf();
            return;
        }

        this.isExporting = true;
        this.exportError = '';
        this.clearSelection();

        try {

            const failed: unknown = await this.pdfService.downloadPdf(
                this.design,
                this.productsById
            );

            if (typeof failed === 'number' && failed > 0) {
                this.exportError =
                    `${failed} image(s) could not be loaded and were left out of the PDF. ` +
                    'The image server must allow CORS.';
            }

        } catch (error) {

            console.error('PDF generation failed:', error);

            this.exportError = error instanceof Error
                ? error.message
                : 'Failed to generate PDF.';

        } finally {

            this.isExporting = false;

            if (!this.destroyed) {
                this.cdr.detectChanges();
            }
        }
    }

    async print(): Promise<void> {

        if (this.isExporting) {
            return;
        }

        this.isExporting = true;
        this.exportError = '';
        this.clearSelection();
        this.cdr.detectChanges();

        let printContainer: HTMLElement = null;
        const originalTitle = document.title;
        let printPageStyle: HTMLStyleElement = null;

        const cleanup = () => {

            printContainer?.remove();
            printPageStyle?.remove();
            document.body.classList.remove('catalogue-print-mode');
            document.title = originalTitle;
            window.removeEventListener('afterprint', cleanup);

            this.isExporting = false;

            if (!this.destroyed) {
                this.cdr.detectChanges();
            }
        };

        try {

            await document.fonts.ready;

            printContainer = this.printRoot.nativeElement.cloneNode(true) as HTMLElement;
            printContainer.classList.remove('catalogue-print-root');
            printContainer.classList.add('catalogue-browser-print');
            printContainer.removeAttribute('aria-hidden');

            const images = Array.from(printContainer.querySelectorAll('img'));
            images.forEach(image => image.loading = 'eager');

            // Named CSS pages allow each printed page to request its own paper size.
            const printPages = Array.from(printContainer.querySelectorAll<HTMLElement>('.export-page'));
            const rules = printPages.map((node, index) => {
                const page = this.design.pages[index];
                const name = `cataloguePage${index}`;
                node.style.setProperty('page', name);
                node.style.setProperty('width', `${page.width}px`, 'important');
                node.style.setProperty('height', `${page.height}px`, 'important');
                return `@page ${name} { size: ${page.width}px ${page.height}px; margin: 0; }`;
            });
            printPageStyle = document.createElement('style');
            printPageStyle.textContent = rules.join('\n') + `
                @media screen { .catalogue-browser-print { position: fixed; left: -100000px; top: 0; } }
                @media print {
                    @page { margin: 0; }
                    html, body.catalogue-print-mode { margin: 0 !important; padding: 0 !important; height: auto !important; overflow: visible !important; }
                    body.catalogue-print-mode > :not(.catalogue-browser-print) { display: none !important; }
                    body.catalogue-print-mode > .catalogue-browser-print { display: block !important; position: static !important; }
                    .catalogue-browser-print .export-page { margin: 0 !important; box-shadow: none !important; background-image: none !important;
                        break-inside: avoid; break-after: page; page-break-after: always;
                        -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                    .catalogue-browser-print .export-page:last-child { break-after: auto; page-break-after: auto; }
                }`;
            document.head.appendChild(printPageStyle);

            document.body.appendChild(printContainer);

            await this.waitForImages(images);
            this.assertExpectedProductImages(this.printRoot.nativeElement);

            const failed = images.filter(image => !image.naturalWidth).length;

            if (failed) {
                throw new Error(`${failed} images failed to load.`);
            }

            document.title = this.design.name || 'My Catalogue';
            document.body.classList.add('catalogue-print-mode');
            window.addEventListener('afterprint', cleanup, { once: true });

            // Let the browser apply print styles before printing.
            await new Promise<void>(resolve =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
            );

            window.print();

        } catch (error) {

            console.error('Catalogue print failed', error);

            this.exportError = error instanceof Error
                ? error.message
                : 'Failed to print catalogue.';

            cleanup();
        }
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
        this.isExporting = true;
        this.exportError = '';
        this.clearSelection();
        this.cdr.detectChanges();
        let copy: HTMLElement = null;

        try {
            await document.fonts.ready;
            // Use an attached off-screen copy. Pre-embed all unique image URLs so the
            // screenshot library cannot silently drop images. Cross-origin requests
            // still need permission from the image origin.
            await this.waitForImages(Array.from(this.printRoot.nativeElement.querySelectorAll<HTMLImageElement>('img')));
            this.assertExpectedProductImages(this.printRoot.nativeElement);
            copy = this.printRoot.nativeElement.cloneNode(true) as HTMLElement;
            this.printRoot.nativeElement.parentElement.appendChild(copy);
            const images = Array.from(copy.querySelectorAll<HTMLImageElement>('img'));
            const cache = new Map<string, Promise<string>>();
            await Promise.all(images.map(async image => {
                const url = image.currentSrc || image.src;
                if (!url) { return; }
                if (!cache.has(url)) { cache.set(url, this.exportImageData(url)); }
                image.removeAttribute('srcset');
                image.removeAttribute('sizes');
                image.loading = 'eager';
                image.src = await cache.get(url);
            }));
            await this.waitForImages(images);
            if (images.some(image => !image.naturalWidth)) {
                throw new Error('One or more images failed to load. Try Print / Save PDF or check CORS.');
            }
            const pages = Array.from(copy.querySelectorAll<HTMLElement>('.export-page'));
            if (!pages.length) { throw new Error('No catalogue pages found.'); }

            let pdf: jsPDF;
            for (let i = 0; i < pages.length; i++) {
                const page = pages[i];
                const width = page.offsetWidth, height = page.offsetHeight;
                const orientation = width > height ? 'landscape' : 'portrait';
                page.classList.remove('show-grid');
                page.style.backgroundImage = 'none';
                const png = await domToPng(page, { width, height, scale: 2 });
                if (i === 0) {
                    pdf = new jsPDF({ orientation, unit: 'px', format: [width, height],
                        hotfixes: ['px_scaling'], compress: true });
                } else {
                    pdf.addPage([width, height], orientation);
                }
                pdf.addImage(png, 'PNG', 0, 0, width, height, undefined, 'FAST');
                await new Promise<void>(resolve => setTimeout(resolve, 0));
            }
            const name = (this.design.name || 'My Catalogue').replace(/[\\/:*?"<>|]/g, '_');
            pdf.save(`${name}.pdf`);
        } catch (error) {
            console.error('Modern catalogue PDF export failed:', error);
            this.exportError = (error instanceof Error ? error.message : 'Failed to export PDF.') +
                ' If images are blocked by CORS, try Print / Save PDF.';
        } finally {
            copy?.remove();
            this.isExporting = false;
            if (!this.destroyed) { this.cdr.detectChanges(); }
        }
    }

}
