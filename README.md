# Local 65B Grievance File System

Windows-first grievance scanning, filing, backup, and private remote access for USW Local 65B.

Every grievance lives in real folders and PDF files:

```
<Root>/<Cabinet>/<Drawer>/<File>/<document>.pdf
<Root>/<Cabinet>/<Drawer>/<File>/grievance.json
```

## Workspace

| Package | Role |
| --- | --- |
| `packages/shared` | Shared TypeScript types and Zod schemas |
| `packages/server` | Fastify API, real-folder storage, Safe Trash, SQLite FTS5 |
| `packages/client` | React + Vite + Tailwind shell |
| `packages/electron` | Electron desktop skeleton |

## Scripts

```bash
npm install
npm run typecheck
npm run build
npm test
npm run dev
```

The API listens on `http://127.0.0.1:3847` by default. The Vite client proxies `/api` to that server.

See the Track 1 handoff in the Project store for feature-worker mount points.
