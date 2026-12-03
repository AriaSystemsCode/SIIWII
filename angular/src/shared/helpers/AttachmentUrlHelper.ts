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
        const hostname = typeof window !== 'undefined'
            ? window.location.hostname.toLowerCase()
            : '';
        const hostParts = hostname.split('.');
        const hostLabel = hostParts.length > 2 && hostParts.slice(-2).join('.') === 'siiwii.net'
            ? hostParts[0]
            : '';
        const appName = hostLabel.replace(/-(?:testing|staging|production|prod|development|dev|qa|uat)$/, '');
        const appFolder = appName && appName !== 'app' ? appName : '';

        if (
            appFolder &&
            segments[0]?.toLowerCase() === 'attachments' &&
            segments[1]?.toLowerCase() !== appFolder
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
