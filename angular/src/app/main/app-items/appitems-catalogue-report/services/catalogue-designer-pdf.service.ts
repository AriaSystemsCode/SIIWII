import { Injectable } from '@angular/core';
import { jsPDF } from 'jspdf';

import {
    CatalogueDesign,
    CataloguePage,
    CatalogueElement,
    CatalogueProduct,
    createDefaultProductSettings
} from '../models/catalogue-designer.model';

type ProductMap = { [id: number]: CatalogueProduct };

interface PdfImage {
    data: string;
    width: number;
    height: number;
    alias: string;
}

@Injectable({ providedIn: 'root' })
export class CatalogueDesignerPdfService {

    private readonly maxImageSize = 1600;
    private readonly loadTimeout = 15000;

    /**
     * Builds and downloads the PDF.
     * Returns the number of images that could not be loaded
     * (they are skipped instead of blocking the download).
     */
    async downloadPdf(
        design: CatalogueDesign,
        productsById: ProductMap
    ): Promise<number> {

        if (!design?.pages?.length) {
            throw new Error('No catalogue pages found.');
        }

        const { images, failed } =
            await this.loadImages(design, productsById);

        const first = design.pages[0];

        const pdf = new jsPDF({
            orientation: this.orientation(first),
            unit: 'px',
            format: [first.width, first.height],
            hotfixes: ['px_scaling'],
            compress: true
        });

        pdf.setProperties({
            title: design.name || 'My Catalogue',
            creator: 'SIIWII Web to Print'
        });

        design.pages.forEach((page, index) => {

            if (index > 0) {
                pdf.addPage(
                    [page.width, page.height],
                    this.orientation(page)
                );
            }

            this.renderPage(pdf, page, productsById, images);
        });

        pdf.save(`${design.name || 'My Catalogue'}.pdf`);

        return failed;
    }

    private orientation(page: CataloguePage): 'landscape' | 'portrait' {
        return page.width > page.height ? 'landscape' : 'portrait';
    }

    // ==========================================
    // Rendering
    // ==========================================

    private renderPage(
        pdf: jsPDF,
        page: CataloguePage,
        productsById: ProductMap,
        images: Map<string, PdfImage>
    ): void {

        pdf.setFillColor(page.background || '#ffffff');
        pdf.rect(0, 0, page.width, page.height, 'F');

        const elements = [...page.elements]
            .sort((a, b) => a.zIndex - b.zIndex);

        pdf.advancedAPI(doc => {

            doc.saveGraphicsState();

            // Hide anything outside the page.
            doc.rect(0, 0, page.width, page.height);
            doc.clip();
            doc.discardPath();

            elements.forEach(element =>
                this.renderElement(doc, element, productsById, images)
            );

            doc.restoreGraphicsState();
        });
    }

    private renderElement(
        pdf: jsPDF,
        element: CatalogueElement,
        productsById: ProductMap,
        images: Map<string, PdfImage>
    ): void {

        if (element.width <= 0 || element.height <= 0) {
            return;
        }

        pdf.saveGraphicsState();

        this.applyTransformation(pdf, element);

        // Clip content to the element box.
        pdf.rect(0, 0, element.width, element.height);
        pdf.clip();
        pdf.discardPath();

        switch (element.type) {

            case 'text':
                this.renderText(pdf, element);
                break;

            case 'image':
                this.drawImage(
                    pdf,
                    images.get(element.imageUrl),
                    0, 0,
                    element.width,
                    element.height
                );
                break;

            case 'shape':
                pdf.setFillColor(element.background || '#4a0d4a');
                pdf.rect(0, 0, element.width, element.height, 'F');
                break;

            case 'product':
                this.renderProduct(
                    pdf,
                    element,
                    productsById[element.productId],
                    images
                );
                break;
        }

        pdf.restoreGraphicsState();
    }

    /** Moves and rotates around the element center. */
    private applyTransformation(
        pdf: jsPDF,
        element: CatalogueElement
    ): void {

        const angle = (element.rotation || 0) * Math.PI / 180;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);

        const cx = element.width / 2;
        const cy = element.height / 2;

