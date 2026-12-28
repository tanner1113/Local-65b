import fs from 'node:fs';
import path from 'node:path';
import type { Cabinet, Drawer, GrievanceFile, PdfDocument } from '@gfs/shared';
import { APP_FOLDER_NAMES } from '@gfs/shared';
import { ConflictError, NotFoundError } from '../errors.js';
import { readGrievanceMetadata } from './metadata.js';
import {
  cabinetPath,
  documentPath,
  drawerPath,
  ensureDir,
  filePath,
  isHiddenAppName,
  relativeFromRoot,
  sidecarPath,
} from './paths.js';
import { sanitizePdfFilename, sanitizeWindowsName } from './sanitize.js';

export class FilesystemService {
  constructor(private readonly rootPath: string) {
    ensureDir(this.rootPath);
  }

  get root(): string {
    return this.rootPath;
  }

  listCabinets(): Cabinet[] {
    return this.listVisibleDirs(this.rootPath).map((name) => ({
      name,
      relativePath: name,
      drawerCount: this.listVisibleDirs(cabinetPath(this.rootPath, name)).length,
    }));
  }

  createCabinet(rawName: string): Cabinet {
    const name = sanitizeWindowsName(rawName);
    const abs = cabinetPath(this.rootPath, name);
    if (fs.existsSync(abs)) {
      throw new ConflictError(`Cabinet "${name}" already exists`);
    }
    fs.mkdirSync(abs);
    return { name, relativePath: name, drawerCount: 0 };
  }

  renameCabinet(currentName: string, rawName: string): Cabinet {
    const from = this.requireCabinet(currentName);
    const name = sanitizeWindowsName(rawName);
    if (name === from) {
      return this.getCabinet(name);
    }
    const dest = cabinetPath(this.rootPath, name);
    if (fs.existsSync(dest)) {
      throw new ConflictError(`Cabinet "${name}" already exists`);
    }
    fs.renameSync(cabinetPath(this.rootPath, from), dest);
    return this.getCabinet(name);
  }

  getCabinet(rawName: string): Cabinet {
    const name = this.requireCabinet(rawName);
    return {
      name,
      relativePath: name,
      drawerCount: this.listVisibleDirs(cabinetPath(this.rootPath, name)).length,
    };
  }

  listDrawers(cabinetName: string): Drawer[] {
    const cabinet = this.requireCabinet(cabinetName);
    return this.listVisibleDirs(cabinetPath(this.rootPath, cabinet)).map((name) => ({
      name,
      cabinet,
      relativePath: `${cabinet}/${name}`,
      fileCount: this.listVisibleDirs(drawerPath(this.rootPath, cabinet, name)).length,
    }));
  }

  createDrawer(cabinetName: string, rawName: string): Drawer {
    const cabinet = this.requireCabinet(cabinetName);
    const name = sanitizeWindowsName(rawName);
    const abs = drawerPath(this.rootPath, cabinet, name);
    if (fs.existsSync(abs)) {
      throw new ConflictError(`Drawer "${name}" already exists`);
    }
    fs.mkdirSync(abs);
    return { name, cabinet, relativePath: `${cabinet}/${name}`, fileCount: 0 };
  }

  renameDrawer(cabinetName: string, currentName: string, rawName: string): Drawer {
    const cabinet = this.requireCabinet(cabinetName);
    const from = this.requireDrawer(cabinet, currentName);
    const name = sanitizeWindowsName(rawName);
    if (name === from) {
      return this.getDrawer(cabinet, name);
    }
    const dest = drawerPath(this.rootPath, cabinet, name);
    if (fs.existsSync(dest)) {
      throw new ConflictError(`Drawer "${name}" already exists`);
    }
    fs.renameSync(drawerPath(this.rootPath, cabinet, from), dest);
    return this.getDrawer(cabinet, name);
  }

  getDrawer(cabinetName: string, drawerName: string): Drawer {
    const cabinet = this.requireCabinet(cabinetName);
    const name = this.requireDrawer(cabinet, drawerName);
    return {
      name,
      cabinet,
      relativePath: `${cabinet}/${name}`,
      fileCount: this.listVisibleDirs(drawerPath(this.rootPath, cabinet, name)).length,
    };
  }

  listFiles(cabinetName: string, drawerName: string): GrievanceFile[] {
    const cabinet = this.requireCabinet(cabinetName);
    const drawer = this.requireDrawer(cabinet, drawerName);
    return this.listVisibleDirs(drawerPath(this.rootPath, cabinet, drawer)).map((name) =>
      this.readFileRecord(cabinet, drawer, name),
    );
  }

  createFile(cabinetName: string, drawerName: string, rawName: string): GrievanceFile {
    const cabinet = this.requireCabinet(cabinetName);
    const drawer = this.requireDrawer(cabinet, drawerName);
    const name = sanitizeWindowsName(rawName);
    const abs = filePath(this.rootPath, cabinet, drawer, name);
    if (fs.existsSync(abs)) {
      throw new ConflictError(`File "${name}" already exists`);
    }
    fs.mkdirSync(abs);
    return this.readFileRecord(cabinet, drawer, name);
  }

  renameFile(cabinetName: string, drawerName: string, currentName: string, rawName: string): GrievanceFile {
    const cabinet = this.requireCabinet(cabinetName);
    const drawer = this.requireDrawer(cabinet, drawerName);
    const from = this.requireFile(cabinet, drawer, currentName);
    const name = sanitizeWindowsName(rawName);
    if (name === from) {
      return this.readFileRecord(cabinet, drawer, name);
    }
    const dest = filePath(this.rootPath, cabinet, drawer, name);
    if (fs.existsSync(dest)) {
      throw new ConflictError(`File "${name}" already exists`);
    }
    fs.renameSync(filePath(this.rootPath, cabinet, drawer, from), dest);
    return this.readFileRecord(cabinet, drawer, name);
  }

