import { AppConsts } from '@shared/AppConsts';

export class AttachmentUrlHelper {
    static getUrl(baseUrl: string, attachmentPath: string): string {
        const value = (attachmentPath || '').trim().replace(/\\/g, '/');
        if (!value) {
            return '';
        }

        if (value.startsWith('assets/')) {
            return '/' + value;
        }

        const base = (baseUrl || '').replace(/\/$/, '');
        const isAbsoluteUrl = /^https?:\/\//i.test(value);
        const url = isAbsoluteUrl ? new URL(value) : undefined;
        const path = (url ? url.pathname : value).replace(/^\/+/, '');
        const segments = path.split('/');
        const appFolder = (AppConsts.siiwiiName || '').trim();

        if (
            appFolder.toLowerCase() === 'orbit' &&
            segments[0]?.toLowerCase() === 'attachments' &&
            segments[1]?.toLowerCase() !== appFolder.toLowerCase()
        ) {
            segments.splice(1, 0, appFolder);
        }

        const normalizedPath = '/' + segments.join('/');
        if (url) {
            url.pathname = normalizedPath;
            return url.toString();
        }

        if (normalizedPath.startsWith('/assets/')) {
            return normalizedPath;
        }

        return `${base}${normalizedPath}`;
    }
}
