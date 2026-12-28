import fs from 'node:fs';
import type {
  Cabinet,
  Drawer,
  GrievanceFile,
  GrievanceMetadata,
  PdfDocument,
  SafeTrashItem,
  SearchHit,
  SearchQuery,
} from '@gfs/shared';
import type { AppEvents } from '../events.js';
import { FilesystemService } from './filesystem.js';
import { IndexService } from './index-db.js';
import { writeGrievanceMetadata } from './metadata.js';
import { documentPath, sidecarPath } from './paths.js';
import { TrashService } from './trash.js';

export class StorageService {
  readonly fs: FilesystemService;
  readonly index: IndexService;
  readonly trash: TrashService;

  constructor(
    readonly rootPath: string,
    private readonly events: AppEvents,
  ) {
    this.fs = new FilesystemService(rootPath);
    this.index = new IndexService(rootPath);
    this.trash = new TrashService(rootPath, this.fs);
    this.index.rebuildIndexFromDisk();
  }

  close(): void {
    this.index.close();
  }

  listCabinets(): Cabinet[] {
    return this.fs.listCabinets();
  }

  createCabinet(name: string): Cabinet {
    const cabinet = this.fs.createCabinet(name);
    this.index.upsertCabinet(cabinet.name);
    this.events.emitStorageMutation('cabinet.created', {
      itemType: 'cabinet',
      relativePath: cabinet.relativePath,
      absolutePath: `${this.rootPath}/${cabinet.relativePath}`,
    });
    return cabinet;
  }

  renameCabinet(currentName: string, nextName: string): Cabinet {
    const previous = this.fs.getCabinet(currentName);
    const cabinet = this.fs.renameCabinet(currentName, nextName);
    this.index.rebuildIndexFromDisk();
    this.events.emitStorageMutation('cabinet.renamed', {
      itemType: 'cabinet',
      relativePath: cabinet.relativePath,
      absolutePath: `${this.rootPath}/${cabinet.relativePath}`,
      details: { previousName: previous.name },
    });
    return cabinet;
  }

  getCabinet(name: string): Cabinet {
    return this.fs.getCabinet(name);
  }

  trashCabinet(name: string): SafeTrashItem {
    const item = this.trash.moveCabinet(name);
    this.index.removeByRelativePath(item.originalRelativePath);
    this.events.emitStorageMutation('cabinet.trashed', {
      itemType: 'cabinet',
      relativePath: item.originalRelativePath,
      absolutePath: null,
      details: { trashId: item.id },
    });
    return item;
  }

  listDrawers(cabinet: string): Drawer[] {
    return this.fs.listDrawers(cabinet);
  }

  createDrawer(cabinet: string, name: string): Drawer {
    const drawer = this.fs.createDrawer(cabinet, name);
    this.index.upsertDrawer(drawer.cabinet, drawer.name);
    this.events.emitStorageMutation('drawer.created', {
      itemType: 'drawer',
      relativePath: drawer.relativePath,
      absolutePath: `${this.rootPath}/${drawer.relativePath}`,
    });
    return drawer;
  }

  renameDrawer(cabinet: string, currentName: string, nextName: string): Drawer {
    const drawer = this.fs.renameDrawer(cabinet, currentName, nextName);
    this.index.rebuildIndexFromDisk();
    this.events.emitStorageMutation('drawer.renamed', {
      itemType: 'drawer',
      relativePath: drawer.relativePath,
      absolutePath: `${this.rootPath}/${drawer.relativePath}`,
    });
    return drawer;
  }

  getDrawer(cabinet: string, drawer: string): Drawer {
    return this.fs.getDrawer(cabinet, drawer);
  }

  trashDrawer(cabinet: string, drawer: string): SafeTrashItem {
    const item = this.trash.moveDrawer(cabinet, drawer);
    this.index.removeByRelativePath(item.originalRelativePath);
    this.events.emitStorageMutation('drawer.trashed', {
      itemType: 'drawer',
      relativePath: item.originalRelativePath,
      absolutePath: null,
      details: { trashId: item.id },
    });
    return item;
  }

  listFiles(cabinet: string, drawer: string): GrievanceFile[] {
    return this.fs.listFiles(cabinet, drawer);
  }

  createFile(cabinet: string, drawer: string, name: string): GrievanceFile {
    const file = this.fs.createFile(cabinet, drawer, name);
    this.index.upsertFile(file.cabinet, file.drawer, file.name, file.metadata);
    this.events.emitStorageMutation('file.created', {
      itemType: 'file',
      relativePath: file.relativePath,
      absolutePath: `${this.rootPath}/${file.relativePath}`,
    });
    return file;
  }

  renameFile(cabinet: string, drawer: string, currentName: string, nextName: string): GrievanceFile {
    const file = this.fs.renameFile(cabinet, drawer, currentName, nextName);
    this.index.rebuildIndexFromDisk();
    this.events.emitStorageMutation('file.renamed', {
      itemType: 'file',
      relativePath: file.relativePath,
      absolutePath: `${this.rootPath}/${file.relativePath}`,
    });
    return file;
  }

  getFile(cabinet: string, drawer: string, file: string): GrievanceFile {
    return this.fs.getFile(cabinet, drawer, file);
  }

