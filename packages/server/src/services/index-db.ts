import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { GrievanceMetadata, GrievanceStatus, SearchHit, SearchQuery } from '@gfs/shared';
import { APP_FOLDER_NAMES } from '@gfs/shared';
import { metadataSearchText, readGrievanceMetadata } from './metadata.js';
import { ensureDir, indexDbPath, indexDir, isHiddenAppName, toPosixRelative } from './paths.js';

interface FtsRow {
  entity_type: SearchHit['entityType'];
  cabinet: string | null;
  drawer: string | null;
  file: string | null;
  document: string | null;
  status: string | null;
  relative_path: string;
  title: string;
  snippet: string;
  rank: number;
}

export class IndexService {
  private db: Database.Database;

  constructor(private readonly rootPath: string) {
    ensureDir(indexDir(this.rootPath));
    this.db = new Database(indexDbPath(this.rootPath));
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.migrate();
  }

  close(): void {
    this.db.close();
  }

  rebuildIndexFromDisk(): { cabinets: number; drawers: number; files: number; documents: number } {
    const ocrByPath = this.loadOcrMap();
    const rebuild = this.db.transaction(() => {
      this.db.exec(`
        DELETE FROM search_fts;
        DELETE FROM documents;
        DELETE FROM files;
        DELETE FROM drawers;
        DELETE FROM cabinets;
      `);

      let cabinets = 0;
      let drawers = 0;
      let files = 0;
      let documents = 0;

      for (const cabinet of listVisibleDirs(this.rootPath)) {
        this.upsertCabinet(cabinet);
        cabinets += 1;
        const cabinetAbs = path.join(this.rootPath, cabinet);
        for (const drawer of listVisibleDirs(cabinetAbs)) {
          this.upsertDrawer(cabinet, drawer);
          drawers += 1;
          const drawerAbs = path.join(cabinetAbs, drawer);
          for (const file of listVisibleDirs(drawerAbs)) {
            const fileAbs = path.join(drawerAbs, file);
            const metadata = readGrievanceMetadata(path.join(fileAbs, APP_FOLDER_NAMES.grievanceSidecar));
            this.upsertFile(cabinet, drawer, file, metadata);
            files += 1;
            for (const filename of listPdfFiles(fileAbs)) {
              const relativePath = toPosixRelative(path.join(cabinet, drawer, file, filename));
              this.upsertDocument(cabinet, drawer, file, filename, ocrByPath.get(relativePath) ?? null);
              documents += 1;
            }
          }
        }
      }

      return { cabinets, drawers, files, documents };
    });

    return rebuild();
  }

  upsertCabinet(name: string): void {
    this.db
      .prepare(
        `INSERT INTO cabinets (name, relative_path) VALUES (?, ?)
         ON CONFLICT(name) DO UPDATE SET relative_path = excluded.relative_path`,
      )
      .run(name, name);
    this.replaceFts({
      entityType: 'cabinet',
      cabinet: name,
      drawer: null,
      file: null,
      document: null,
      status: null,
      relativePath: name,
      title: name,
      body: name,
    });
  }

  upsertDrawer(cabinet: string, name: string): void {
    const cabinetId = this.cabinetId(cabinet);
    const relativePath = `${cabinet}/${name}`;
    this.db
      .prepare(
        `INSERT INTO drawers (cabinet_id, name, relative_path) VALUES (?, ?, ?)
         ON CONFLICT(relative_path) DO UPDATE SET name = excluded.name, cabinet_id = excluded.cabinet_id`,
      )
      .run(cabinetId, name, relativePath);
    this.replaceFts({
      entityType: 'drawer',
      cabinet,
      drawer: name,
      file: null,
      document: null,
      status: null,
      relativePath,
      title: name,
      body: `${cabinet} ${name}`,
    });
  }

  upsertFile(cabinet: string, drawer: string, name: string, metadata: GrievanceMetadata): void {
    const drawerId = this.drawerId(`${cabinet}/${drawer}`);
    const relativePath = `${cabinet}/${drawer}/${name}`;
    this.db
      .prepare(
        `INSERT INTO files (
           drawer_id, name, relative_path, grievance_number, grievant_name, date_filed,
           department, contract_article, status, notes
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(relative_path) DO UPDATE SET
           drawer_id = excluded.drawer_id,
           name = excluded.name,
           grievance_number = excluded.grievance_number,
           grievant_name = excluded.grievant_name,
           date_filed = excluded.date_filed,
           department = excluded.department,
           contract_article = excluded.contract_article,
           status = excluded.status,
           notes = excluded.notes`,
      )
      .run(
        drawerId,
        name,
        relativePath,
        metadata.grievanceNumber ?? null,
        metadata.grievantName ?? null,
        metadata.dateFiled ?? null,
        metadata.department ?? null,
        metadata.contractArticle ?? null,
        metadata.status ?? null,
        metadata.notes ?? null,
      );

    this.replaceFts({
      entityType: 'file',
      cabinet,
      drawer,
      file: name,
      document: null,
      status: metadata.status ?? null,
      relativePath,
      title: name,
      body: `${cabinet} ${drawer} ${name}`,
    });

    const metaText = metadataSearchText(metadata);
    if (metaText) {
      this.replaceFts({
        entityType: 'metadata',
        cabinet,
        drawer,
        file: name,
        document: null,
        status: metadata.status ?? null,
        relativePath,
        title: metadata.grievantName || metadata.grievanceNumber || name,
        body: metaText,
      });
    } else {
      this.deleteFts('metadata', relativePath);
    }
  }

