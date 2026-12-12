# CLAUDE.md

Entropicide: a self-hosted GTD task manager (Flask + SQLite, plain-JS browser app, no build
step). README.md covers running and deploying it; CONTRIBUTING.md the house style. This file
is what's worth knowing before changing it.

## Commands

```sh
venv/bin/python -m pytest -q                          # all tests, ~15s; needs node on PATH
venv/bin/python -m pytest tests/test_repeats.py -q    # one file
ENTROPICIDE_SECURE_COOKIES=0 venv/bin/gunicorn --bind 127.0.0.1:5003 app:app   # dev server
venv/bin/python manage.py create-user me --admin      # uses ./data/entropicide.db
```

`data/` is the real local database: don't delete or reset it. Tests use their own temp DB.

## Layout

- `app.py`: every route, plus repeats, reminders (`_reminder_loop`), the key-based API
  (`/api/add`, `/api/read/<name>`, `/api/complete`), export, admin, Google OAuth and sync loop.
- `db.py`: `SCHEMA` (new tables, `CREATE ... IF NOT EXISTS`) and `migrate()` (changes to
  existing tables). Every schema change must upgrade existing databases in place
  (`tests/legacy_schema.sql` is the database from before documents, for upgrade tests).
- `gcal.py` Google Calendar + Contacts, `push.py` web push, `backup.py`, `icons.py` (SVG
  cleaning), `manage.py` CLI.
- `static/app.js`: the browser app, sectioned by `// ---- name ----` comments; global
  state is `S`. `static/quickadd.js`: quick-add parser, loaded before app.js. `static/editor.js`:
  the formatted-text editor (toolbar, checklists, pictures, the HTML box and Vim) used by both
  task/project details and the note dialog, and `cleanNoteHtml`. `static/notes.js`: the Notes and
  Journal pages and the note dialog. `static/draw.js`: drawings (✎), Sketch (perfect-freehand) and
  Diagram (Excalidraw, a prebuilt bundle in `static/vendor/excalidraw/`, loaded only when used; its
  README says how to rebuild it), saved as SVG files placed as pictures. These load after app.js
  and use its globals.
- `richtext.py`: the HTML any text may hold (editor.js `cleanNoteHtml` mirrors it); the
  server's copy is the one that counts. `from_markdown` converted the old typed notes once.
- `templates/help.html`: the in-app Help page; every user-visible feature belongs there.
- `alexa/`, `android/`, `deploy/`, `docker/`: integrations and deployment (see `docs/`).

## Things that are easy to get wrong

- **One gunicorn worker.** Reminders, Google sync and sign-in throttling run as threads in the
  process. Don't add anything that assumes several workers or processes.
- **quickadd.js runs on the server too**: `quickadd_server.js` runs it in Node's `vm` for
  phone/API adds, with only a stub `S` and `navigator`. Keep it free of DOM and app.js
  dependencies; changes to it affect `/api/add` (tested in `tests/test_phone.py`).
- **Documents:** tasks, projects and notes are rows of `documents` (title, body, area, dates,
  trash) plus `task_data` / `project_data` / `note_data`, under one id space. The code reads and
  writes the views `tasks`, `projects`, `notes` (made in db.py `_views`, with INSTEAD OF
  triggers), so most SQL looks as it did. **New rows must go through `db.insert(conn, view,
  fields)`** (an insert straight into a view raises). Tags, files, links and Blocked by are
  shared (`document_tags`, `attachments.document_id`, `document_links`, `document_deps`).
  Changing kind keeps the id: `become()` in app.py swaps the `*_data` row. Trash and delete
  through `trashed()` / `purge()`, which take a project's contents along. What every kind has is
  validated in `shared_fields` and sent by `with_shared`; copies of a task go through `copy_task`
  (`TASK_COPY` lists what a copy takes). `documents.waypoint` (⚑) puts one on timelines (`/api/timeline`,
  app.js `renderTimeline`); a note's `archived_at` keeps it off the Notes page but searchable. Projects'
  `review_every` / `last_reviewed` drive the weekly review (`review_due`, `stalled` in
  `projects_json`; app.js `reviewHtml`).
- **Text is HTML everywhere**: a task's `notes`, a project's `notes` and a note's `body` are
  cleaned HTML (checklists are `<ul data-check><li data-done="1">`). Anything plain that comes
  in (`/api/add`, sharing, Google) goes through `richtext.from_text`; anything going out as
  plain text (Google, exports, notifications) through `richtext.plain`. Uploads in the browser go
  through `uploadTo()` and file deletes through `deleteAttachment()` (app.js).
- **Offline outbox** (app.js, "offline changes"): task/project changes made offline are
  queued and replayed, and `applyOffline` mirrors server behaviour on `S.data`. New task or
  project fields/endpoints must work through it; offline-created items have negative ids.
  `OFFLINE_PATH` lists which API paths are queued; `OUTBOX_VERSION` drops changes queued
  before an incompatible change of ids; a new field's starting value goes in `OFFLINE_NEW`.
