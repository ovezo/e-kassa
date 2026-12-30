# uniKassa

Desktop POS for a coffee shop reception: **Electron** + **Next.js** (normal server: `next dev` / `next start`) + **SQLite** via **Prisma**. See [docs/TECHNICAL_SPEC.md](docs/TECHNICAL_SPEC.md) for the full product and technical specification.

## Prerequisites

- Node.js 20+
- npm

## First-time setup

1. Copy environment for Prisma (SQLite file lives next to `prisma/schema.prisma`):

   ```bash
   cp .env.example .env
   ```

2. Install dependencies and generate the Prisma client:

   ```bash
   npm install
   ```

3. Create the local database (single initial migration):

   ```bash
   npm run db:reset
   ```

   Use `npm run db:migrate` only when you change `prisma/schema.prisma` during development.

## Development

### Electron window does not appear

1. In the terminal you should see **two** labeled streams: `[next]` and `[electron]`. Look for `[uniKassa] Starting Electron…` then logs from `electron/main.ts` (`[uniKassa] Electron main loaded…`).
2. On **macOS**, check the **Dock** and **Cmd+Tab** for **Electron** — the window sometimes opens behind other apps. We call `app.focus({ steal: true })` on ready to reduce that.
3. If `[electron]` shows an error or exits immediately, run **two terminals** so logs are obvious:
   - Terminal A: `npm run dev:web` (or `cross-env NODE_ENV=development next dev`)
   - Terminal B: `npm run dev:electron`  
   That uses the same `NODE_ENV=development` so Electron loads **http://127.0.0.1:3000** instead of trying to spawn `next start`.

### Browser only (Chrome / Safari — easiest for UI debugging)

Runs Next on port 3000. Auth and DB go through the **dev-only** HTTP bridge at [`/api/ipc`](src/app/api/ipc/route.ts) (same SQLite as Electron when you use the same machine and `.env`).

```bash
npm run dev:web
```

Open **http://127.0.0.1:3000** (or the URL printed in the terminal). Use Chrome DevTools as for any React app.

### Electron + Next (full desktop shell with IPC)

```bash
npm run dev
```

- Starts **Next dev** on port 3000 and opens **Electron** pointed at that URL.
- First launch: **setup** wizard for the admin user. Then **login**.

In this mode you can debug:

- **Renderer (React):** Electron **View → Toggle Developer Tools** (or the window opens with devtools in development).
- **Main process:** attach a debugger to the Electron main process, or add `console.log` in `electron/` and watch the terminal where you ran `npm run dev`.

### Why there were two paths (IPC vs browser)

Originally only `window.unikassa.invoke` (preload) talked to SQLite in the **Electron main** process. Browsers have no preload, so calls failed. In **development**, if preload is missing, the UI now **POSTs to `/api/ipc`** and Next runs the same auth logic against Prisma. That route returns **403 in production** so it is not a public API in shipped builds.

## Production build (local)

```bash
npm run build
```

Runs **`next build`** (creates `.next/`) and compiles Electron to `dist-electron/`.

Running **Electron without** `NODE_ENV=development` (e.g. after a build) will **spawn `next start`** on a random loopback port and load the UI there — same routing model as in the browser.

## Phone control (sync and remote panel)

The restaurant keeps working on its own SQLite file, also without internet. A Turso (libSQL) database holds a shared copy:

```
Restaurant PC (Electron, SQLite)  <-- Sync, every 5 min -->  Turso  <-->  Vercel (admin pages)  <-->  phone
```

- **Sync** ([`src/lib/server/sync`](src/lib/server/sync)): triggers note changed rows on both sides in `SyncChange`. Sync pulls the phone's changes, then pushes ours. If both sides changed a row, the later change wins. Stock balances are summed from movements, so both sides count. The first sync sends everything and creates the tables in Turso; later migrations are carried over too. It runs by itself 15 seconds after the app starts and then every 5 minutes ([`remote-sync.ts`](electron/services/remote-sync.ts)); the button starts one right away. The time of the last sync is shown next to it.
- **Panel** ([`/api/panel`](src/app/api/panel/route.ts)): the same admin pages, built with `VERCEL=1`. Requires a sign-in; opening, closing and printing orders is refused there. Photos and the receipt logo are files on the restaurant PC and are not synced.
- One Turso database belongs to one restaurant database. Use a separate one for testing.

Setup:

1. Create the database with the Turso CLI, **without** `--tursodb` (sync needs a libSQL database):

   ```bash
   turso db create e-kassa
   turso db show e-kassa --url
   turso db tokens create e-kassa
   ```

2. In the restaurant app: **Admin → Settings → Phone control**, enter the URL and token, then press **Sync**. They are stored encrypted in the app's data folder, not in the database.
3. In the Vercel project, set `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` and `PANEL_PASSWORD` (at least 12 characters), then deploy.
4. On the phone, sign in with an admin's login name and the **panel password** (not the till password).

After a release that adds a migration, update the restaurant PC and wait for a sync (or press Sync) before deploying the panel.

