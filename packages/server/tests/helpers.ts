import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildApp, type BuiltApp } from '../src/app.js';

export interface TestHarness extends BuiltApp {
  tempDir: string;
  rootPath: string;
  configPath: string;
}

export async function createHarness(): Promise<TestHarness> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gfs-test-'));
  const rootPath = path.join(tempDir, 'root');
  const configPath = path.join(tempDir, 'config.json');
  fs.mkdirSync(rootPath, { recursive: true });
  const built = await buildApp({ configPath, rootPath, logger: false });
  await built.app.ready();
  return { ...built, tempDir, rootPath, configPath };
}

export async function destroyHarness(harness: TestHarness): Promise<void> {
  await harness.app.close();
  fs.rmSync(harness.tempDir, { recursive: true, force: true });
}

export function pdfBytes(label = 'sample'): Buffer {
  return Buffer.from(`%PDF-1.4\n% ${label}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n`, 'utf8');
}

export function multipartPdf(filename: string, bytes: Buffer): { payload: Buffer; headers: Record<string, string> } {
  const boundary = '----gfsboundary7f3a';
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/pdf\r\n\r\n`,
    ),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return {
    payload,
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}