- **CSRF:** non-GET `/api/` requests need `X-Requested-With: entropicide` (tests use `H` from
  `conftest.py`), except `/api/add` and `/api/complete`, which authenticate by key only.
- **Repeats** are encoded strings validated by `valid_repeat`: `daily|weekdays|weekly|monthly|
  yearly`, `every:N[wmy]`, `days:0,2,4` (Mon=0), `nth:(-1|1-4):D`. Server (app.py) and browser
  (app.js `repeatLabel`, `parseEvery`…, quickadd.js) both understand them; change both.
- **Projects take the task states** (or `done`; `active` is the old name for `next`). Moving one
  further off (`db.STATE_RANK`) moves what's in it along (app.py `carry_state`, `join_project`,
  `schedule_project`; app.js mirrors them for offline changes), but nothing holds tasks back by
  their project's state: each can be moved nearer by hand. `PRAGMA user_version` 4 moved the tasks
  of Someday/Later projects when this came in.
- **Task states** are `inbox next soon waiting scheduled someday later`; `next` is shown to
  users as "Queue". Focus is a flag, not a state.
- **Old "Todo" name:** the app was renamed. Compatibility shims (the `todo` header value,
  `/install/todo.apk`, `todo.*` localStorage keys copied in app.html, `deploy/install.sh`
  moving `/opt/todo`) are deliberate; keep them.
- **Blocked by / Related to / subprojects:** `blocked_by` and `related` are plain ids of tasks
  and projects (ids are unique across kinds; `related` items carry their `kind`). Projects nest
  (`parent_id`); a subproject's `step` orders it among its parent's tasks (comparable with their
  `position`). A project that's blocked, completed, or (in a sequential parent) not yet the
  first step holds back everything in it; `waits_on` / `check_no_loops` refuse
  waits that could never end. Server (`list_tasks`) and browser (`waitingOn`, `projectActive`,
  `laterSteps`, `sequentialBlocked`) must agree on what's blocked.
- **Inventory** (`static/inventory.js`): `inventories` (shared like journals: `CONTAINS`,
  `share_container`), `locations` (nested), `item_codes` (barcodes, unique per inventory), and items
  as a fourth document kind (`items` view, `item_data`; `db.allow_items` rebuilt `documents` once
  to allow the kind). `POST /api/items/count` is the one counting call (scan, typing, − / +);
  what's low shows on the Shopping page (worked out in the browser, static/shopping.js); `lend`
  keeps a Waiting task. Barcode reading: the browser's `BarcodeDetector`, else
  `static/vendor/barcode` (its wasm served from here); labels: `static/vendor/qrcode`.
- **Groups and sharing:** `user_groups`, `group_members` (role owner/editor/viewer) and
  `group_invites`; a document (or journal) with `group_id` is its group's members' too. Queries
  for what a user sees use `MINE` (two user-id parameters) or `visible()`; `owned()` on tasks,
  projects, notes and journals means "may see", and for any non-GET "may change" (viewers get
  403); `documents` (purge) stays the maker's alone. What's in a project or journal is shared as
  that is (`follow_container`, `set_group`; `unshare_group` when a group ends). Star, area, order,
  pin and category of someone else's shared document are per person (`document_person`,
  `keep_personal`, overlaid in `with_shared`, which also sends `by`). Tasks have `assigned_to`
  (others' assigned tasks stay out of my lists; reminders go to the assignee). Triggers keep
  `user_groups.changed_at`; the browser polls `/api/changes` (app.js `checkShared`). Inventories
  are next (IDEAS.md).
- **Inventory: products vs items.** A product (`products`, `product_codes`; one catalog per user)
  is what a thing is; an item (document kind `item`) is a product in one inventory, at most one
  per inventory. The item's name, brand, unit, used_up and url are *copies* of its product's, kept
  in step by `sync_product`, so search and the trash work from the item alone. A product may be in
  a **class** (`product_classes`, `products.class_id`: any brand of baking soda): then its item's own
  minimum is ignored, and the class's for that inventory (`class_stock`) is held against the total
  of its products' items there, worked out in the browser (inventory.js `classLow`, `lowClasses`;
  shopping.js class rows). `join_class` moves a joining product's minimums to the class. Products
  and classes have tags too (`product_tags`, `class_tags`, from the same `tags`; `set_thing_tags`),
  which their items show as their own (inventory.js `allTags`). A product, item or class can be in
  several categories: the one `category` column holds them a line each (app.py `categories_text`,
  `with_categories`), sent as `categories` with `category` the first; the browser reads them with
  `catsOf`. A thing kept in several places has `item_places` rows (only while in two or more:
  otherwise it's the item's `location_id` and `quantity`, as ever); the item's `quantity` is their
  sum and `location_id` the first (app.py `settle_places`, `set_places`; `/api/items/count` takes
  the place, `/api/items/<id>/move`). The browser reads both cases through `placesOf`; a place's own
  minimum gives Shopping "move" lines and what to buy (`placeShortfall`). How many to buy of what's
  low can be chosen on the list (`item_data.buy_quantity`, `class_stock.buy_quantity`; null: worked
  out), and is forgotten when some are counted in (app.py `counted_in`).
  Barcode lookups (`look_up`) use Open Food Facts, UPCitemdb, and Walmart product pages, found
  through Serper with the user's key, or a pasted link. Walmart's search page refuses programs;
  don't try to get past that. A lookup's picture is fetched only by a server-side token
  (`LOOKUPS`), never from a URL the browser sends. Product pictures are blobs too
  (`image_blob_id`), so the blob-cleanup triggers check `products`.