  trashFile(cabinet: string, drawer: string, file: string): SafeTrashItem {
    const item = this.trash.moveFile(cabinet, drawer, file);
    this.index.removeByRelativePath(item.originalRelativePath);
    this.events.emitStorageMutation('file.trashed', {
      itemType: 'file',
      relativePath: item.originalRelativePath,
      absolutePath: null,
      details: { trashId: item.id },
    });
    return item;
  }

  listDocuments(cabinet: string, drawer: string, file: string): PdfDocument[] {
    return this.fs.listDocuments(cabinet, drawer, file).map((doc) => ({
      ...doc,
      hasOcrText: this.index.documentHasOcr(doc.relativePath),
    }));
  }

  saveDocument(cabinet: string, drawer: string, file: string, filename: string, bytes: Buffer): PdfDocument {
    const doc = this.fs.saveDocument(cabinet, drawer, file, filename, bytes);
    this.index.upsertDocument(doc.cabinet, doc.drawer, doc.file, doc.filename);
    const abs = documentPath(this.rootPath, doc.cabinet, doc.drawer, doc.file, doc.filename);
    this.events.emitStorageMutation('document.saved', {
      itemType: 'document',
      relativePath: doc.relativePath,
      absolutePath: abs,
    });
    this.events.queueDocumentOcr(abs, doc.relativePath);
    return { ...doc, hasOcrText: this.index.documentHasOcr(doc.relativePath) };
  }

  getDocument(cabinet: string, drawer: string, file: string, filename: string): PdfDocument {
    const doc = this.fs.getDocument(cabinet, drawer, file, filename);
    return { ...doc, hasOcrText: this.index.documentHasOcr(doc.relativePath) };
  }

  documentAbsolutePath(cabinet: string, drawer: string, file: string, filename: string): string {
    return this.fs.documentAbsolutePath(cabinet, drawer, file, filename);
  }

  trashDocument(cabinet: string, drawer: string, file: string, filename: string): SafeTrashItem {
    const item = this.trash.moveDocument(cabinet, drawer, file, filename);
    this.index.removeByRelativePath(item.originalRelativePath);
    this.events.emitStorageMutation('document.trashed', {
      itemType: 'document',
      relativePath: item.originalRelativePath,
      absolutePath: null,
      details: { trashId: item.id },
    });
    return item;
  }

  getMetadata(cabinet: string, drawer: string, file: string): GrievanceMetadata {
    return this.fs.getFile(cabinet, drawer, file).metadata;
  }

  saveMetadata(cabinet: string, drawer: string, file: string, metadata: GrievanceMetadata): GrievanceMetadata {
    const record = this.fs.getFile(cabinet, drawer, file);
    const sidecar = sidecarPath(this.rootPath, record.cabinet, record.drawer, record.name);
    const saved = writeGrievanceMetadata(sidecar, metadata);
    this.index.upsertFile(record.cabinet, record.drawer, record.name, saved);
    this.events.emitStorageMutation('metadata.updated', {
      itemType: 'metadata',
      relativePath: `${record.relativePath}/grievance.json`,
      absolutePath: sidecar,
    });
    return saved;
  }

  search(query: SearchQuery): SearchHit[] {
    return this.index.search(query);
  }

  listTrash(): SafeTrashItem[] {
    return this.trash.list();
  }

  restoreTrash(id: string): SafeTrashItem & { restoredRelativePath: string } {
    const restored = this.trash.restore(id);
    this.index.rebuildIndexFromDisk();
    const abs = `${this.rootPath}/${restored.restoredRelativePath}`;
    this.events.emitStorageMutation('trash.restored', {
      itemType: restored.itemType,
      relativePath: restored.restoredRelativePath,
      absolutePath: fs.existsSync(abs) ? abs : null,
      details: { trashId: id, originalRelativePath: restored.originalRelativePath },
    });
    if (restored.itemType === 'document') {
      this.events.queueDocumentOcr(abs, restored.restoredRelativePath);
    }
    return restored;
  }

  permanentlyDeleteTrash(id: string): SafeTrashItem {
    const item = this.trash.permanentlyDelete(id);
    this.events.emitStorageMutation('trash.deleted', {
      itemType: item.itemType,
      relativePath: item.originalRelativePath,
      absolutePath: null,
      details: { trashId: id },
    });
    return item;
  }

  updateDocumentOcrText(relativePath: string, ocrText: string): void {
    this.index.updateDocumentOcrText(relativePath, ocrText);
  }

  queueDocumentOcr(relativePath: string): void {
    const abs = `${this.rootPath}/${relativePath}`;
    this.events.queueDocumentOcr(abs, relativePath);
  }

  listDocumentsNeedingOcr(): string[] {
    return this.index.listDocumentsNeedingOcr();
  }

  rebuildIndexFromDisk(): { cabinets: number; drawers: number; files: number; documents: number } {
    const counts = this.index.rebuildIndexFromDisk();
    this.events.emitStorageMutation('index.rebuilt', {
      itemType: 'index',
      relativePath: '.gfs/index.db',
      absolutePath: `${this.rootPath}/.gfs/index.db`,
      details: counts,
    });
    for (const relativePath of this.index.listDocumentsNeedingOcr()) {
      this.events.queueDocumentOcr(`${this.rootPath}/${relativePath}`, relativePath);
    }
    return counts;
  }
}