## Reset orders

**Admin → Settings → Reset orders** (restaurant computer only) deletes all orders and what came from them, and asks for the admin's password. A copy of the database is saved first in the same folder, as `unikassa-before-reset-<time>.db`. The next sync removes the orders from Turso too. Code: `src/lib/server/ipc/reset-orders.ts`.

## Windows touch keyboard

On Windows the till app opens the touch keyboard when a field that has to be typed into is tapped, and closes it when the field is left. Fields next to the app's own number pad carry `data-number-pad` and do not open it. If Windows does not show the touch keyboard, the classic on-screen keyboard (`osk.exe`) opens instead and stays open until it is closed by hand. `[keyboard]` lines in `unikassa.log` say which one opened. Code: `electron/services/touch-keyboard.ts` and `src/components/TouchKeyboard.tsx`.

## Windows installer

Build on a machine with **Node.js 20+** and npm. Run migrations once in the project before packaging:

```bash
npm install
npm run db:migrate
npm run dist:win
```

Output:

- **Installer (Windows 10/11, Intel/AMD):** `release/uniKassa-Setup-0.1.0.exe` (NSIS `.exe`, 64-bit x64)
- **Unpacked (testing):** `npm run dist:win:dir` → `release/win-unpacked/`

The installed app stores its SQLite database under the user profile (e.g. `%APPDATA%\uniKassa\unikassa.db`). On first launch, bundled Prisma migrations are applied automatically.

If you see **Cannot find module '.prisma/client/default'** after an older build, reinstall from a fresh `npm run dist:win` build (the installer bundles the Prisma client explicitly).

### Blank window or app won’t open again (Windows)

The UI is served by a small **Next.js server** in `resources/next-standalone/` (not inside `app.asar`). If an old build left **uniKassa** running in Task Manager, end that task, then start again.

If the app exits immediately, open the log file (the error dialog shows the path), usually:

`%APPDATA%\uniKassa\unikassa.log` (folder name is **uniKassa** with capital K — same as `Roaming\unikassa` on Windows)

### `dev.db` inside `resources\prisma` (installed app)

That file must **not** be there — it is only for development. The installed app uses:

- **Your data:** `%APPDATA%\uniKassa\unikassa.db`
- **First-run template:** `resources\unikassa-template.db` (not `dev.db`)

If you see `dev.db` under `resources\prisma`, you are on an **old installer**. Rebuild with the latest code: `npm run prepare:pack` then `npm run dist:win`. New builds copy only `schema.prisma` + `migrations` into `resources\prisma` (no `.db` files).

### `no such table: Product` (SQLite)

Usually an **old database file** is still present from a previous schema, or `npm run db:migrate` was run on `prisma/dev.db` while the **installed app** uses `%APPDATA%\uniKassa\unikassa.db`.

**Installed app (Windows):** uninstall is not required — quit uniKassa, delete:

`%APPDATA%\uniKassa\unikassa.db`

Then start uniKassa again (a fresh DB is created from the bundled template).

**Development (project folder):**

```bash
npm run db:reset
```

Then `npm run dist:win` again so the installer includes an up-to-date template database.

### Build Windows installer from macOS

Cross-building often works:

```bash
npm run dist:win
```

If NSIS fails, build on a Windows PC or use `npm run dist:win:dir` and zip `release/win-unpacked` for portable use.

### Optional icon

Add `build/icon.ico` (256×256) before `dist:win` for a custom installer and app icon.

## Packaged app (macOS)

```bash
npm run dist:dir    # unpacked app in release/
npm run dist        # macOS dmg/zip (on macOS)
```

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Next dev + Electron |
| `npm run dev:web` | Next dev only (browser debugging) |
| `npm run build` | `next build` + compile Electron |
| `npm run start` | `next start` (production Next server) |
| `npm run db:migrate` | Prisma migrate |
| `npm run db:studio` | Prisma Studio |
| `npm run lint` | ESLint |
| `npm run clean` | Remove `.next`, `out`, `dist-electron` |
| `npm run dist:win` | Windows NSIS installer (`release/uniKassa-Setup-*.exe`) |
| `npm run dist:win:dir` | Unpacked Windows app (`release/win-unpacked/`) |

## Project layout

- `electron/` — main process, preload, IPC, Prisma from Electron
- `src/app/` — Next.js App Router UI + `api/ipc` dev bridge
- `prisma/` — schema and migrations

## Order route note

The order workspace uses **`/pos/order/?id=`** so we do not rely on unknown dynamic segments at prerender time. With a full server build you could move to `/pos/order/[id]` later if desired.

## Troubleshooting `Cannot find module './NNN.js'` or webpack cache ENOENT

The Next dev cache under `.next/` can get out of sync. Fix:

```bash
npm run clean
npm run dev:web
```

If `/sw.js` spam appears in logs, unregister stale service workers for `http://127.0.0.1:3000` (Chrome → Application → Service Workers). A minimal [`public/sw.js`](public/sw.js) is included to reduce noise.