- **Back button** (app.js "the Back button"): while a dialog, the phone sidebar or the details
  panel is open there's one history step of ours, and Back closes the topmost (a dialog through its
  `cancel`). Found by a MutationObserver on `open`/`hidden`/`class`; don't push history for a dialog
  yourself. Then Back goes up `viewTrail` (the screens a project or timeline was opened from;
  `setView` keeps it), and in the app (installed, or a phone's layout) never leaves: on a main screen it toggles the sidebar.
  In the app, where there's `CloseWatcher`, Back is caught by one (`watchBack`, made again after
  each Back) and no history steps are used. Otherwise: Chrome lets Back skip history steps added
  without a tap, so in the app `fillBack` sets aside
  `BACK_SPARE` steps at each tap (`backDepth` counts them, in `history.state.entropicideBack`); keep
  `history.state` when calling `replaceState`. The running version (`APP_VERSION`, from the `VERSION`
  file deploy/install.sh writes) shows in Settings → Troubleshooting. **Icons and shortcuts:** `icon` (an emoji, or `svg:<version>` for an uploaded SVG kept in
  `svg_icons` and drawn by app.js `ownIcon`) on `project_data`, `journals`, `inventories`;
  the toolbar's shortcuts are `settings.shortcuts` ("project:<id>" …), app.js `shortcutTarget`.
- **Shopping** (`static/shopping.js`): `shopping_lists` (shared as journals are; `CONTAINS` has
  None for them, as their entries aren't documents) and `shopping_entries` (a one-off, or a product
  with the inventory it goes into). What's low isn't stored: the browser works it out from
  `items` (`isLow`), on each inventory's `shopping_list` (its own, else its maker's first).
  ⚡ is `products.critical` or an entry's `critical`; critical things are in Focus
  (`shoppingFocusHtml`). Each user gets a first list ("Shopping") when /api/data is first read.
  `PRAGMA user_version` 5 retired the old "Shopping: …" projects and "Buy …" tasks.
- **File cabinet** (`static/cabinet.js`; users see it as **Documents**, and papers as "documents": the
  code, API and tables keep `cabinet` / `papers`): papers are a fifth document kind (`papers` view,
  `paper_data`; `db.allow_kinds` rebuilds `documents`' kind CHECK when one's new). Drawers and
  folders are `cabinet_folders` (a drawer has no parent; every folder in a drawer has its group_id,
  kept so by app.py). What's filed is `folder_links` (folder, document): papers, notes and journal
  entries, several folders each, like hard links. A paper is seen by its owner or through a folder
  shared with you (`paper_row`, used by `owned("papers")`), not by `documents.group_id`; links are
  sent only for folders you see (`folders_of`). A paper's links with inventory things (`relate_items`, in
  `document_links`) are the paper's, as notes' links are the notes' (`set_related` leaves both). `renew_check` keeps one "Renew: …" task; scans are
  JPEG pages made into a PDF by hand (`pdf_of_jpegs`). PDFs from other apps come only by standard
  means (docs/integration.md): Capture PDF (a file input), the manifest's `file_handlers` with app.js
  `openLaunchedFiles`, and the Share target. The folder line is inventory.js's picker,
  given `folderSource()` instead of an inventory's places (`placeSource`).
- Attachments (and product pictures) are files on disk, `files/ab/cd/<sha256>` beside the DB
  (`ENTROPICIDE_FILES_DIR`), one per content; `blobs(id, sha256, size)` records them. `db.put_blob`
  writes the file before its row; triggers drop rows nothing uses and `db.check_files(sweep=True)`
  (nightly, with the backup) removes their files an hour later. Read through `db.blob_path` /
  app.py `attachment_path`. Backups (backup.py) are the DB plus a manifest, with files kept once in
  `backups/files` (hard links); `blobs_to_files` moved the old in-database bytes out. Each is on one document; a picture placed in a text is `<img data-file="id">`,
  and the browser adds the `src` (`showBody`).

## Style

- Comments say *why*, in plain sentences; names spelled out. No frameworks, no new
  dependencies without good reason (server: Flask + stdlib; browser: vanilla JS).
- User-facing text is plain, friendly English.
- Server behaviour changes get tests in `tests/` (fixtures: `user_client`, `make_user`,
  `rows`, `H` in `conftest.py`).
- User-visible changes get a line under **Unreleased** in `CHANGELOG.md`, and usually updates
  to `templates/help.html` and `docs/features.md`. Android app changes bump
  `android/version.txt`.
- Commit messages: a plain-English summary title, then a short body of what changed for the
  user.
- `IDEAS.md` is a private, gitignored backlog; don't publish it.
