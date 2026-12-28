import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './app.js';

export { buildApp, startServer, type BuildAppOptions, type BuiltApp } from './app.js';
export { AppContext } from './context.js';
export { AppEvents } from './events.js';
export { FEATURE_PLUGINS, registerCorePlugins, registerFeaturePlugins } from './plugins/registry.js';
export { StorageService } from './services/storage.js';
export { IndexService } from './services/index-db.js';
export { FilesystemService } from './services/filesystem.js';
export { TrashService } from './services/trash.js';
export { SettingsStore } from './services/settings-store.js';
export { sanitizeWindowsName, sanitizePdfFilename } from './services/sanitize.js';
export { resolveUnderRoot } from './services/paths.js';

const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
const self = fileURLToPath(import.meta.url);
const isDirectRun = entry === self || entry.endsWith(`${path.sep}index.ts`) || entry.endsWith(`${path.sep}index.js`);

if (isDirectRun || process.env.GFS_START_SERVER === '1') {
  startServer().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
