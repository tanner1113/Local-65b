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
| `packages/electron` | Electron desktop shell, tray, folder picker, Windows installer |

## Scripts

```bash
npm install
npm run typecheck
npm run build
npm test
npm run dev
```

The API listens on port `3847` by default. After `npm run build`, `npm start` serves the built UI from that same port. During development, the Vite client on `http://127.0.0.1:5173` proxies `/api`.

Plain-English install steps for officers and stewards are in [docs/SETUP-GUIDE.md](docs/SETUP-GUIDE.md).