  upsertDocument(
    cabinet: string,
    drawer: string,
    file: string,
    filename: string,
    ocrText: string | null = null,
  ): void {
    const fileId = this.fileId(`${cabinet}/${drawer}/${file}`);
    const relativePath = `${cabinet}/${drawer}/${file}/${filename}`;
    const existing = this.db
      .prepare(`SELECT ocr_text FROM documents WHERE relative_path = ?`)
      .get(relativePath) as { ocr_text: string | null } | undefined;
    const text = ocrText ?? existing?.ocr_text ?? null;
    this.db
      .prepare(
        `INSERT INTO documents (file_id, filename, relative_path, ocr_text) VALUES (?, ?, ?, ?)
         ON CONFLICT(relative_path) DO UPDATE SET
           file_id = excluded.file_id,
           filename = excluded.filename,
           ocr_text = COALESCE(excluded.ocr_text, documents.ocr_text)`,
      )
      .run(fileId, filename, relativePath, text);

    const status = this.fileStatus(`${cabinet}/${drawer}/${file}`);
    this.replaceFts({
      entityType: 'document',
      cabinet,
      drawer,
      file,
      document: filename,
      status,
      relativePath,
      title: filename,
      body: `${filename} ${text ?? ''}`.trim(),
    });
  }

  updateDocumentOcrText(relativePath: string, ocrText: string): void {
    const row = this.db
      .prepare(`SELECT filename, relative_path FROM documents WHERE relative_path = ?`)
      .get(relativePath) as { filename: string; relative_path: string } | undefined;
    if (!row) {
      throw new Error(`Document is not indexed: ${relativePath}`);
    }
    this.db.prepare(`UPDATE documents SET ocr_text = ? WHERE relative_path = ?`).run(ocrText, relativePath);
    const parts = relativePath.split('/');
    const cabinet = parts[0] ?? '';
    const drawer = parts[1] ?? '';
    const file = parts[2] ?? '';
    const filename = parts[3] ?? row.filename;
    this.upsertDocument(cabinet, drawer, file, filename, ocrText);
  }

  documentHasOcr(relativePath: string): boolean {
    const row = this.db
      .prepare(`SELECT ocr_text FROM documents WHERE relative_path = ?`)
      .get(relativePath) as { ocr_text: string | null } | undefined;
    return Boolean(row?.ocr_text && row.ocr_text.trim());
  }

  listDocumentsNeedingOcr(): string[] {
    const rows = this.db
      .prepare(`SELECT relative_path FROM documents WHERE ocr_text IS NULL OR trim(ocr_text) = ''`)
      .all() as Array<{ relative_path: string }>;
    return rows.map((row) => row.relative_path);
  }

  removeByRelativePath(relativePath: string): void {
    const like = `${relativePath}/%`;
    this.db.prepare(`DELETE FROM documents WHERE relative_path = ? OR relative_path LIKE ?`).run(relativePath, like);
    this.db.prepare(`DELETE FROM files WHERE relative_path = ? OR relative_path LIKE ?`).run(relativePath, like);
    this.db.prepare(`DELETE FROM drawers WHERE relative_path = ? OR relative_path LIKE ?`).run(relativePath, like);
    this.db.prepare(`DELETE FROM cabinets WHERE relative_path = ? OR relative_path LIKE ?`).run(relativePath, like);
    this.db
      .prepare(`DELETE FROM search_fts WHERE relative_path = ? OR relative_path LIKE ?`)
      .run(relativePath, like);
  }

