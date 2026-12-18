# عيادتي (eyadati)

Offline-first PWA for a dental and cosmetic clinic, Arabic RTL, Iraqi dinar and dollar. Feature set follows the
EasyClinic walkthrough video (youtube 2vkA4qo-LaM), own design and code. Plain HTML/CSS/JS modules, no build, no dependencies.

- `logic.js`: pure logic (migrate old data, money with per-case dollar rate, revenue and expense reports, doctor share,
  ages, birthdays, diff, CSV, WhatsApp numbers, FDI teeth). Test: `node test.mjs`.
- `store.js`: state `S` in IndexedDB (`eyadati` db: `kv` store key `state`, `img` store for image blobs), `commit()`,
  activity log `record()`; BroadcastChannel tells other tabs (waiting screen) to reload.
- `ui.js`: helpers, the one form dialog (`#dlg`), read-only sheets (`#dlg2`), quick-options picker, image resize, printing (`#print`).
- `registry.js`: `pages` (routes) and `actions` (handlers named by `data-act`, `data-change`, `data-input`, `data-form`).
- Pages: `patients.js` (list, patient page, case sheet, payments, notes, canals, images, receipts), `draw.js` (chart and
  drawing plans), `appts.js` (today, calendar, WhatsApp lists, waiting screen `#/screen`), `finance.js` (revenue, expenses),
  `rx.js`, `comms.js`, `settings.js` (settings, backup, activity log `#/log`).
- `cloud.js` + `account.js`: optional Supabase sync (plain REST, no library). `config.js` empty = local only.
  Each record is a row in `records (clinic_id, kind, id, data)`; `kv` key `synced` holds the JSON last agreed with the server,
  `L.changes` / `L.applyRows` diff against it. Roles admin / doctor / reception: the server enforces them (RLS in
  `supabase/schema.sql`); `L.canWrite` and `L.HIDDEN_PAGES` in logic.js must match it, and `.clinical` elements hide for reception.
  Images go to the private `images` bucket as `<clinic>/c/<id>` (clinical) or `<clinic>/r/<id>` (receipts).
- `supabase/`: `schema.sql` (run in Supabase), `SETUP.md` (steps for the user, Arabic), `rls-test.mjs` (permission tests on
  pglite), `dev-server.mjs` (fake Supabase on :8793 for browser tests).
- `sw.js`: cache-first. **Bump `V` and list every new file on each release**, or installed copies keep old files.
- Font: Alexandria (local woff2). Never use letter-spacing on Arabic. Dental chart is `direction: ltr` on purpose.

## Preview
`/usr/bin/python3` can't read the Desktop, so rsync the folder to the session scratchpad and serve from there
(launch config `eyadati` in `~/Desktop/.claude/launch.json`, port 8792; update its path per session). In the preview tab,
unregister the service worker and refetch files with `cache: 'reload'` before testing a new version.

To test sync in the browser, point the scratchpad copy's `config.js` at the dev server (`url: 'http://localhost:8793', key: 'dev'`)
and use `localhost` and `127.0.0.1` as two devices. A registered service worker serves old modules: unregister it, clear
caches, reload, then check.
Sign-up is open (staff make their own accounts), so `create_clinic` lets anyone create only the first clinic, then admins only.
`uploaded` (kv) maps image id → folder; an image whose record is gone is deleted from storage on the next sync.
PostgreSQL gotcha: `INSERT ... ON CONFLICT (cols) DO NOTHING` needs the SELECT policy to pass on the new row, which is why
staff may read back their own log rows.

## Not done
Never run against a real Supabase project yet (only the dev server). Automatic WhatsApp sending (today: wa.me links),
QR code on printouts, English UI. A role change wipes unsent edits on that device.

## Deploy
Live at https://khalidjm.github.io/eyadati/ (public repo khalidjm/eyadati, Pages serves the `gh-pages` branch).
`git push` sends `main` to both `main` and `gh-pages` (set in .git/config). Bump `V` in sw.js before each push.
