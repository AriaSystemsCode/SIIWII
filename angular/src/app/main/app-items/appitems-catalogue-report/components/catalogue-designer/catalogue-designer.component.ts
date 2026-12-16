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
    ChangeDetectorRef
} from '@angular/core';

import Moveable from 'moveable';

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

type CataloguePaperSize = 'A3' | 'A4' | 'A5' | 'Letter';
type CatalogueOrientation = 'portrait' | 'landscape';

@Component({
    selector: 'app-catalogue-designer',
    templateUrl: './catalogue-designer.component.html',
    styleUrls: ['./catalogue-designer.component.scss']
})
export class CatalogueDesignerComponent
    implements OnInit, AfterViewInit, OnDestroy {

    @Input() printInfoParam: ProductCatalogueReportParams;
    @Input() products: CatalogueProduct[] = [];
    @Input() initialDesign: CatalogueDesign;

    @Output() previous = new EventEmitter<void>();
    @Output() designChanged = new EventEmitter<CatalogueDesign>();

    @ViewChild('workspace') workspace: ElementRef<HTMLDivElement>;
    @ViewChild('pageCanvas') pageCanvas: ElementRef<HTMLDivElement>;
    @ViewChild('printRoot') printRoot: ElementRef<HTMLDivElement>;

    design: CatalogueDesign;
    productsById: { [id: number]: CatalogueProduct } = {};

    activePageIndex = 0;
    selectedElement: CatalogueElement = null;
    editingTextId: string = null;

    searchText = '';
    showGrid = false;
    isExporting = false;
    exportError = '';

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
    ];

    private moveable: Moveable;
    private selectionVersion = 0;
    private draggedProduct: CatalogueProduct = null;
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

        this.products.forEach(product => {
            this.productsById[product.id] = product;
        });

        this.design = this.initialDesign?.pages?.length
            ? JSON.parse(JSON.stringify(this.initialDesign))
            : {
                version: 1,
                name: this.printInfoParam?.reportTitle || 'My Catalogue',
                pages: [this.createPage()]
            };
    }

    ngAfterViewInit(): void {
        this.initializeMoveable();
    }

    ngOnDestroy(): void {

        this.destroyed = true;
        this.moveable?.destroy();

        if (this.imageReader?.readyState === 1) {
            this.imageReader.abort();
        }
    }

    // ==========================================
    // Getters
    // ==========================================

    get activePage(): CataloguePage {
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
        page.elements.forEach(element => {
            element.x = Math.max(0, Math.min(element.x, width - element.width));
            element.y = Math.max(0, Math.min(element.y, height - element.height));
        });
        this.emitDesign();
        this.cdr.detectChanges();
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

    private createPage(): CataloguePage {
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
    }

    selectPage(index: number): void {
        this.clearSelection();
        this.activePageIndex = index;
    }

    duplicatePage(): void {

        this.clearSelection();

        const page: CataloguePage = JSON.parse(JSON.stringify(this.activePage));

        page.id = createCatalogueId();
        page.elements.forEach(element => element.id = createCatalogueId());

        this.design.pages.splice(this.activePageIndex + 1, 0, page);
        this.activePageIndex++;
        this.emitDesign();
    }

    deletePage(): void {

        if (this.design.pages.length <= 1) {
            return;
        }

        this.clearSelection();
        this.design.pages.splice(this.activePageIndex, 1);
        this.activePageIndex = Math.max(0, this.activePageIndex - 1);
        this.emitDesign();
    }

    // ==========================================
    // Product drag and drop
    // ==========================================

    onProductDragStart(event: DragEvent, product: CatalogueProduct): void {

        this.draggedProduct = product;

        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'copy';
            event.dataTransfer.setData('text/plain', product.id.toString());
        }
    }

    onProductDragEnd(): void {
        this.draggedProduct = null;
    }

    onPageDragOver(event: DragEvent): void {

        if (!this.draggedProduct) {
            return;
        }

        event.preventDefault();

        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'copy';
        }
    }

    onPageDrop(event: DragEvent): void {

        event.preventDefault();

        if (!this.draggedProduct) {
            return;
        }

        const rect = this.pageCanvas.nativeElement.getBoundingClientRect();

        this.addProduct(
            this.draggedProduct,
            event.clientX - rect.left,
            event.clientY - rect.top
        );

        this.draggedProduct = null;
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
            textAlign: 'left'
        });
    }

    addShape(): void {
        this.addElement({
            id: createCatalogueId(),
            type: 'shape',
            x: 50,
            y: 100,
            width: 200,
            height: 150,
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

            if (this.destroyed || !page) {
                return;
            }

            const element: CatalogueElement = {
                id: createCatalogueId(),
                type: 'image',
                x: 50,
                y: 100,
                width: 300,
                height: 250,
                rotation: 0,
                zIndex: Math.max(0, ...page.elements.map(e => e.zIndex)) + 1,
                imageUrl: this.imageReader.result as string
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

    private addElement(element: CatalogueElement): void {
        this.activePage.elements.push(element);
        this.cdr.detectChanges();
        this.selectElementById(element.id);
        this.emitDesign();
    }

    // ==========================================
    // Moveable
    // ==========================================

    private initializeMoveable(): void {

        if (!this.workspace?.nativeElement) {
            return;
        }

        this.moveable = new Moveable(this.workspace.nativeElement, {
            target: null,
            container: this.workspace.nativeElement,
            checkInput: true,
            renderDirections: ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'],
            rotationPosition: 'top',
            draggable: true,
            resizable: true,
            rotatable: true,
            snappable: true,
            snapThreshold: 5,
            snapDirections: {
                top: true,
                left: true,
                bottom: true,
                right: true,
                center: true,
                middle: true
            },
            origin: false,
            keepRatio: false,
            throttleDrag: 0,
            throttleResize: 0,
            throttleRotate: 0
        });

        const finish = () => {
            this.emitDesign();
            this.cdr.detectChanges();
        };

        // Drag
        this.moveable.on('dragStart', event => {
            if (this.selectedElement) {
                event.set([this.selectedElement.x, this.selectedElement.y]);
            }
        });

        this.moveable.on('drag', event => {

            const element = this.selectedElement;

            if (!element) {
                return;
            }

            [element.x, element.y] = event.beforeTranslate;
            event.target.style.transform = this.getTransform(element);
        });

        this.moveable.on('dragEnd', finish);

        // Resize
        this.moveable.on('resizeStart', event => {

            event.setMin([20, 20]);

            if (this.selectedElement && event.dragStart) {
                event.dragStart.set([this.selectedElement.x, this.selectedElement.y]);
            }
        });

        this.moveable.on('resize', event => {

            const element = this.selectedElement;

            if (!element) {
                return;
            }

            element.width = Math.max(20, event.width);
            element.height = Math.max(20, event.height);
            [element.x, element.y] = event.drag.beforeTranslate;

            event.target.style.width = `${element.width}px`;
            event.target.style.height = `${element.height}px`;
            event.target.style.transform = this.getTransform(element);
        });

        this.moveable.on('resizeEnd', finish);

        // Rotate
        this.moveable.on('rotateStart', event => {
            if (this.selectedElement) {
                event.set(this.selectedElement.rotation);
            }
        });

        this.moveable.on('rotate', event => {

            const element = this.selectedElement;

            if (!element) {
                return;
            }

            element.rotation = event.beforeRotate;
            [element.x, element.y] = event.drag.beforeTranslate;
            event.target.style.transform = this.getTransform(element);
        });

        this.moveable.on('rotateEnd', finish);
    }

    // ==========================================
    // Selection and text editing
    // ==========================================

    selectElement(event: MouseEvent, element: CatalogueElement): void {

        if (event.button !== 0 || this.editingTextId === element.id) {
            return;
        }

        // Do not stop propagation: Moveable needs the original mouse event.
        const target = event.currentTarget as HTMLElement;

        if (this.selectedElement?.id === element.id && this.moveable?.target === target) {
            return;
        }

        this.editingTextId = null;
        this.selectedElement = element;

        if (!this.moveable) {
            return;
        }

        const version = ++this.selectionVersion;

        this.moveable.waitToChangeTarget().then(() => {

            if (this.destroyed || version !== this.selectionVersion || this.editingTextId) {
                return;
            }

            this.moveable.updateRect();
            this.moveable.dragStart(event);
        });

        this.setMoveableTarget(target);
    }

    onCanvasMouseDown(event: MouseEvent): void {

        const target = event.target as HTMLElement;

        if (target.closest('.design-element') || this.moveable?.isMoveableElement(target)) {
            return;
        }

        this.clearSelection();
    }

    startTextEditing(event: MouseEvent, element: CatalogueElement): void {

        if (element.type !== 'text') {
            return;
        }

        event.stopPropagation();

        this.selectionVersion++;
        this.selectedElement = element;
        this.editingTextId = element.id;

        if (this.moveable) {
            this.moveable.target = null;
        }

        this.cdr.detectChanges();

        const editor = this.pageCanvas.nativeElement.querySelector<HTMLTextAreaElement>(
            `[data-text-editor-id="${element.id}"]`
        );

        editor?.focus();
        editor?.setSelectionRange(editor.value.length, editor.value.length);
    }

    finishTextEditing(element: CatalogueElement): void {

        if (this.editingTextId !== element.id) {
            return;
        }

        this.editingTextId = null;
        this.emitDesign();
        this.cdr.detectChanges();
        this.selectElementById(element.id);
    }

    onTextEditorKeyDown(event: KeyboardEvent, element: CatalogueElement): void {

        event.stopPropagation();

        if (event.key === 'Escape' || (event.key === 'Enter' && event.ctrlKey)) {
            event.preventDefault();
            this.finishTextEditing(element);
        }
    }

    private selectElementById(id: string): void {

        this.selectedElement = this.activePage.elements.find(e => e.id === id);

        const target = this.pageCanvas.nativeElement
            .querySelector<HTMLElement>(`[data-element-id="${id}"]`);

        if (target) {
            this.setMoveableTarget(target);
        }
    }

    private setMoveableTarget(target: HTMLElement): void {

        if (!this.moveable) {
            return;
        }

        this.moveable.target = target;

        this.moveable.elementGuidelines = Array.from(
            this.pageCanvas.nativeElement.querySelectorAll<HTMLElement>('.design-element')
        ).filter(element => element !== target);

        requestAnimationFrame(() => {
            if (!this.destroyed) {
                this.moveable?.updateRect();
            }
        });
    }

    clearSelection(): void {

        this.selectionVersion++;

        if (this.editingTextId) {
            this.editingTextId = null;
            this.emitDesign();
        }

        this.selectedElement = null;

        if (this.moveable) {
            this.moveable.target = null;
        }
    }

    getTransform(element: CatalogueElement): string {
        return `translate(${element.x}px, ${element.y}px) rotate(${element.rotation}deg)`;
    }

    // ==========================================
    // Element management
    // ==========================================

    deleteSelectedElement(): void {

        if (!this.selectedElement) {
            return;
        }

        const id = this.selectedElement.id;

        this.clearSelection();
        this.activePage.elements = this.activePage.elements.filter(e => e.id !== id);
        this.emitDesign();
    }

    duplicateSelectedElement(): void {

        if (!this.selectedElement) {
            return;
        }

        const element: CatalogueElement = JSON.parse(JSON.stringify(this.selectedElement));

        element.id = createCatalogueId();
        element.x += 20;
        element.y += 20;
        element.zIndex = this.getNextZIndex();

        this.addElement(element);
    }

    bringToFront(): void {

        if (!this.selectedElement) {
            return;
        }

        this.selectedElement.zIndex = this.getNextZIndex();
        this.emitDesign();
    }

    sendToBack(): void {

        if (!this.selectedElement) {
            return;
        }

        const selected = this.selectedElement;

        this.activePage.elements
            .filter(e => e.id !== selected.id)
            .sort((a, b) => a.zIndex - b.zIndex)
            .forEach((e, i) => e.zIndex = i + 2);

        selected.zIndex = 1;
        this.emitDesign();
    }

    private getNextZIndex(): number {
        return Math.max(0, ...this.activePage.elements.map(e => e.zIndex)) + 1;
    }

    updateSelectedElement(): void {

        const element = this.selectedElement;

        if (!element) {
            return;
        }

        element.x = Number(element.x) || 0;
        element.y = Number(element.y) || 0;
        element.width = Math.max(20, Number(element.width) || 20);
        element.height = Math.max(20, Number(element.height) || 20);
        element.rotation = Number(element.rotation) || 0;

        this.emitDesign();

        requestAnimationFrame(() => this.moveable?.updateRect());
    }

    emitDesign(): void {
        this.designChanged.emit(JSON.parse(JSON.stringify(this.design)));
    }

    // ==========================================
    // PDF export
    // ==========================================

    async downloadPdf(): Promise<void> {

        if (this.isExporting) {
            return;
        }

        this.isExporting = true;
        this.exportError = '';
        this.clearSelection();

        try {

            const failed = await this.pdfService.downloadPdf(
                this.design,
                this.productsById
            );

            if (failed) {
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
            printPageStyle.textContent = rules.join('\n');
            document.head.appendChild(printPageStyle);

            document.body.appendChild(printContainer);

            await this.waitForImages(images);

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
        this.emitDesign();
        this.previous.emit();
    }

    trackById(index: number, item: { id: string | number }): string | number {
        return item.id;
    }
}