export const GRIEVANCE_STATUSES = [
  'Open',
  'Step 1',
  'Step 2',
  'Step 3',
  'Arbitration',
  'Settled',
  'Withdrawn',
] as const;

export const TRASH_ITEM_TYPES = ['cabinet', 'drawer', 'file', 'document'] as const;

export const SEARCH_ENTITY_TYPES = ['cabinet', 'drawer', 'file', 'document', 'metadata'] as const;

export const STORAGE_MUTATION_TYPES = [
  'cabinet.created',
  'cabinet.renamed',
  'cabinet.trashed',
  'drawer.created',
  'drawer.renamed',
  'drawer.trashed',
  'file.created',
  'file.renamed',
  'file.trashed',
  'document.saved',
  'document.trashed',
  'metadata.updated',
  'trash.restored',
  'trash.deleted',
  'index.rebuilt',
  'settings.updated',
] as const;

export const SCANNER_JOB_STATUSES = [
  'queued',
  'scanning',
  'processing',
  'completed',
  'failed',
  'cancelled',
] as const;

export const BACKUP_SYNC_STATES = [
  'idle',
  'synced',
  'waiting',
  'syncing',
  'error',
  'unpaired',
] as const;

export const REMOTE_ROLES = ['officer', 'steward'] as const;

export const APP_FOLDER_NAMES = {
  indexDir: '.gfs',
  indexDb: 'index.db',
  trashDir: '.gfs-trash',
  grievanceSidecar: 'grievance.json',
} as const;

export const DEFAULT_SERVER_PORT = 3847;
export const DEFAULT_SERVER_HOST = '127.0.0.1';