        pdf.setCurrentTransformationMatrix(
            pdf.Matrix(
                cos,
                sin,
                -sin,
                cos,
                element.x + cx - cos * cx + sin * cy,
                element.y + cy - sin * cx - cos * cy
            )
        );
    }

    private renderText(
        pdf: jsPDF,
        element: CatalogueElement
    ): void {

        const align = element.textAlign || 'left';

        pdf.setFont(
            'helvetica',
            element.fontWeight === 'bold' ? 'bold' : 'normal'
        );
        pdf.setFontSize((element.fontSize || 16) * 0.75);
        pdf.setTextColor(element.color || '#333333');
        pdf.setLineHeightFactor(1.3);

        const x =
            align === 'center' ? element.width / 2 :
            align === 'right' ? element.width : 0;

        pdf.text(element.text || '', x, 0, {
            baseline: 'top',
            align,
            maxWidth: element.width
        });
    }

    private renderProduct(
        pdf: jsPDF,
        element: CatalogueElement,
        product: CatalogueProduct,
        images: Map<string, PdfImage>
    ): void {

        if (!product) {
            return;
        }

        const settings = {
            ...createDefaultProductSettings(),
            ...element.settings
        };

        const padding = 8;
        const contentWidth = Math.max(1, element.width - padding * 2);
        const contentHeight = Math.max(1, element.height - padding * 2);

        const price = product.price != null
            ? `${product.currency || ''} ${Number(product.price).toFixed(2)}`
            : '';

        const candidates = [
            { show: settings.showName, text: product.name, size: 16, bold: true, color: '#333333' },
            { show: settings.showCode, text: product.code, size: 12, bold: false, color: '#777777' },
            { show: settings.showDescription, text: product.description, size: 12, bold: false, color: '#555555' },
            { show: settings.showPrice, text: price, size: 14, bold: true, color: '#333333' },
            { show: settings.showSizes, text: product.sizes?.join(' · '), size: 12, bold: false, color: '#555555' },
            { show: settings.showColors, text: product.colors?.join(' · '), size: 12, bold: false, color: '#555555' }
        ];

        const fields = candidates
            .filter(field => field.show && field.text)
            .map(field => {

                pdf.setFont('helvetica', field.bold ? 'bold' : 'normal');
                pdf.setFontSize(field.size * 0.75);

                const lines: string[] =
                    pdf.splitTextToSize(field.text.trim(), contentWidth);

                return {
                    ...field,
                    lines,
                    height: lines.length * field.size * 1.3 + 4
                };
            });

        const textHeight = fields.reduce((sum, f) => sum + f.height, 0);

        let y = padding;

        if (settings.showImage && product.imageUrl) {

            const imageHeight = Math.max(
                0,
                contentHeight - textHeight - (fields.length ? 8 : 0)
            );

            this.drawImage(
                pdf,
                images.get(product.imageUrl),
                padding, y,
                contentWidth,
                imageHeight
            );

            y += imageHeight + 8;
        }

        for (const field of fields) {

            pdf.setFont('helvetica', field.bold ? 'bold' : 'normal');
            pdf.setFontSize(field.size * 0.75);
            pdf.setTextColor(field.color);
            pdf.setLineHeightFactor(1.3);

            pdf.text(field.lines, padding, y, { baseline: 'top' });

            y += field.height;
        }
    }

    /** Draws the image centered, keeping its aspect ratio. */
    private drawImage(
        pdf: jsPDF,
        image: PdfImage | undefined,
        x: number,
        y: number,
        width: number,
        height: number
    ): void {

        if (!image || width <= 0 || height <= 0) {
            return;
        }

        const ratio = Math.min(
            width / image.width,
            height / image.height
        );

        const w = image.width * ratio;
        const h = image.height * ratio;

        pdf.addImage(
            image.data,
            'JPEG',
            x + (width - w) / 2,
            y + (height - h) / 2,
            w,
            h,
            image.alias,
            'FAST'
        );
    }

    // ==========================================
    // Image loading
    // ==========================================

    private async loadImages(
        design: CatalogueDesign,
        productsById: ProductMap
    ): Promise<{ images: Map<string, PdfImage>; failed: number }> {

        const urls = new Set<string>();

        for (const page of design.pages) {
            for (const element of page.elements) {

                if (element.type === 'image' && element.imageUrl) {
                    urls.add(element.imageUrl);
                }

                if (element.type === 'product') {

                    const product = productsById[element.productId];

                    const settings = {
                        ...createDefaultProductSettings(),
                        ...element.settings
                    };

                    if (settings.showImage && product?.imageUrl) {
                        urls.add(product.imageUrl);
                    }
                }
            }
        }

        const images = new Map<string, PdfImage>();
        let failed = 0;

        await Promise.all(
            Array.from(urls).map(async (url, index) => {
                try {
                    images.set(url, await this.loadImage(url, `image_${index}`));
                } catch (error) {
                    failed++;
                    console.error('Failed to load PDF image:', url, error);
                }
            })
        );

        return { images, failed };
    }

    /** Fetches an image and re-encodes it as a resized JPEG. */
    private async loadImage(url: string, alias: string): Promise<PdfImage> {

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.loadTimeout);

        let objectUrl: string;

        try {

            // cache: 'reload' is important. The sidebar already loaded this
            // URL through <img> (no CORS). The browser may reuse that cached
            // copy, which has no CORS headers, and the fetch would fail.
            const response = await fetch(url, {
                mode: 'cors',
                cache: 'reload',
                signal: controller.signal
            });

            if (!response.ok) {
                throw new Error(`Image request failed: ${response.status}`);
            }

            objectUrl = URL.createObjectURL(await response.blob());

            const img = new Image();
            img.src = objectUrl;
            await img.decode();

            const scale = Math.min(
                1,
                this.maxImageSize / Math.max(img.naturalWidth, img.naturalHeight)
            );

            const width = Math.max(1, Math.round(img.naturalWidth * scale));
            const height = Math.max(1, Math.round(img.naturalHeight * scale));

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;

            const context = canvas.getContext('2d');

            // JPEG has no transparency, so paint white first.
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, width, height);
            context.drawImage(img, 0, 0, width, height);

            const data = canvas.toDataURL('image/jpeg', 0.88);

            canvas.width = 0;
            canvas.height = 0;

            return { data, width, height, alias };

        } finally {

            clearTimeout(timer);

            if (objectUrl) {
                URL.revokeObjectURL(objectUrl);
            }
        }
    }
}