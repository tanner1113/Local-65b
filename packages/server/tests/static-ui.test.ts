import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

describe('production UI serving', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('serves the built UI and falls back to index.html for app routes', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gfs-ui-'));
    tempDirs.push(tempDir);
    const clientDist = path.join(tempDir, 'client');
    fs.mkdirSync(clientDist, { recursive: true });
    fs.writeFileSync(path.join(clientDist, 'index.html'), '<!doctype html><title>Local 65B</title><div id="root">gfs-ui</div>');
    fs.writeFileSync(path.join(clientDist, 'app.js'), 'console.log("gfs")');

    const built = await buildApp({
      configPath: path.join(tempDir, 'config.json'),
      rootPath: path.join(tempDir, 'root'),
      logger: false,
      serveUi: true,
      clientDist,
    });
    await built.app.ready();

    try {
      const home = await built.app.inject({ method: 'GET', url: '/' });
      expect(home.statusCode).toBe(200);
      expect(home.body).toContain('gfs-ui');

      const nested = await built.app.inject({ method: 'GET', url: '/scan?mode=phone' });
      expect(nested.statusCode).toBe(200);
      expect(nested.body).toContain('gfs-ui');

      const asset = await built.app.inject({ method: 'GET', url: '/app.js' });
      expect(asset.statusCode).toBe(200);
      expect(asset.body).toContain('gfs');

      const health = await built.app.inject({ method: 'GET', url: '/api/health' });
      expect(health.statusCode).toBe(200);
      expect(health.json()).toMatchObject({ ok: true });

      const missingApi = await built.app.inject({ method: 'GET', url: '/api/does-not-exist' });
      expect(missingApi.statusCode).toBe(404);
      expect(missingApi.json()).toMatchObject({ error: 'NOT_FOUND' });
    } finally {
      await built.app.close();
    }
  });
});