  getFile(cabinetName: string, drawerName: string, fileName: string): GrievanceFile {
    const cabinet = this.requireCabinet(cabinetName);
    const drawer = this.requireDrawer(cabinet, drawerName);
    const name = this.requireFile(cabinet, drawer, fileName);
    return this.readFileRecord(cabinet, drawer, name);
  }

  listDocuments(cabinetName: string, drawerName: string, fileName: string): PdfDocument[] {
    const cabinet = this.requireCabinet(cabinetName);
    const drawer = this.requireDrawer(cabinet, drawerName);
    const file = this.requireFile(cabinet, drawer, fileName);
    const dir = filePath(this.rootPath, cabinet, drawer, file);
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.pdf'))
      .map((entry) => this.readDocumentRecord(cabinet, drawer, file, entry.name))
      .sort((a, b) => a.filename.localeCompare(b.filename));
  }

  saveDocument(
    cabinetName: string,
    drawerName: string,
    fileName: string,
    rawFilename: string,
    bytes: Buffer,
  ): PdfDocument {
    const cabinet = this.requireCabinet(cabinetName);
    const drawer = this.requireDrawer(cabinet, drawerName);
    const file = this.requireFile(cabinet, drawer, fileName);
    const filename = sanitizePdfFilename(rawFilename);
    const abs = documentPath(this.rootPath, cabinet, drawer, file, filename);
    fs.writeFileSync(abs, bytes);
    return this.readDocumentRecord(cabinet, drawer, file, filename);
  }

  getDocument(cabinetName: string, drawerName: string, fileName: string, rawFilename: string): PdfDocument {
    const cabinet = this.requireCabinet(cabinetName);
    const drawer = this.requireDrawer(cabinet, drawerName);
    const file = this.requireFile(cabinet, drawer, fileName);
    const filename = this.requireDocument(cabinet, drawer, file, rawFilename);
    return this.readDocumentRecord(cabinet, drawer, file, filename);
  }

  documentAbsolutePath(cabinetName: string, drawerName: string, fileName: string, rawFilename: string): string {
    const doc = this.getDocument(cabinetName, drawerName, fileName, rawFilename);
    return documentPath(this.rootPath, doc.cabinet, doc.drawer, doc.file, doc.filename);
  }

  requireCabinet(rawName: string): string {
    const name = sanitizeWindowsName(rawName);
    const abs = cabinetPath(this.rootPath, name);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory() || isHiddenAppName(name)) {
      throw new NotFoundError(`Cabinet "${name}" was not found`);
    }
    return name;
  }

  requireDrawer(cabinet: string, rawName: string): string {
    const name = sanitizeWindowsName(rawName);
    const abs = drawerPath(this.rootPath, cabinet, name);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
      throw new NotFoundError(`Drawer "${name}" was not found`);
    }
    return name;
  }

  requireFile(cabinet: string, drawer: string, rawName: string): string {
    const name = sanitizeWindowsName(rawName);
    const abs = filePath(this.rootPath, cabinet, drawer, name);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
      throw new NotFoundError(`File "${name}" was not found`);
    }
    return name;
  }

  requireDocument(cabinet: string, drawer: string, file: string, rawFilename: string): string {
    const filename = sanitizePdfFilename(rawFilename);
    const abs = documentPath(this.rootPath, cabinet, drawer, file, filename);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new NotFoundError(`Document "${filename}" was not found`);
    }
    return filename;
  }

  uniqueName(parentAbs: string, desired: string, isFile: boolean): string {
    if (!fs.existsSync(path.join(parentAbs, desired))) {
      return desired;
    }
    const ext = isFile ? path.extname(desired) : '';
    const base = isFile ? desired.slice(0, desired.length - ext.length) : desired;
    let n = 1;
    while (true) {
      const candidate = n === 1 ? `${base} (restored)${ext}` : `${base} (restored ${n})${ext}`;
      if (!fs.existsSync(path.join(parentAbs, candidate))) {
        return candidate;
      }
      n += 1;
    }
  }

  private readFileRecord(cabinet: string, drawer: string, name: string): GrievanceFile {
    const abs = filePath(this.rootPath, cabinet, drawer, name);
    const documentCount = fs
      .readdirSync(abs, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')).length;
    return {
      name,
      cabinet,
      drawer,
      relativePath: `${cabinet}/${drawer}/${name}`,
      documentCount,
      metadata: readGrievanceMetadata(sidecarPath(this.rootPath, cabinet, drawer, name)),
    };
  }

  private readDocumentRecord(cabinet: string, drawer: string, file: string, filename: string): PdfDocument {
    const abs = documentPath(this.rootPath, cabinet, drawer, file, filename);
    const stat = fs.statSync(abs);
    return {
      filename,
      cabinet,
      drawer,
      file,
      relativePath: relativeFromRoot(this.rootPath, abs),
      sizeBytes: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      hasOcrText: false,
    };
  }

  private listVisibleDirs(dirPath: string): string[] {
    if (!fs.existsSync(dirPath)) {
      return [];
    }
    return fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !isHiddenAppName(entry.name) && entry.name !== APP_FOLDER_NAMES.grievanceSidecar)
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));
  }
}
