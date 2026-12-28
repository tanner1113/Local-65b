import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { SafeTrashItem, TrashItemType } from '@gfs/shared';
import { NotFoundError } from '../errors.js';
import type { FilesystemService } from './filesystem.js';
import {
  cabinetPath,
  documentPath,
  drawerPath,
  ensureDir,
  filePath,
  resolveUnderRoot,
  trashDir,
  trashItemDir,
} from './paths.js';
import { sanitizePdfFilename, sanitizeWindowsName } from './sanitize.js';

interface TrashMeta extends SafeTrashItem {
  storedName: string;
}

export class TrashService {
  constructor(
    private readonly rootPath: string,
    private readonly fsService: FilesystemService,
  ) {
    ensureDir(trashDir(this.rootPath));
  }

  list(): SafeTrashItem[] {
    const dir = trashDir(this.rootPath);
    if (!fs.existsSync(dir)) {
      return [];
    }
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => this.readMeta(entry.name))
      .filter((item): item is TrashMeta => item !== null)
      .map(({ storedName: _storedName, ...item }) => item)
      .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  moveCabinet(cabinetName: string): SafeTrashItem {
    const name = this.fsService.requireCabinet(cabinetName);
    return this.moveItem('cabinet', name, name, cabinetPath(this.rootPath, name));
  }

  moveDrawer(cabinetName: string, drawerName: string): SafeTrashItem {
    const cabinet = this.fsService.requireCabinet(cabinetName);
    const name = this.fsService.requireDrawer(cabinet, drawerName);
    return this.moveItem('drawer', name, `${cabinet}/${name}`, drawerPath(this.rootPath, cabinet, name));
  }

  moveFile(cabinetName: string, drawerName: string, fileName: string): SafeTrashItem {
    const cabinet = this.fsService.requireCabinet(cabinetName);
    const drawer = this.fsService.requireDrawer(cabinet, drawerName);
    const name = this.fsService.requireFile(cabinet, drawer, fileName);
    return this.moveItem('file', name, `${cabinet}/${drawer}/${name}`, filePath(this.rootPath, cabinet, drawer, name));
  }

  moveDocument(cabinetName: string, drawerName: string, fileName: string, filename: string): SafeTrashItem {
    const cabinet = this.fsService.requireCabinet(cabinetName);
    const drawer = this.fsService.requireDrawer(cabinet, drawerName);
    const file = this.fsService.requireFile(cabinet, drawer, fileName);
    const name = this.fsService.requireDocument(cabinet, drawer, file, filename);
    return this.moveItem(
      'document',
      name,
      `${cabinet}/${drawer}/${file}/${name}`,
      documentPath(this.rootPath, cabinet, drawer, file, name),
    );
  }

  restore(id: string): SafeTrashItem & { restoredRelativePath: string } {
    const meta = this.requireMeta(id);
    const itemDir = trashItemDir(this.rootPath, id);
    const source = path.join(itemDir, 'content', meta.storedName);
    if (!fs.existsSync(source)) {
      throw new NotFoundError('Trash item contents are missing');
    }

    const originalAbs = resolveUnderRoot(this.rootPath, meta.originalRelativePath);
    const parentAbs = path.dirname(originalAbs);
    ensureDir(parentAbs);

    const desiredName = path.basename(originalAbs);
    const restoredName = this.fsService.uniqueName(parentAbs, desiredName, meta.itemType === 'document');
    const dest = path.join(parentAbs, restoredName);
    fs.renameSync(source, dest);
    fs.rmSync(itemDir, { recursive: true, force: true });

    const restoredRelativePath = meta.originalRelativePath
      .split('/')
      .slice(0, -1)
      .concat(restoredName)
      .join('/');

    return { ...stripStored(meta), restoredRelativePath };
  }

  permanentlyDelete(id: string): SafeTrashItem {
    const meta = this.requireMeta(id);
    fs.rmSync(trashItemDir(this.rootPath, id), { recursive: true, force: true });
    return stripStored(meta);
  }

  private moveItem(itemType: TrashItemType, name: string, originalRelativePath: string, sourceAbs: string): SafeTrashItem {
    const id = randomUUID();
    const itemDir = trashItemDir(this.rootPath, id);
    const contentDir = path.join(itemDir, 'content');
    ensureDir(contentDir);
    const storedName = itemType === 'document' ? sanitizePdfFilename(name) : sanitizeWindowsName(name);
    fs.renameSync(sourceAbs, path.join(contentDir, storedName));
    const meta: TrashMeta = {
      id,
      itemType,
      name,
      originalRelativePath,
      deletedAt: new Date().toISOString(),
      storedName,
    };
    fs.writeFileSync(path.join(itemDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
    return stripStored(meta);
  }

  private requireMeta(id: string): TrashMeta {
    const meta = this.readMeta(id);
    if (!meta) {
      throw new NotFoundError(`Trash item "${id}" was not found`);
    }
    return meta;
  }

  private readMeta(id: string): TrashMeta | null {
    const metaPath = path.join(trashItemDir(this.rootPath, id), 'meta.json');
    if (!fs.existsSync(metaPath)) {
      return null;
    }
    const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as TrashMeta;
    return raw;
  }
}

function stripStored(meta: TrashMeta): SafeTrashItem {
  return {
    id: meta.id,
    itemType: meta.itemType,
    name: meta.name,
    originalRelativePath: meta.originalRelativePath,
    deletedAt: meta.deletedAt,
  };
}