  search(query: SearchQuery): SearchHit[] {
    const match = toFtsQuery(query.q);
    if (!match) {
      return [];
    }
    const limit = query.limit ?? 50;
    const rows = this.db
      .prepare(
        `SELECT
           entity_type,
           cabinet,
           drawer,
           file,
           document,
           status,
           relative_path,
           title,
           snippet(search_fts, 8, '<mark>', '</mark>', '…', 16) AS snippet,
           bm25(search_fts) AS rank
         FROM search_fts
         WHERE search_fts MATCH ?
           AND (? IS NULL OR cabinet = ?)
           AND (? IS NULL OR drawer = ?)
           AND (? IS NULL OR status = ?)
         ORDER BY rank
         LIMIT ?`,
      )
      .all(
        match,
        query.cabinet ?? null,
        query.cabinet ?? null,
        query.drawer ?? null,
        query.drawer ?? null,
        query.status ?? null,
        query.status ?? null,
        limit,
      ) as FtsRow[];

    return rows.map((row) => ({
      entityType: row.entity_type,
      cabinet: row.cabinet,
      drawer: row.drawer,
      file: row.file,
      document: row.document,
      status: (row.status as GrievanceStatus | null) ?? null,
      relativePath: row.relative_path,
      title: row.title,
      snippet: row.snippet || row.title,
      rank: row.rank,
    }));
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cabinets (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        relative_path TEXT NOT NULL UNIQUE
      );
      CREATE TABLE IF NOT EXISTS drawers (
        id INTEGER PRIMARY KEY,
        cabinet_id INTEGER NOT NULL REFERENCES cabinets(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        relative_path TEXT NOT NULL UNIQUE,
        UNIQUE(cabinet_id, name)
      );
      CREATE TABLE IF NOT EXISTS files (
        id INTEGER PRIMARY KEY,
        drawer_id INTEGER NOT NULL REFERENCES drawers(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        relative_path TEXT NOT NULL UNIQUE,
        grievance_number TEXT,
        grievant_name TEXT,
        date_filed TEXT,
        department TEXT,
        contract_article TEXT,
        status TEXT,
        notes TEXT,
        UNIQUE(drawer_id, name)
      );
      CREATE TABLE IF NOT EXISTS documents (
        id INTEGER PRIMARY KEY,
        file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        filename TEXT NOT NULL,
        relative_path TEXT NOT NULL UNIQUE,
        ocr_text TEXT,
        UNIQUE(file_id, filename)
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
        entity_type UNINDEXED,
        relative_path UNINDEXED,
        cabinet UNINDEXED,
        drawer UNINDEXED,
        file UNINDEXED,
        document UNINDEXED,
        status UNINDEXED,
        title,
        body,
        tokenize = 'porter unicode61'
      );
    `);
  }

  private replaceFts(entry: {
    entityType: SearchHit['entityType'];
    cabinet: string | null;
    drawer: string | null;
    file: string | null;
    document: string | null;
    status: string | null;
    relativePath: string;
    title: string;
    body: string;
  }): void {
    this.db
      .prepare(`DELETE FROM search_fts WHERE entity_type = ? AND relative_path = ?`)
      .run(entry.entityType, entry.relativePath);
    this.db
      .prepare(
        `INSERT INTO search_fts (
           entity_type, relative_path, cabinet, drawer, file, document, status, title, body
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.entityType,
        entry.relativePath,
        entry.cabinet,
        entry.drawer,
        entry.file,
        entry.document,
        entry.status,
        entry.title,
        entry.body,
      );
  }

  private deleteFts(entityType: string, relativePath: string): void {
    this.db.prepare(`DELETE FROM search_fts WHERE entity_type = ? AND relative_path = ?`).run(entityType, relativePath);
  }

  private cabinetId(name: string): number {
    const row = this.db.prepare(`SELECT id FROM cabinets WHERE name = ?`).get(name) as { id: number } | undefined;
    if (!row) {
      this.upsertCabinet(name);
      return this.cabinetId(name);
    }
    return row.id;
  }

  private drawerId(relativePath: string): number {
    const row = this.db.prepare(`SELECT id FROM drawers WHERE relative_path = ?`).get(relativePath) as
      | { id: number }
      | undefined;
    if (!row) {
      const [cabinet, drawer] = relativePath.split('/');
      this.upsertDrawer(cabinet ?? '', drawer ?? '');
      return this.drawerId(relativePath);
    }
    return row.id;
  }

  private fileId(relativePath: string): number {
    const row = this.db.prepare(`SELECT id FROM files WHERE relative_path = ?`).get(relativePath) as
      | { id: number }
      | undefined;
    if (!row) {
      const [cabinet, drawer, file] = relativePath.split('/');
      this.upsertFile(cabinet ?? '', drawer ?? '', file ?? '', {});
      return this.fileId(relativePath);
    }
    return row.id;
  }

  private fileStatus(relativePath: string): string | null {
    const row = this.db.prepare(`SELECT status FROM files WHERE relative_path = ?`).get(relativePath) as
      | { status: string | null }
      | undefined;
    return row?.status ?? null;
  }

  private loadOcrMap(): Map<string, string> {
    const map = new Map<string, string>();
    const rows = this.db
      .prepare(`SELECT relative_path, ocr_text FROM documents WHERE ocr_text IS NOT NULL AND trim(ocr_text) != ''`)
      .all() as Array<{ relative_path: string; ocr_text: string }>;
    for (const row of rows) {
      map.set(row.relative_path, row.ocr_text);
    }
    return map;
  }
}

export function toFtsQuery(input: string): string {
  const tokens = input
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/["']/g, '').replace(/[^\p{L}\p{N}_-]+/gu, ''))
    .filter(Boolean)
    .map((token) => `"${token.replace(/"/g, '""')}"*`);
  return tokens.join(' AND ');
}

function listVisibleDirs(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) {
    return [];
  }
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !isHiddenAppName(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

function listPdfFiles(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) {
    return [];
  }
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.pdf'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}
