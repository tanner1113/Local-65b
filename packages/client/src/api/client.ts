import type {
  AppSettings,
  AppSettingsUpdate,
  Cabinet,
  Drawer,
  GrievanceFile,
  GrievanceMetadata,
  PdfDocument,
  SafeTrashItem,
  SearchQuery,
  SearchResponse,
} from '@gfs/shared';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `Request failed: ${response.status}`);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return undefined as T;
}

function encode(value: string): string {
  return encodeURIComponent(value);
}

export const api = {
  health: () => request<{ ok: true; rootConfigured: boolean }>('/api/health'),
  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (update: AppSettingsUpdate) =>
    request<AppSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(update) }),

  listCabinets: () => request<Cabinet[]>('/api/cabinets'),
  createCabinet: (name: string) =>
    request<Cabinet>('/api/cabinets', { method: 'POST', body: JSON.stringify({ name }) }),
  getCabinet: (cabinet: string) => request<Cabinet>(`/api/cabinets/${encode(cabinet)}`),

  listDrawers: (cabinet: string) => request<Drawer[]>(`/api/cabinets/${encode(cabinet)}/drawers`),
  createDrawer: (cabinet: string, name: string) =>
    request<Drawer>(`/api/cabinets/${encode(cabinet)}/drawers`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  listFiles: (cabinet: string, drawer: string) =>
    request<GrievanceFile[]>(`/api/cabinets/${encode(cabinet)}/drawers/${encode(drawer)}/files`),
  createFile: (cabinet: string, drawer: string, name: string) =>
    request<GrievanceFile>(`/api/cabinets/${encode(cabinet)}/drawers/${encode(drawer)}/files`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  getFile: (cabinet: string, drawer: string, file: string) =>
    request<GrievanceFile>(
      `/api/cabinets/${encode(cabinet)}/drawers/${encode(drawer)}/files/${encode(file)}`,
    ),

  listDocuments: (cabinet: string, drawer: string, file: string) =>
    request<PdfDocument[]>(
      `/api/cabinets/${encode(cabinet)}/drawers/${encode(drawer)}/files/${encode(file)}/documents`,
    ),
  uploadDocument: (cabinet: string, drawer: string, file: string, pdf: File) => {
    const body = new FormData();
    body.append('file', pdf);
    return request<PdfDocument>(
      `/api/cabinets/${encode(cabinet)}/drawers/${encode(drawer)}/files/${encode(file)}/documents`,
      { method: 'POST', body },
    );
  },
  documentStreamUrl: (cabinet: string, drawer: string, file: string, filename: string) =>
    `/api/cabinets/${encode(cabinet)}/drawers/${encode(drawer)}/files/${encode(file)}/documents/${encode(filename)}/stream`,
  documentDownloadUrl: (cabinet: string, drawer: string, file: string, filename: string) =>
    `/api/cabinets/${encode(cabinet)}/drawers/${encode(drawer)}/files/${encode(file)}/documents/${encode(filename)}/download`,

  getMetadata: (cabinet: string, drawer: string, file: string) =>
    request<GrievanceMetadata>(
      `/api/cabinets/${encode(cabinet)}/drawers/${encode(drawer)}/files/${encode(file)}/metadata`,
    ),
  saveMetadata: (cabinet: string, drawer: string, file: string, metadata: GrievanceMetadata) =>
    request<GrievanceMetadata>(
      `/api/cabinets/${encode(cabinet)}/drawers/${encode(drawer)}/files/${encode(file)}/metadata`,
      { method: 'PUT', body: JSON.stringify(metadata) },
    ),

  search: (query: SearchQuery) => {
    const params = new URLSearchParams();
    params.set('q', query.q);
    if (query.cabinet) params.set('cabinet', query.cabinet);
    if (query.drawer) params.set('drawer', query.drawer);
    if (query.status) params.set('status', query.status);
    if (query.limit) params.set('limit', String(query.limit));
    return request<SearchResponse>(`/api/search?${params.toString()}`);
  },

  listTrash: () => request<SafeTrashItem[]>('/api/trash'),
  restoreTrash: (id: string) => request<SafeTrashItem>(`/api/trash/${encode(id)}/restore`, { method: 'POST' }),
};
