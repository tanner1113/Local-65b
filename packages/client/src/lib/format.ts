import type { TrashItemType } from '@gfs/shared';

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatBytes(size: number): string {
  if (size < 1024) {
    return `${size} bytes`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function trashKindLabel(itemType: TrashItemType): string {
  switch (itemType) {
    case 'cabinet':
      return 'Cabinet';
    case 'drawer':
      return 'Drawer';
    case 'file':
      return 'File';
    case 'document':
      return 'PDF';
  }
}

export function originalLocationLabel(relativePath: string): string {
  return relativePath
    .split(/[\\/]/)
    .filter(Boolean)
    .join(' / ');
}

export function fileHref(cabinet: string, drawer?: string, file?: string, documentName?: string): string {
  const parts = ['/cabinet', encodeURIComponent(cabinet)];
  if (drawer) {
    parts.push('drawer', encodeURIComponent(drawer));
  }
  if (file) {
    parts.push('file', encodeURIComponent(file));
  }
  const path = parts.join('/');
  if (documentName) {
    return `${path}?doc=${encodeURIComponent(documentName)}`;
  }
  return path;
}

export function ensurePdfName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    return 'scan.pdf';
  }
  return trimmed.toLowerCase().endsWith('.pdf') ? trimmed : `${trimmed}.pdf`;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printUrl(url: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('title', 'Print');
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.src = url;
  frame.onload = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };
  document.body.appendChild(frame);
  window.setTimeout(() => frame.remove(), 60_000);
}
