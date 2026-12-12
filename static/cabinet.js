"use strict";

// ---- the file cabinet ------------------------------------------------------------
// Papers kept (a policy, a tax return, a manual: a document of kind "paper", with its files),
// filed in folders, nested to any depth. A paper can be filed in more than one folder, as a file can have
// several hard links: one paper, linked from each (S.data.papers[].folders). Notes and journal
// entries can be filed beside them, as links too (they keep their homes). A paper filed nowhere
// is Unfiled. The folder line at the top is inventory.js's one-line picker, from folderSource;
// below it, the open folder's folders, then what's filed. Folders and documents have a menu
// (right-click, or press and hold). Any folder can be shared with a group, with the folders in
// it (app.py). Loads after inventory.js and uses its globals (and app.js's).

const CB = {
  folder: Number(load("cabinetFolder", "")) || null,  // the folder shown (and what's in its folders), or null: all
  filter: "",                                          // "" | starred | renew | shred | unfiled
  sel: new Set(),       // documents picked, as "paper:<id>" / "note:<id>" (Ctrl-click, Shift-click, or Select)
  selecting: false,     // picked with the menu's Select (touch): a tap picks, not opens
  anchor: null,         // the last one picked, for Shift-click
};
const RENEW_SOON_DAYS = 60;

const folderById = (id) => (S.data.cabinet_folders || []).find((f) => f.id === id);
const paperById = (id) => (S.data.papers || []).find((p) => p.id === id);

// A folder and the folders it's in: "House › Insurance".
function folderPath(id) {
  const out = [];
  for (let f = folderById(id); f && !out.includes(f); f = folderById(f.parent_id)) out.push(f);
  return out.reverse().map((f) => f.name).join(" › ");
}

// A folder and every folder in it.
function folderTree(id) {
  const out = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const f of S.data.cabinet_folders || []) if (out.has(f.parent_id) && !out.has(f.id)) { out.add(f.id); grew = true; }
  }
  return out;
}

// The folders, nested; one shared with g.user inside a folder they don't see is at the top.
const folderNodes = () => (S.data.cabinet_folders || []).map((f) => (f.parent_id && !folderById(f.parent_id) ? { ...f, parent_id: null } : f));
const folderKids = (parent) => folderNodes().filter((f) => (f.parent_id ?? null) === parent).sort((a, b) => natural(a.name, b.name));

// May g.user change it (rename, move, delete, make folders in it)? Theirs, or an owner's or
// editor's of the group it's shared with. Share it? Only whoever made it.
const canChangeFolder = (f) => f.user_id === S.data.user.id || ["owner", "editor"].includes(myGroups().find((g) => g.id === f.group_id)?.role);
const canShareFolder = (f) => f.user_id === S.data.user.id && (myGroups().some((g) => g.role !== "viewer") || f.group_id);

// The folders, for the one-line picker (inventory.js placeRows); none: what no folder is called.
function folderSource(none = "All folders") {
  return {
    key: "cabinet", nodes: folderNodes(), byId: folderById, path: folderPath, top: "Folder", topText: (n) => n, inLabel: "In",
    none, scan: false, remember: null, empty: "No folders yet: + makes one (Taxes, House, Car, Medical …).",
    addTitle: (chosen) => (chosen ? "A new folder inside this one" : "A new folder"),
    addPrompt: (where) => (where ? `A new folder inside “${where}” (e.g. 2026, Insurance, Honda)` : "A new folder (e.g. Taxes, House, Car, Medical)"),
    async add(name, parent) {
      const f = await api("POST", "/cabinet/folders", { name, parent_id: parent });
      if (f) S.data.cabinet_folders.push(f);
      return f;
    },
  };
}

function replacePaper(p) {
  const i = S.data.papers.findIndex((x) => x.id === p.id);
  if (p.deleted_at) { if (i >= 0) S.data.papers.splice(i, 1); }
  else if (i >= 0) S.data.papers[i] = p;
  else S.data.papers.unshift(p);
}

const renewsSoon = (p) => p.renews_on && p.renews_on <= addDays(today(), RENEW_SOON_DAYS);
const canShred = (p) => p.keep_until && p.keep_until < today();
const cabinetCount = () => (S.data.papers || []).filter(renewsSoon).length;

// What the page lists: papers, and notes and journal entries that are filed somewhere.
function cabinetEntries() {
  let out = cabinetEntries.all();
  // A folder (or the top) shows what's filed right in it (at the top: in no folder), after its
  // folders. A filter or a search looks deeper: through the folders in it (at the top, everywhere).
  const browsing = !CB.filter && !S.search.trim();
  if (CB.folder && folderById(CB.folder)) {
    const inside = browsing ? new Set([CB.folder]) : folderTree(CB.folder);
    out = out.filter((e) => e.x.folders.some((f) => inside.has(f)));
  } else if (browsing) {
    out = out.filter((e) => !e.x.folders.length);
  }
  return cabinetEntries.narrow(out);
}
// Every document there is to list.
cabinetEntries.all = () => {
  const papers = (S.data.papers || []).map((p) => ({ kind: "paper", x: p, title: p.title || "Untitled", date: p.doc_date || p.created_at?.slice(0, 10) || "" }));
  const notes = (S.data.notes || []).filter((n) => n.folders?.length && !n.deleted_at)
    .map((n) => ({ kind: n.journal_id ? "entry" : "note", x: n, title: noteLabel(n), date: n.entry_date || n.created_at?.slice(0, 10) || "" }));
  return [...papers, ...notes];
};
// The filter and the search.
cabinetEntries.narrow = (out) => {
  if (CB.filter === "starred") out = out.filter((e) => e.kind === "paper" && e.x.starred);
  if (CB.filter === "renew") out = out.filter((e) => e.kind === "paper" && renewsSoon(e.x));
  if (CB.filter === "shred") out = out.filter((e) => e.kind === "paper" && canShred(e.x));
  if (CB.filter === "unfiled") out = out.filter((e) => e.kind === "paper" && !e.x.folders.length);
  const q = fold(S.search.trim());
  if (q) {
    const words = q.split(/\s+/).filter(Boolean);
    out = out.filter((e) => {
      const hay = fold([e.title, e.x.from_whom, e.x.citation, textOf(e.x.notes || e.x.body || ""), ...(e.x.tags || []),
        ...e.x.folders.map(folderPath), ...(e.x.attachments || []).map((f) => f.name)].join(" "));
      return words.every((w) => textHas(hay, w));
    });
  }
  return out.sort((a, b) => (b.date || "").localeCompare(a.date || "") || natural(a.title, b.title));
};

function cabinetRow(e) {
  const x = e.x;
  const pic = (x.attachments || []).find((f) => IMAGE_TYPES.includes(f.mime) && f.mime !== "image/svg+xml");
  const icon = e.kind === "note" ? "📝" : e.kind === "entry" ? "📓" : (x.attachments || []).length ? "📄" : "🗒";
  const meta = [
    x.from_whom ? `<span class="cb-from">${h(x.from_whom)}</span>` : "",
    e.date ? `<span>${h(fmtDate(e.date))}</span>` : "",
    ...x.folders.map((f) => `<span class="cb-folder-chip">🗂 ${h(folderPath(f))}</span>`),
    e.kind === "paper" && !x.folders.length ? '<span class="muted">Unfiled</span>' : "",
    e.kind === "paper" && renewsSoon(x) ? `<span class="cb-renew">🔔 Renews ${h(fmtDate(x.renews_on))}</span>` : "",
    e.kind === "paper" && canShred(x) ? `<span class="cb-shred">🗑 Can be shredded (kept till ${h(fmtDate(x.keep_until))})</span>` : "",
    (x.attachments || []).length > 1 ? `<span>${x.attachments.length} files</span>` : "",
  ].filter(Boolean).join("");
  const look = (x.attachments || []).length ? `Open ${x.attachments.length > 1 ? "its files" : "the file"}` : "Open it";
  const picked = CB.sel.has(entryKey(e));
  return `<div class="cb-row${picked ? " picked" : ""}" data-${e.kind === "paper" ? "paper" : "cbnote"}="${x.id}" draggable="true"${picked ? ' aria-selected="true"' : ""}>
    ${pic ? `<img class="iv-thumb cb-thumb" src="${h(fileUrl(pic))}" alt="" loading="lazy" title="${look}">` : `<span class="iv-thumb cb-thumb cb-icon" title="${look}">${icon}</span>`}
    <div class="row-body"><button type="button" class="link cb-open">${h(e.title)}</button>${meta ? `<div class="meta">${meta}</div>` : ""}</div>
    ${e.kind === "paper" ? `<button type="button" class="icon cb-star${x.starred ? " on" : ""}" aria-pressed="${!!x.starred}"
      title="${x.starred ? "Starred (only for you): unstar it" : "Star it (only for you)"}" aria-label="Star">${x.starred ? "★" : "☆"}</button>` : ""}
  </div>`;
}

// ---- a document's own window ----
// Opening a document (its picture, or a link to it on a task) shows it in a window of its own:
// this app again, at ?doc=<id>, showing only it (openDocWindow), one window per document. On a
// computer by default; Settings → Documents (this device) turns it off, and phones open it here.

const DOC_WINDOW = new URLSearchParams(location.search).has("doc");  // (this is one)
if (DOC_WINDOW) document.documentElement.classList.add("doc-window");
const docWindows = () => load("docWindow", matchMedia("(pointer: coarse)").matches ? "0" : "1") === "1";

// A document's menu item: Open in PDF viewer (the browser's or device's own), for its PDF, or
// each of its PDFs.
function pdfViewerItems(files) {
  const pdfs = files.filter((f) => f.mime === "application/pdf");
  if (!pdfs.length) return [];
  if (pdfs.length === 1) return [{ label: "Open in PDF viewer", run: () => openInPdfViewer(pdfs[0]) }];
  return [{ label: "Open in PDF viewer", sub: () => pdfs.map((f) => ({ label: f.name, run: () => openInPdfViewer(f) })) }];
}

// The document itself: its files, in the viewer, from fileId (or its first; none: its page);
// in its own window, or here.
function openDocument(id, fileId = null) {
  const p = paperById(id);
  if (!p) return toast("That document is filed where you don't see it.");
  if (docWindows() && !DOC_WINDOW) {
    const w = window.open(`${BASE}/?doc=${id}${fileId ? `&file=${fileId}` : ""}`, `entropicide-doc-${id}`, "popup,width=1000,height=1100");
    if (w) { w.focus(); return; }
    toast("The browser blocked the new window, so it's opened here. (Settings → Documents turns windows off.)");
  }
  if (p.attachments?.length) return openViewer(p.attachments, fileId || p.attachments[0].id);
  openPaper(id);
}

// This window shows document id alone: its files (ⓘ Details for its page), or its page. Closing
// it closes the window.
function openDocWindow(id) {
  const p = paperById(id);
  if (!p) {
    document.body.innerHTML = '<p class="empty" style="padding: 2rem">That document isn\'t here: it may be in the Trash, or no longer shared with you.</p>';
    return;
  }
  document.title = `${p.title || "Document"} · ${document.title.split(" · ").at(-1) || "Entropicide"}`;
  const viewerDlg = $("#viewer");
  const details = $(".viewer-details", viewerDlg);
  details.hidden = false;
  details.onclick = () => openPaper(id);
  const done = () => setTimeout(() => {
    if (!viewerDlg.open && !$("#paper-dialog")?.open) window.close();
  }, 50);
  viewerDlg.addEventListener("close", done);
  const params = new URLSearchParams(location.search);
  const fileId = Number(params.get("file")) || p.attachments?.[0]?.id;
  viewer.goPage = Number(params.get("page")) || null;  // (a quotation's link: its page)
  if (p.attachments?.length) openViewer(p.attachments, fileId);
  else openPaper(id);
  $("#paper-dialog")?.addEventListener("close", done);
}

// In a document's window, a task or project opens in the main window (when there is one).
function openRefFromDoc(id) {
  if (DOC_WINDOW && window.opener && !window.opener.closed) {
    try { window.opener.openRef(id); window.opener.focus(); return; } catch { /* another origin, or gone */ }
  }
  openRef(id);
}

// Stars a paper (on) or not, for g.user alone.
async function starPaper(p, on) {
  const fresh = await api("PUT", `/papers/${p.id}/star`, { starred: on });
  if (fresh) replacePaper(fresh);
  return fresh;
}

function renderCabinet(el) {
  if (CB.folder && !folderById(CB.folder)) CB.folder = null;
  const papers = S.data.papers || [];
  const counts = { starred: papers.filter((p) => p.starred).length, renew: papers.filter(renewsSoon).length, shred: papers.filter(canShred).length, unfiled: papers.filter((p) => !p.folders.length).length };
  const shown = cabinetEntries();
  // (The open folder's folders, unless a filter or a search is narrowing things down.)
  const kids = CB.filter || S.search.trim() ? [] : folderKids(CB.folder);
  let html = `<div class="iv-actions">
    <label class="primary cb-add-files" title="Choose files (PDFs, photos, scans): a new document">＋ Add a document<input type="file" multiple hidden class="cb-files"></label>
    <button type="button" class="cb-scan" title="Photograph its pages: they're saved as one PDF">📷 Scan</button>
    <label class="cb-capture" title="A PDF from another app (a scanner app, Files, Drive) or this computer: a new document">📄 Capture PDF<input type="file" accept="application/pdf,.pdf" multiple hidden class="cb-files"></label>
    <span class="iv-actions-end"><button type="button" class="link cb-new-folder" title="${CB.folder ? h(`A new folder inside “${folderById(CB.folder).name}”`) : "A new folder"}">＋ New folder</button>
      <button type="button" class="link cb-folders">Folders…</button></span>
  </div>
  <div class="iv-filters">
    ${[["", `All · ${papers.length}`], ["starred", `★ Starred · ${counts.starred}`], ["renew", `Renewing soon · ${counts.renew}`], ["shred", `Can be shredded · ${counts.shred}`], ["unfiled", `Unfiled · ${counts.unfiled}`]]
      .filter(([f]) => !f || f === CB.filter || counts[f])
      .map(([f, label]) => `<button type="button" class="cat-chip${CB.filter === f ? " on" : ""}" data-cb-filter="${f}">${label}</button>`).join("")}
  </div>
  <div class="cb-folder-line">${placeField(folderSource(), CB.folder, 'class="cb-folder-value"', { none: true, add: true, remember: false })}</div>`;
  // (What's picked and no longer shown, or gone, isn't picked.)
  const showing = new Set(shown.map(entryKey));
  for (const k of CB.sel) if (!showing.has(k)) CB.sel.delete(k);
  if (!CB.sel.size) CB.selecting = false;
  if (CB.sel.size || CB.selecting) {
    html += `<div class="cb-selbar"><b>${CB.sel.size} selected</b>
      <button type="button" class="cb-sel-actions"${CB.sel.size ? "" : " disabled"}>Actions…</button>
      <button type="button" class="link cb-sel-all">Select all</button>
      <button type="button" class="link cb-sel-clear">Clear</button>
      <span class="muted small">${CB.selecting ? "Tap documents to pick them." : "Ctrl-click to pick more, Shift-click for a range."}</span></div>`;
  }
  const open = CB.folder && folderById(CB.folder);
  if (open && !CB.filter && !S.search.trim()) {
    const up = open.parent_id && folderById(open.parent_id);
    html += `<div class="cb-row cb-up-row" data-cbup="${up ? up.id : ""}" title="Back up (drop something here to move it there)">
      <span class="iv-thumb cb-thumb cb-icon">↑</span><div class="row-body"><button type="button" class="link cb-open">${up ? h(`Up to ${up.name}`) : "Up to all folders"}</button></div></div>`;
  }
  html += kids.map(folderRow).join("");
  if (!shown.length) {
    if (kids.length) { el.innerHTML = html; return; }
    if (open && !CB.filter && !S.search.trim()) {
      el.innerHTML = html + '<p class="empty">Nothing filed here yet: drag documents here, drop files from your computer, or <b>＋ Add a document</b>.</p>';
      return;
    }
    html += papers.length || (S.data.notes || []).some((n) => n.folders?.length)
      ? '<p class="empty">Nothing here matches.</p>'
      : `<p class="empty">Documents keeps papers worth keeping: tax returns, insurance policies, warranties, manuals,
        medical records. Make a folder or two (＋ New folder), then <b>＋ Add a document</b> (its PDFs or photos), <b>📷 Scan</b> one,
        or <b>📄 Capture PDF</b> from a scanner app. A document can be filed in more than one folder, and notes and journal
        entries can be filed beside them.</p>`;
  } else {
    html += shown.map(cabinetRow).join("");
  }
  el.innerHTML = html;
}

// A folder, in the list: opening it shows what's in it.
function folderRow(f) {
  const inside = folderTree(f.id);
  const n = cabinetEntries.all().filter((e) => e.x.folders.some((id) => inside.has(id))).length;
  const meta = [n ? `<span>${n} document${n > 1 ? "s" : ""}</span>` : '<span class="muted">Empty</span>',
    f.group_id ? `<span>👥 ${h(groupById(f.group_id)?.name || "Shared")}</span>` : ""].filter(Boolean).join("");
  return `<div class="cb-row cb-folder-row" data-cbfolder="${f.id}"${canChangeFolder(f) ? ' draggable="true"' : ""}>
    <span class="iv-thumb cb-thumb cb-icon">${f.icon ? h(f.icon) : "🗂"}</span>
    <div class="row-body"><button type="button" class="link cb-open">${h(f.name)}</button><div class="meta">${meta}</div></div>
  </div>`;
}

function openFolder(id) {
  CB.folder = id;
  save("cabinetFolder", id ? String(id) : "");
  renderList();
}

// ---- menus: a folder's, and a document's (right-click, or press and hold) ----

function openCabinetMenu(row, x, y) {
  const sel = row.dataset.cbfolder ? `[data-cbfolder="${row.dataset.cbfolder}"]` : row.dataset.paper ? `.cb-row[data-paper="${row.dataset.paper}"]` : `[data-cbnote="${row.dataset.cbnote}"]`;
  if (menu.other === sel && Date.now() - menu.openedAt < 800) return true;  // (as in openMenu)
  // (A picked row's menu is the picked ones' when there are several; another row's, its own.)
  const multi = !row.dataset.cbfolder && CB.sel.has(rowKey(row)) && CB.sel.size > 1;
  if (!row.dataset.cbfolder && !CB.sel.has(rowKey(row)) && CB.sel.size && !CB.selecting) { CB.sel.clear(); renderList(); }
  const items = multi ? pickedMenuItems() : row.dataset.cbfolder ? folderMenuItems(folderById(Number(row.dataset.cbfolder)))
    : docMenuItems(row.dataset.paper ? { kind: "paper", x: paperById(Number(row.dataset.paper)) } : { kind: "note", x: noteById(Number(row.dataset.cbnote)) });
  if (!items) return false;
  Object.assign(menu, { ids: [], project: null, note: null, other: sel, x, y, openedAt: Date.now() });
  showItems(items);
  markMenuTarget();
  return true;
}

function folderMenuItems(f) {
  if (!f) return null;
  const change = canChangeFolder(f);
  const groups = myGroups().filter((g) => g.role !== "viewer" || g.id === f.group_id);
  return [
    { label: "Open", run: () => openFolder(f.id) },
    ...(change ? [
      { label: "New folder inside…", run: () => newCabinetFolder(f.id) },
      { label: "Rename…", run: () => renameFolder(f) },
      { label: "Move to…", run: () => moveFolder(f) },
    ] : [{ note: `Shared with you by ${personName(f.user_id)}: you can look, not change it.` }]),
    ...(canShareFolder(f) ? [{ sep: true }, { label: "Share with", chips: [
      { label: "Only me", current: !f.group_id, run: () => shareFolder(f, null) },
      ...groups.map((g) => ({ label: `👥 ${g.name}`, current: f.group_id === g.id, run: () => shareFolder(f, g.id) })),
    ] }] : []),
    ...(change ? [{ sep: true }, { label: "Delete…", danger: true, run: () => deleteFolder(f) }] : []),
  ];
}

async function newCabinetFolder(parent) {
  const where = parent ? folderPath(parent) : "";
  const name = prompt(where ? `A new folder inside “${where}”` : "A new folder (e.g. Taxes, House, Car, Medical)")?.trim();
  if (!name) return null;
  const f = await api("POST", "/cabinet/folders", { name, parent_id: parent });
  if (f) { S.data.cabinet_folders.push(f); renderList(); }
  return f;
}

async function renameFolder(f) {
  const name = prompt("Rename the folder", f.name)?.trim();
  if (name && name !== f.name && await api("PATCH", `/cabinet/folders/${f.id}`, { name })) await refresh();
}

async function moveFolder(f) {
  const to = await pickPlace(folderSource("The top (in no folder)"), f.parent_id ?? null,
    { title: `Move “${f.name}” to`, go: "Move it here", none: true, find: "Or find a folder by name" });
  if (to === undefined || to === (f.parent_id ?? null)) return;
  if (to && folderTree(f.id).has(to)) return toast("A folder can't go inside itself.");
  if (await api("PATCH", `/cabinet/folders/${f.id}`, { parent_id: to })) await refresh();
}

async function shareFolder(f, group) {
  if (await api("PATCH", `/cabinet/folders/${f.id}`, { group_id: group })) await refresh();
}

async function deleteFolder(f) {
  if (!confirm(`Delete “${folderPath(f.id)}”, and the folders in it? What's filed there stays (filed nowhere else, a document is Unfiled).`)) return;
  const gone = folderTree(f.id);
  await api("DELETE", `/cabinet/folders/${f.id}`);  // (throws, said, if it can't)
  if (CB.folder && gone.has(CB.folder)) openFolder(f.parent_id && folderById(f.parent_id) ? f.parent_id : null);
  await refresh();
}

// A document's (paper's, note's or journal entry's) menu. "Here" is the folder it's in that's
// open (or its only one): Move takes it out of there into the one chosen.
function docMenuItems(e) {
  const x = e.x;
  if (!x) return null;
  const paper = e.kind === "paper", kind = paper ? "paper" : "note";
  const here = CB.folder && x.folders.includes(CB.folder) ? CB.folder : x.folders.length === 1 ? x.folders[0] : null;
  const files = x.attachments || [];
  const mine = paper ? x.by === S.data.user.id || x.by == null : true;
  const done = () => renderList();
  return [
    { label: "Open", run: () => (paper ? openPaper(x.id) : openNoteById(x.id)) },
    ...(paper ? [{ label: x.starred ? "Unstar" : "Star", run: async () => { if (await starPaper(x, !x.starred)) done(); } }] : []),
    { label: "Select (to pick several)", run: () => { CB.selecting = true; CB.sel.add(entryKey(e)); CB.anchor = entryKey(e); renderList(); } },
    ...(files.length ? [{ label: files.length > 1 ? `View its ${files.length} files` : "View its file", run: () => (paper ? openDocument(x.id) : openViewer(files, files[0].id)) }] : []),
    ...pdfViewerItems(files),
    { label: "Rename…", run: async () => {
      const old = paper ? x.title : noteLabel(x);
      const title = prompt("Rename it", old)?.trim();
      if (!title || title === old) return;
      if (paper) await savePaper(x.id, { title }); else await patchNote(x.id, { title });
      done();
    } },
    { sep: true },
    { label: here ? `Move out of “${folderById(here)?.name}” to…` : "Move to a folder…", run: async () => {
      const to = await pickPlace(folderSource(), here, { title: `Move “${(paper ? x.title : noteLabel(x)) || "it"}” to`, go: "Move it here", none: false, find: "Or find a folder by name" });
      if (!to || to === here) return;
      if (await setFolders(x, kind, [...new Set([...x.folders.filter((f) => f !== here), to])])) done();
    } },
    { label: "Also file in…", run: async () => { if (await fileIn(x, kind)) done(); } },
    ...(paper && canChangePaper(x) ? [{ sep: true },
      { label: "New task about it…", run: async () => { if (await newTaskForPaper(x)) done(); } },
      { label: "Link to a task or project…", run: async () => { if (await linkPaperToTask(x)) done(); } }] : []),
    ...(here ? [{ label: `Take out of “${folderById(here)?.name}”`, run: async () => {
      if (await setFolders(x, kind, x.folders.filter((f) => f !== here))) done();
    } }] : []),
    ...(mine ? [{ sep: true }, { label: "Move to trash", danger: true, run: async () => {
      if (!paper) return trashNote(x.id);
      await savePaper(x.id, { deleted: true });
      toast("Moved to trash.", async () => { await api("PATCH", `/papers/${x.id}`, { deleted: false }); await refresh(); });
    } }] : []),
  ];
}

// ---- picking several documents ----

const entryKey = (e) => `${e.kind === "paper" ? "paper" : "note"}:${e.x.id}`;
const rowKey = (row) => (row.dataset.paper ? `paper:${row.dataset.paper}` : `note:${row.dataset.cbnote}`);
const docOf = (key) => {
  const [kind, id] = key.split(":");
  const x = kind === "paper" ? paperById(Number(id)) : noteById(Number(id));
  return x && { kind, x };
};
const pickedDocs = () => [...CB.sel].map(docOf).filter(Boolean);
const docTitle = (d) => (d.kind === "paper" ? d.x.title : noteLabel(d.x)) || "Untitled";

function clearPickedDocs() {
  if (!CB.sel.size && !CB.selecting) return;
  CB.sel.clear();
  CB.selecting = false;
  CB.anchor = null;
  renderList();
}

// Ctrl-click (or a tap, while selecting) picks or unpicks a row; Shift-click picks the rows
// from the last one picked to it.
function pickRow(row, range) {
  const key = rowKey(row);
  if (range && CB.anchor) {
    const keys = cabinetEntries().map(entryKey), a = keys.indexOf(CB.anchor), b = keys.indexOf(key);
    if (a >= 0 && b >= 0) for (const k of keys.slice(Math.min(a, b), Math.max(a, b) + 1)) CB.sel.add(k);
  } else if (CB.sel.has(key)) CB.sel.delete(key);
  else CB.sel.add(key);
  CB.anchor = key;
  renderList();
}

// The menu for the picked documents (two or more).
function pickedMenuItems() {
  const docs = pickedDocs(), n = docs.length;
  const here = CB.folder && folderById(CB.folder);
  const linkable = docs.filter((d) => d.kind !== "paper" || canChangePaper(d.x));
  const mine = docs.filter((d) => d.kind === "note" || d.x.by === S.data.user.id || d.x.by == null);
  const after = async (msg) => { renderList(); if (msg) toast(msg); };
  return [
    { heading: `${n} documents` },
    { label: "Make a task for each file…", run: async () => { if (await tasksForEach(linkable)) clearPickedDocs(); } },
    { label: "Make a single task that includes all selected files…", run: async () => { if (await oneTaskForAll(linkable)) clearPickedDocs(); } },
    ...(linkable.length < n ? [{ note: `${n - linkable.length} of them can't be changed by you, so tasks won't list them.` }] : []),
    { sep: true },
    ...(docs.some((d) => d.kind === "paper") ? [{ label: "Star", chips: [
      { label: "★ Star them", run: async () => { for (const d of docs) if (d.kind === "paper" && !d.x.starred) await starPaper(d.x, true); renderList(); } },
      { label: "☆ Unstar them", run: async () => { for (const d of docs) if (d.kind === "paper" && d.x.starred) await starPaper(d.x, false); renderList(); } },
    ] }] : []),
    { label: here ? `Move out of “${here.name}” to…` : "Move to a folder…", run: async () => {
      const to = await pickPlace(folderSource(), CB.folder, { title: `Move ${n} documents to`, go: "Move them here", none: false, find: "Or find a folder by name" });
      if (to) after(await moveDocs(docs, to, false));
    } },
    { label: "Also file in…", run: async () => {
      const to = await pickPlace(folderSource(), CB.folder, { title: `Also file ${n} documents in`, go: "File them here", none: false, find: "Or find a folder by name" });
      if (to) after(await moveDocs(docs, to, true));
    } },
    ...(here ? [{ label: `Take out of “${here.name}”`, run: async () => after(await moveDocs(docs, null, false)) }] : []),
    { sep: true },
    ...(mine.length ? [{ label: mine.length < n ? `Move my ${mine.length} to trash` : "Move to trash", danger: true, run: async () => {
      if (!confirm(`Move ${mine.length} document${mine.length > 1 ? "s" : ""} to the trash?`)) return;
      for (const d of mine) {
        if (d.kind === "paper") await api("PATCH", `/papers/${d.x.id}`, { deleted: true }); else await trashNote(d.x.id);
      }
      CB.sel.clear();
      await refresh();
      toast(`Moved ${mine.length} to the trash.`);
    } }] : []),
    { label: "Clear the selection", run: clearPickedDocs },
  ];
}

// Files docs in folder to (null: takes them out of the open folder): moved out of the open
// folder (or their only one), or, also, filed there too. Resolves to what to say.
async function moveDocs(docs, to, also) {
  let n = 0;
  for (const { kind, x } of docs) {
    const here = CB.folder && x.folders.includes(CB.folder) ? CB.folder : x.folders.length === 1 ? x.folders[0] : null;
    const folders = to === null ? x.folders.filter((f) => f !== here)
      : [...new Set([...(also ? x.folders : x.folders.filter((f) => f !== here)), to])];
    if (folders.length === x.folders.length && folders.every((f) => x.folders.includes(f))) continue;
    if (await setFolders(x, kind, folders)) n++;
  }
  const what = `${n} document${n === 1 ? "" : "s"}`;
  return to === null ? `Took ${what} out of “${folderById(CB.folder)?.name}”.` : `${also ? "Also filed" : "Moved"} ${what} in “${folderById(to)?.name}”.`;
}

// Relates tasks to documents ([{kind, x}]): a paper's links are the paper's, a note's the note's.
// One refresh at the end.
async function relateDocs(docs, taskIds) {
  for (const { kind, x } of docs) {
    if (kind === "paper") {
      const fresh = await api("PATCH", `/papers/${x.id}`, { tasks: [...new Set([...paperTaskIds(x), ...taskIds])] });
      if (fresh) replacePaper(fresh);
    } else {
      await api("PATCH", `/notes/${x.id}`, { related: [...new Set([...refs(x, "related"), ...taskIds])] });
    }
  }
  await refresh();
}

// Quick-add text asked for, as {parsed} (null: cancelled). The title may be empty when empty is fine.
function askTask(question, emptyOk) {
  const text = prompt(`${question}\n(quick add works: tomorrow, #tag, !, @person)`);
  if (text === null || (!text.trim() && !emptyOk)) return null;
  const parsed = parseQuickAdd(text.trim());
  return parsed.title || emptyOk ? parsed : null;
}

// One task per document: what to do (“Shred”, “Scan the receipt …”), before each one's name.
async function tasksForEach(docs) {
  if (!docs.length) return null;
  const parsed = askTask(`A task for each of the ${docs.length} documents. What's to be done with each?\n` +
    `Its name comes after it (“Shred” makes “Shred: ${docTitle(docs[0])}”); nothing: just its name.`, true);
  if (!parsed) return null;
  for (const d of docs) {
    const title = parsed.title ? `${parsed.title}: ${docTitle(d)}` : docTitle(d);
    const task = await addParsedTask({ ...parsed, title }, { title, tags: parsed.tags, state: "inbox" });
    if (task) await relateDocs([d], [task.id]);
  }
  toast(`Made ${docs.length} tasks, each about its document.`);
  return true;
}

async function oneTaskForAll(docs) {
  if (!docs.length) return null;
  const parsed = askTask(`One task about all ${docs.length} documents:`, false);
  if (!parsed) return null;
  const task = await addParsedTask(parsed, { title: parsed.title, tags: parsed.tags, state: "inbox" });
  if (!task) return null;
  await relateDocs(docs, [task.id]);
  toast(`Made “${task.title}”, about ${docs.length} documents.`);
  return task;
}

// ---- notes about a paper ----
// A note's links with papers are the note's (notes.js noteDocsField): one taken reading it.

const notesOn = (paperId) => (S.data.notes || []).filter((n) => !n.deleted_at && (n.related || []).some((r) => r.kind === "paper" && r.id === paperId));

// A new note about paper id (titled for it), open to write in.
function newNoteAbout(id) {
  const p = paperById(id);
  if (!p) return toast("That document isn't there any more.");
  newNote({ title: `Notes on ${p.title || "a document"}`, related: [{ id, kind: "paper", title: p.title }] });
}

// The notes about paper id, to read and write while reading it: the one there is, else a
// new one; with several, a choice.
async function notesAbout(id) {
  if (!id) return;
  const notes = notesOn(id).sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || ""));
  if (notes.length === 1) return noteInMain((w) => w.openNoteById(notes[0].id));
  if (!notes.length) return noteInMain((w) => w.newNoteAbout(id));
  const pick = await pickFrom("Notes about it", "Find one", [{ id: -1, title: "+ A new note about it" },
    ...notes.map((n) => ({ id: n.id, title: noteLabel(n), sub: n.updated_at ? `edited ${fmtDate(n.updated_at.slice(0, 10))}` : "" }))]);
  if (pick === -1) noteInMain((w) => w.newNoteAbout(id));
  else if (pick) noteInMain((w) => w.openNoteById(pick));
}

// Opens a note with go(window): in a document's own window, in the main window beside it
// (read in one, write in the other), if it's there; else here.
function noteInMain(go) {
  if (DOC_WINDOW && window.opener && !window.opener.closed) {
    try { go(window.opener); window.opener.focus(); return; } catch { /* gone, or another origin */ }
  }
  if ($("#paper-dialog")?.open && !DOC_WINDOW) $("#paper-dialog").close();
  go(window);
}

// ---- tasks and projects about a paper ----
// The links are the paper's (app.py relate_tasks): changing them is changing the paper.

const canChangePaper = (p) => p.by === S.data.user.id || p.by == null || (p.folders || [])
  .some((f) => ["owner", "editor"].includes(myGroups().find((g) => g.id === folderById(f)?.group_id)?.role));
const paperTaskIds = (p) => (p.related || []).filter((r) => r.kind === "task" || r.kind === "project").map((r) => r.id);

async function setPaperTasks(p, ids) {
  const fresh = await api("PATCH", `/papers/${p.id}`, { tasks: [...new Set(ids)] });
  if (!fresh) return null;
  replacePaper(fresh);
  await refresh();  // (the tasks' Documents lists changed too)
  return fresh;
}

// A new task about p, from quick-add text ("Call State Farm tomorrow #phone"), in the Inbox
// unless it says otherwise.
async function newTaskForPaper(p) {
  const text = prompt(`A new task about “${p.title || "this document"}”\n(quick add works: tomorrow, #tag, !, @person)`)?.trim();
  if (!text) return null;
  const parsed = parseQuickAdd(text);
  if (!parsed.title) return null;
  const task = await addParsedTask(parsed, { title: parsed.title, tags: parsed.tags, state: "inbox" });
  if (!task) return null;
  const fresh = await setPaperTasks(paperById(p.id) || p, [...paperTaskIds(paperById(p.id) || p), task.id]);
  if (fresh) toast(`Added “${task.title}”${task.state === "inbox" ? " to the Inbox" : ""}.`);
  return fresh;
}

async function linkPaperToTask(p) {
  const have = new Set(paperTaskIds(p));
  const id = await pickFrom(`Tasks about “${p.title || "it"}”`, "Find a task or project", [
    ...(S.data.projects || []).filter((x) => !have.has(x.id) && x.state !== "done" && !x.deleted_at)
      .map((x) => ({ id: x.id, title: `Project: ${x.name}`, sub: "" })),
    ...(S.data.tasks || []).filter((t) => !have.has(t.id) && !t.completed_at && !t.deleted_at)
      .map((t) => ({ id: t.id, title: t.title, sub: projectById(t.project_id)?.name || "" })),
  ]);
  return id ? setPaperTasks(p, [...have, id]) : null;
}

// From a task's (or project's) details: + A document…, and ✕ on one.
async function linkTaskToPaper(x) {
  const id = await pickFrom(`A document about “${x.title || x.name}”`, "Find a document (policy, manual, letter …)", (S.data.papers || [])
    .filter((p) => canChangePaper(p) && !paperTaskIds(p).includes(x.id))
    .map((p) => ({ id: p.id, title: p.title || "Untitled", sub: [p.from_whom, ...p.folders.map(folderPath)].filter(Boolean).join(" · ") })));
  const p = id && paperById(id);
  return p ? setPaperTasks(p, [...paperTaskIds(p), x.id]) : null;
}

async function unlinkTaskFromPaper(x, paperId) {
  const p = paperById(paperId);
  if (!p) return toast("That document is filed where you don't see it: whoever filed it can take it off.");
  return setPaperTasks(p, paperTaskIds(p).filter((t) => t !== x.id));
}

// ---- a paper's page ----

function openPaper(id) {
  const p = paperById(id);
  if (!p) return toast("That document isn't there any more.");
  let dlg = $("#paper-dialog");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "paper-dialog";
    dlg.className = "iv-wizard paper-dialog";
    document.body.append(dlg);
    dlg.addEventListener("change", paperChanged);
    dlg.addEventListener("click", paperClicked);
    dlg.addEventListener("close", () => renderList());
  }
  dlg.dataset.paper = id;
  const mine = p.by === S.data.user.id || p.by == null;
  const froms = [...new Set((S.data.papers || []).map((x) => x.from_whom).filter(Boolean))];
  const files = p.attachments || [];
  dlg.innerHTML = `<form method="dialog" class="dlg-head"><input class="pp-title" data-f="title" value="${h(p.title)}" placeholder="What it is (Car insurance policy)" aria-label="Title">
      <button type="button" class="icon pp-star cb-star${p.starred ? " on" : ""}" aria-pressed="${!!p.starred}" title="${p.starred ? "Unstar it" : "Star it (only for you)"}">${p.starred ? "★" : "☆"}</button>
      <button class="icon" aria-label="Close">✕</button></form>
    <div class="pp-files">${files.map((f) => `<span class="pp-file" data-file="${f.id}">
        ${IMAGE_TYPES.includes(f.mime) && f.mime !== "image/svg+xml" ? `<img src="${h(fileUrl(f))}" alt="">` : `<span class="pp-file-icon">${f.mime === "application/pdf" ? "📄" : "📎"}</span>`}
        <span class="pp-file-name" title="${h(f.name)}">${h(f.name)}</span>
        ${f.mime === "application/pdf" ? `<button type="button" class="icon pp-file-native" title="Open in PDF viewer (the browser's own)" aria-label="Open ${h(f.name)} in PDF viewer">↗</button>` : ""}
        <button type="button" class="icon pp-file-del" title="Remove this file" aria-label="Remove ${h(f.name)}">✕</button></span>`).join("")
      || '<span class="muted small">No files yet.</span>'}</div>
    <p class="pp-add"><label class="link">+ Add files<input type="file" multiple hidden class="pp-add-files"></label>
      <label class="link" title="A PDF from another app (a scanner app, Files, Drive) or this computer">📄 Capture PDF<input type="file" accept="application/pdf,.pdf" multiple hidden class="pp-add-files"></label>
      <button type="button" class="link pp-scan">📷 Scan pages</button></p>
    <div class="two">
      <label>Date on it <input type="date" data-f="doc_date" value="${h(p.doc_date || "")}"></label>
      <label>From <input data-f="from_whom" value="${h(p.from_whom)}" list="pp-froms" placeholder="State Farm, IRS, Dr. Lee"></label>
    </div>
    <label title="How to cite it (a book, an article, a statute, a case). Copy as quotation uses it as the source">Citation
      <textarea data-f="citation" rows="2" placeholder="e.g. Smith, J. (2020). Roofing Basics. Acme Press.">${h(p.citation || "")}</textarea></label>
    <datalist id="pp-froms">${froms.map((x) => `<option value="${h(x)}">`).join("")}</datalist>
    ${filingHtml(p)}
    <div class="cb-filing cb-notes"><span class="ii-place-head">Notes</span>
      ${notesOn(p.id).map((n) => `<span class="cb-chip"><button type="button" class="link cb-open-note" data-note="${n.id}" title="Open it">📝 ${h(noteLabel(n))}</button></span>`).join("")
        || '<span class="muted small">No notes about it.</span>'}
      <button type="button" class="link cb-new-note">+ New note about it</button>
      <button type="button" class="link cb-link-note">+ Link a note…</button></div>
    <div class="cb-filing cb-tasks"><span class="ii-place-head">Tasks</span>
      ${paperTaskIds(p).map((id) => {
        const saved = p.related.find((r) => r.id === id), r = refInfo(id, saved);
        return `<span class="cb-chip${r.open ? "" : " done"}">${r.open ? `<button type="button" class="link cb-open-task" data-task="${id}" title="Open it">${h(r.title)}</button>`
          : `<s>${h(r.title)}</s>`}${canChangePaper(p) ? `<button type="button" class="icon cb-untask" data-task="${id}" aria-label="Not related">✕</button>` : ""}</span>`;
      }).join("") || '<span class="muted small">No tasks about it.</span>'}
      ${canChangePaper(p) ? `<button type="button" class="link cb-new-task">+ New task about it…</button>
        <button type="button" class="link cb-link-task">+ Link a task or project…</button>` : ""}</div>
    <div class="cb-filing cb-related"><span class="ii-place-head">Related to</span>
      ${(p.related || []).filter((r) => r.kind === "item").map((r) => `<span class="cb-chip"><button type="button" class="link cb-open-item" data-item="${r.id}"
        title="Open it">📦 ${h(r.title)}</button><button type="button" class="icon cb-unrelate" data-item="${r.id}" aria-label="Not related">✕</button></span>`).join("")
        || '<span class="muted small">No things in an inventory.</span>'}
      <button type="button" class="link cb-relate">+ A thing in an inventory…</button></div>
    <div class="two">
      <label title="A reminder task comes that many days before">Renews / expires on <input type="date" data-f="renews_on" value="${h(p.renews_on || "")}"></label>
      <label>Remind me (days before) <input type="number" min="0" max="365" data-f="remind_days" value="${p.remind_days ?? 30}"></label>
    </div>
    <label title="After this, it's listed under Can be shredded">Keep until <input type="date" data-f="keep_until" value="${h(p.keep_until || "")}"></label>
    <label>Tags <input class="tags-input" data-f="tags" value="${h((p.tags || []).join(", "))}" placeholder="comma, separated" autocomplete="off"></label>
    <label>Notes <textarea data-f="notes_text" rows="3" placeholder="Policy number, who to call …">${h(textOf(p.notes || ""))}</textarea></label>
    <p class="ii-foot">${mine ? '<button type="button" class="danger pp-delete">Move this document to the trash</button>' : `<span class="muted small">Added by ${h(personName(p.by))}</span>`}</p>`;
  if (!dlg.open) dlg.showModal();
}

// Where something's filed: a chip for each folder (✕ to unfile it), and + File in….
function filingHtml(x) {
  return `<div class="cb-filing"><span class="ii-place-head">Filed in</span>
    ${x.folders.map((f) => `<span class="cb-chip">🗂 ${h(folderPath(f))}<button type="button" class="icon cb-unfile" data-folder="${f}"
      title="Take it out of this folder" aria-label="Take it out of ${h(folderPath(f))}">✕</button></span>`).join("") || '<span class="muted small">Nowhere yet.</span>'}
    <button type="button" class="link cb-file-in">+ File in…</button></div>`;
}

// Files x (a paper, or a note: kind) in one more folder, chosen.
async function fileIn(x, kind) {
  const id = await pickPlace(folderSource(), CB.folder || x.folders.at(-1) || null,
    { title: `File “${(kind === "paper" ? x.title : noteLabel(x)) || "it"}” in`, go: "File it here", none: false, find: "Or find a folder by name" });
  if (!id || x.folders.includes(id)) return null;
  return setFolders(x, kind, [...x.folders, id]);
}

async function setFolders(x, kind, folders) {
  if (kind === "paper") {
    const p = await api("PATCH", `/papers/${x.id}`, { folders });
    if (p) replacePaper(p);
    return p;
  }
  const r = await api("PUT", `/documents/${x.id}/folders`, { folders });
  if (r) x.folders = r.folders;
  return r;
}

async function savePaper(id, changes) {
  const p = await api("PATCH", `/papers/${id}`, changes);
  if (!p) return null;
  replacePaper(p);
  // (A renewal date makes, moves or ends its reminder task.)
  if ("renews_on" in changes || "remind_days" in changes || "title" in changes || "deleted" in changes) await refresh();
  return p;
}

async function paperChanged(e) {
  const t = e.target, id = Number($("#paper-dialog").dataset.paper);
  if (t.matches(".pp-add-files")) {
    const files = [...t.files];
    t.value = "";
    const data = await uploadTo("paper", id, files);
    if (data) { replacePaper(data); openPaper(id); }
    return;
  }
  const f = t.dataset.f;
  if (!f) return;
  const value = f === "tags" ? t.value.split(",").map((x) => x.trim()).filter(Boolean)
    : f === "remind_days" ? Number(t.value) || 0 : t.value || (["doc_date", "renews_on", "keep_until"].includes(f) ? null : "");
  if (await savePaper(id, { [f]: value }) && !["title", "notes_text", "from_whom", "tags", "citation"].includes(f)) openPaper(id);
}

async function paperClicked(e) {
  const b = e.target.closest("button"), id = Number($("#paper-dialog").dataset.paper), p = paperById(id);
  if (!p) return;
  const tile = e.target.closest(".pp-file");
  // (A file: the document, in its own window, at that file; in one already, here.)
  if (tile && !b) return DOC_WINDOW ? openViewer(p.attachments, Number(tile.dataset.file)) : openDocument(id, Number(tile.dataset.file));
  if (!b) return;
  if (b.classList.contains("pp-file-native")) {
    const f = p.attachments.find((x) => x.id === Number(b.closest(".pp-file").dataset.file));
    return f && openInPdfViewer(f);
  }
  if (b.classList.contains("pp-file-del")) {
    if (await deleteAttachment(p, Number(b.closest(".pp-file").dataset.file))) {
      p.attachments = p.attachments.filter((f) => f.id !== Number(b.closest(".pp-file").dataset.file));
      openPaper(id);
    }
    return;
  }
  if (b.classList.contains("pp-scan")) {
    const pages = await scanPages();
    if (pages?.length && await sendScan(id, pages)) openPaper(id);
    return;
  }
  if (b.classList.contains("pp-star")) { if (await starPaper(p, !p.starred)) openPaper(id); return; }
  if (b.classList.contains("cb-file-in")) { if (await fileIn(p, "paper")) openPaper(id); return; }
  if (b.classList.contains("cb-new-note")) return noteInMain((w) => w.newNoteAbout(id));
  if (b.classList.contains("cb-open-note")) return noteInMain((w) => w.openNoteById(Number(b.dataset.note)));
  if (b.classList.contains("cb-link-note")) {
    const have = new Set(notesOn(id).map((n) => n.id));
    const nid = await pickFrom(`A note about “${p.title || "it"}”`, "Find a note", S.data.notes.filter((n) => !have.has(n.id) && !n.deleted_at)
      .map((n) => ({ id: n.id, title: noteLabel(n), sub: n.journal_id ? journalById(n.journal_id)?.name || "Journal" : "" })));
    const n = nid && noteById(nid);
    if (n && await api("PATCH", `/notes/${n.id}`, { papers: [...notePaperIds(n), id] })) { await refresh(); openPaper(id); }
    return;
  }
  if (b.classList.contains("cb-new-task")) { if (await newTaskForPaper(p)) openPaper(id); return; }
  if (b.classList.contains("cb-link-task")) { if (await linkPaperToTask(p)) openPaper(id); return; }
  if (b.classList.contains("cb-untask")) { if (await setPaperTasks(p, paperTaskIds(p).filter((t) => t !== Number(b.dataset.task)))) openPaper(id); return; }
  if (b.classList.contains("cb-open-task")) { $("#paper-dialog").close(); return openRefFromDoc(b.dataset.task); }
  const related = (p.related || []).filter((r) => r.kind === "item").map((r) => r.id);
  if (b.classList.contains("cb-relate")) {
    const thing = await pickFrom("Related to which thing?", "Find a thing (dishwasher, ladder …)", (S.data.items || []).filter((i) => !related.includes(i.id))
      .map((i) => ({ id: i.id, title: i.brand ? `${i.brand} ${i.name}` : i.name, sub: [inventoryById(i.inventory_id)?.name, placePath(i.location_id)].filter(Boolean).join(" · ") })));
    if (thing && await savePaper(id, { items: [...related, thing] })) { await refresh(); openPaper(id); }
    return;
  }
  if (b.classList.contains("cb-unrelate")) {
    if (await savePaper(id, { items: related.filter((x) => x !== Number(b.dataset.item)) })) { await refresh(); openPaper(id); }
    return;
  }
  if (b.classList.contains("cb-open-item")) {
    if (!itemById(Number(b.dataset.item))) return toast("That thing is in an inventory you don't see.");
    $("#paper-dialog").close();
    return openItem(Number(b.dataset.item));
  }
  if (b.classList.contains("cb-unfile")) {
    if (await setFolders(p, "paper", p.folders.filter((f) => f !== Number(b.dataset.folder)))) openPaper(id);
    return;
  }
  if (b.classList.contains("pp-delete")) {
    await savePaper(id, { deleted: true });
    $("#paper-dialog").close();
    toast("Moved to trash.", async () => { await api("PATCH", `/papers/${id}`, { deleted: false }); await refresh(); });
  }
}

// Chooses one of choices ([{id, title, sub}]) by searching (title and sub, plural-blind):
// resolves to its id, or null.
function pickFrom(title, placeholder, choices) {
  return new Promise((done) => {
    const dlg = document.createElement("dialog");
    dlg.className = "place-picker";
    let result = null;
    dlg.innerHTML = `<form method="dialog" class="dlg-head"><h2>${h(title)}</h2><button class="icon" aria-label="Close">✕</button></form>
      <input class="pp-find" placeholder="${h(placeholder)}" aria-label="${h(placeholder)}" autocomplete="off">
      <ul class="plain pp-list"></ul>`;
    document.body.append(dlg);
    const draw = (q) => {
      const words = fold(q).split(/\s+/).filter(Boolean);
      const found = choices.filter((c) => words.every((w) => textHas(fold(`${c.title} ${c.sub || ""}`), w)))
        .sort((a, b) => natural(a.title, b.title)).slice(0, 30);
      $(".pp-list", dlg).innerHTML = found.map((c) => `<li><button type="button" class="pp-place" data-id="${c.id}"><b>${h(c.title)}</b>${
        c.sub ? ` <span class="muted small">${h(c.sub)}</span>` : ""}</button></li>`).join("") || '<li class="muted">Nothing is called that.</li>';
    };
    draw("");
    dlg.addEventListener("input", (e) => draw(e.target.value));
    dlg.addEventListener("click", (e) => {
      const b = e.target.closest(".pp-place");
      if (b) { result = Number(b.dataset.id); dlg.close(); }
    });
    dlg.addEventListener("close", () => { dlg.remove(); done(result); });
    dlg.showModal();
    $(".pp-find", dlg).focus();
  });
}

// From an inventory thing's details: a paper about it (its manual, warranty, receipt).
async function linkPaperTo(itemId) {
  const p = await pickFrom("Which paper is about it?", "Find a paper (manual, warranty …)", (S.data.papers || [])
    .filter((x) => !(x.related || []).some((r) => r.id === itemId))
    .map((x) => ({ id: x.id, title: x.title || "Untitled", sub: [x.from_whom, ...x.folders.map(folderPath)].filter(Boolean).join(" · ") })));
  if (!p) return false;
  const paper = paperById(p), items = (paper.related || []).filter((r) => r.kind === "item").map((r) => r.id);
  if (!await api("PATCH", `/papers/${p}`, { items: [...items, itemId] })) return false;
  await refresh();
  return true;
}

// ---- adding papers: files, or pages scanned ----

// New documents, in the folder that's open: each a list of files, titled from its first file's
// name. Resolves to the last made (or null).
async function addDocuments(groups, folder = CB.folder) {
  let last = null;
  for (const files of groups) {
    const p = await newPaper(files[0].name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " "), folder);
    if (!p) break;
    const data = await uploadTo("paper", p.id, files);
    last = data ? (replacePaper(data), data) : p;
  }
  return last;
}

async function newPaper(title, folder = CB.folder) {
  const p = await api("POST", "/papers", { title, folders: folder ? [folder] : [] });
  if (p) replacePaper(p);
  return p;
}

async function sendScan(id, pages) {
  const form = new FormData();
  pages.forEach((blob, i) => form.append("page", blob, `page-${i + 1}.jpg`));
  toast(`Saving ${pages.length} page${pages.length > 1 ? "s" : ""} as a PDF…`);
  const res = await fetch(`${BASE}/api/papers/${id}/scan`, { method: "POST", body: form, headers: { "X-Requested-With": "entropicide" } }).catch(() => null);
  if (!res?.ok) { toast((await res?.json().catch(() => null))?.error || "Couldn't save the scan (are you online?)."); return null; }
  const p = await res.json();
  replacePaper(p);
  toast("Scanned.");
  return p;
}

// Photographs pages, one after another: resolves to their JPEGs (in order), or null if cancelled.
function scanPages() {
  return new Promise((done) => {
    const dlg = document.createElement("dialog");
    dlg.className = "iv-scanner iv-photo cb-scanner";
    const pages = [];
    let stream = null, result = null;
    dlg.innerHTML = `<div class="draw-head"><b>Scan pages</b><span class="iv-scan-said muted">Opening the camera…</span>
      <span class="draw-end"><button type="button" class="sc-cancel">Cancel</button> <button type="button" class="primary sc-done" disabled>Done</button></span></div>
      <video playsinline muted></video>
      <div class="sc-strip"></div>
      <div class="ph-buttons"><label class="ph-gallery">From gallery<input type="file" accept="image/*" multiple hidden></label>
        <button type="button" class="primary ph-take" disabled>📷 Take page</button></div>`;
    document.body.append(dlg);
    const video = $("video", dlg);
    const draw = () => {
      $(".sc-strip", dlg).innerHTML = pages.map((p, i) => `<span class="sc-page" data-i="${i}"><img src="${p.url}" alt="Page ${i + 1}">
        <span class="sc-n">${i + 1}</span><button type="button" class="sc-left" aria-label="Earlier">‹</button><button type="button" class="sc-del" aria-label="Remove">✕</button></span>`).join("");
      $(".sc-done", dlg).disabled = !pages.length;
      $(".sc-done", dlg).textContent = pages.length ? `Done · ${pages.length} page${pages.length > 1 ? "s" : ""}` : "Done";
    };
    // (A page as a JPEG, at most 2000 pixels across: sharp enough to read, quick to send.)
    const fromSource = (source, w, hgt) => new Promise((ok) => {
      const scale = Math.min(1, 2000 / Math.max(w, hgt));
      const c = Object.assign(document.createElement("canvas"), { width: Math.round(w * scale), height: Math.round(hgt * scale) });
      c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
      c.toBlob((blob) => ok(blob), "image/jpeg", 0.85);
    });
    const add = (blob) => { if (blob) { pages.push({ blob, url: URL.createObjectURL(blob) }); draw(); } };
    const finish = (value) => { result = value; if (dlg.open) dlg.close(); };
    dlg.addEventListener("close", () => {
      stream?.getTracks().forEach((t) => t.stop());
      dlg.remove();
      done(result);
    });
    dlg.addEventListener("click", async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const at = Number(b.closest(".sc-page")?.dataset.i);
      if (b.matches(".sc-cancel")) finish(null);
      else if (b.matches(".sc-done")) finish(pages.map((p) => p.blob));
      else if (b.matches(".ph-take")) add(await fromSource(video, video.videoWidth, video.videoHeight));
      else if (b.matches(".sc-del")) { pages.splice(at, 1); draw(); }
      else if (b.matches(".sc-left") && at > 0) { [pages[at - 1], pages[at]] = [pages[at], pages[at - 1]]; draw(); }
    });
    $("input[type=file]", dlg).addEventListener("change", async (e) => {
      for (const file of e.target.files) {
        const img = await createImageBitmap(file).catch(() => null);
        if (img) add(await fromSource(img, img.width, img.height));
      }
      e.target.value = "";
    });
    dlg.showModal();
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 2560 } }, audio: false })
      .then(async (cam) => {
        stream = cam;
        if (!dlg.isConnected) return cam.getTracks().forEach((t) => t.stop());
        video.srcObject = cam;
        await video.play();
        $(".iv-scan-said", dlg).textContent = "Hold each page flat, in good light.";
        $(".ph-take", dlg).disabled = false;
      })
      .catch(() => { $(".iv-scan-said", dlg).textContent = "No camera here: choose the pages' pictures from the gallery."; });
  });
}

// ---- folders, all of them: renaming, moving, sharing, deleting ----

function openFolders() {
  const dlg = $("#dialog");
  const draw = () => {
    const rows = [];
    const walk = (parent, depth) => {
      for (const f of folderKids(parent)) {
        rows.push([f, depth]);
        walk(f.id, depth + 1);
      }
    };
    walk(null, 0);  // (folderKids: the ones shared inside a folder you don't see are at the top)
    const filed = (id) => [...(S.data.papers || []), ...(S.data.notes || [])].filter((x) => x.folders?.includes(id)).length;
    dlg.innerHTML = `<form method="dialog" class="dlg-head"><h2>Folders</h2><button class="icon" aria-label="Close">✕</button></form>
      <p class="muted small">Folders can hold folders, as deep as you like. Sharing a folder with a group shares the folders
        in it and what's filed in them. Deleting a folder doesn't delete what's filed there.</p>
      <ul class="plain iv-place-list">${rows.map(([f, depth]) => {
        const shareable = canShareFolder(f), change = canChangeFolder(f);
        return `<li data-cbf="${f.id}" style="--depth: ${depth}">
          <span class="pl-branch" aria-hidden="true">${depth ? "└" : "🗂"}</span>
          <input class="cf-name" value="${h(f.name)}" aria-label="Name"${change ? "" : " disabled"}>
          <span class="muted small">${filed(f.id) || ""}</span>
          ${shareable ? `<select class="cf-share" aria-label="Shared with">${options([["", "Only me"], ...myGroups().filter((g) => g.role !== "viewer" || g.id === f.group_id)
            .map((g) => [g.id, `👥 ${g.name}`])], f.group_id ?? "")}</select>` : f.group_id ? `<span class="muted small">👥 ${h(groupById(f.group_id)?.name || "Shared")}</span>` : ""}
          ${change ? '<button type="button" class="link cf-move">Move…</button> <button type="button" class="link danger cf-del">Delete</button>' : ""}</li>`;
      }).join("") || '<li class="muted">No folders yet.</li>'}</ul>
      <form class="inline cf-add"><input name="name" placeholder="A new folder at the top (Taxes, House, Car)" required><button>Add</button></form>`;
  };
  draw();
  dlg.onsubmit = async (e) => {
    if (!e.target.matches(".cf-add")) return;
    e.preventDefault();
    const f = await api("POST", "/cabinet/folders", { name: e.target.elements.name.value.trim() });
    if (f) { S.data.cabinet_folders.push(f); draw(); }
  };
  dlg.onchange = async (e) => {
    const li = e.target.closest("[data-cbf]");
    if (!li) return;
    const id = Number(li.dataset.cbf);
    const changes = e.target.matches(".cf-name") ? { name: e.target.value } : { group_id: e.target.value ? Number(e.target.value) : null };
    if (await api("PATCH", `/cabinet/folders/${id}`, changes)) await refresh();
    draw();
  };
  dlg.onclick = async (e) => {
    const b = e.target.closest(".cf-del, .cf-move");
    if (!b) return;
    const f = folderById(Number(b.closest("[data-cbf]").dataset.cbf));
    if (b.matches(".cf-move")) await moveFolder(f); else await deleteFolder(f);
    // (Picking a place opens a dialog of its own; this one is still open beneath it.)
    draw();
  };
  dlg.addEventListener("close", () => { dlg.onsubmit = dlg.onchange = dlg.onclick = null; renderList(); }, { once: true });
  if (!dlg.open) dlg.showModal();
}

// A note's (or journal entry's) filing, from its menu: where it's filed, + File in….
function openNoteFiling(n) {
  const dlg = $("#dialog");
  const draw = () => {
    dlg.innerHTML = `<form method="dialog" class="dlg-head"><h2>File “${h(noteLabel(n))}”</h2><button class="icon" aria-label="Close">✕</button></form>
      <p class="muted small">A link to it, in Documents: it stays where it is, too. Filing it in a shared folder doesn't share it.</p>
      ${filingHtml(n)}`;
  };
  draw();
  dlg.onclick = async (e) => {
    const b = e.target.closest("button");
    if (b?.classList.contains("cb-file-in")) { if (await fileIn(n, "note")) draw(); }
    else if (b?.classList.contains("cb-unfile")) { if (await setFolders(n, "note", n.folders.filter((f) => f !== Number(b.dataset.folder)))) draw(); }
  };
  dlg.addEventListener("close", () => { dlg.onclick = null; renderList(); }, { once: true });
  if (!dlg.open) dlg.showModal();
}

// ---- the page's events ----

function bindCabinet() {
  const list = $("#list");
  // A task's or project's row links to its documents and files: they open those, not the row.
  list.addEventListener("click", (e) => {
    const b = e.target.closest(".row-doc, .row-files");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    if (b.dataset.paper) return openDocument(Number(b.dataset.paper));
    const x = taskById(Number(b.dataset.files)) || projectById(Number(b.dataset.files));
    if (x?.attachments?.length) openViewer(x.attachments, x.attachments[0].id);
  }, true);
  // A folder's or document's menu: right-click, or press and hold (iOS has no contextmenu).
  let press = null, held = false;
  list.addEventListener("contextmenu", (e) => {
    const row = S.view === "cabinet" && e.target.closest(".cb-row");
    if (row && openCabinetMenu(row, e.clientX, e.clientY)) e.preventDefault();
  });
  const cancel = () => { if (press) clearTimeout(press.timer); press = null; };
  list.addEventListener("touchstart", (e) => {
    const row = S.view === "cabinet" && e.target.closest(".cb-row");
    if (!row || e.touches.length > 1) return cancel();
    const { clientX: x, clientY: y } = e.touches[0];
    press = { x, y };
    press.timer = setTimeout(() => { if (openCabinetMenu(row, x, y)) { held = true; navigator.vibrate?.(10); } }, 500);
  }, { passive: true });
  list.addEventListener("touchmove", (e) => {
    const t = e.touches[0];
    if (press && Math.hypot(t.clientX - press.x, t.clientY - press.y) > 10) cancel();
  }, { passive: true });
  list.addEventListener("touchend", (e) => {
    // (No tap after a hold: and if the browser makes none, the next real tap still counts.)
    if (held) { e.preventDefault(); setTimeout(() => { held = false; }, 400); }
    cancel();
  });
  list.addEventListener("touchcancel", cancel);

  // Drag and drop: a document or folder onto a folder (its row, a button on the folder line, or
  // the ↑ row) moves it there; a document held with Ctrl is filed there too, staying where it
  // is. Files from the computer dropped in are new documents, each its own, in that folder.
  let dragging = null;  // {kind: "folder" | "paper" | "note", id}
  const clearDrop = () => document.querySelectorAll(".cb-drop").forEach((x) => x.classList.remove("cb-drop"));
  const endDrag = () => {
    dragging = null;
    clearDrop();
    document.querySelectorAll(".cb-row.dragging").forEach((x) => x.classList.remove("dragging"));
  };
  // Where it would land: {el, folder} (folder null: the top), or null if it can't go there.
  const dropAt = (e) => {
    if (S.view !== "cabinet") return null;
    const el = e.target.closest(".cb-folder-row, .cb-up-row, .cb-folder-line .pr-btn");
    if (!el) return null;
    const folder = el.dataset.cbfolder ? Number(el.dataset.cbfolder) : el.dataset.place ? Number(el.dataset.place) : Number(el.dataset.cbup) || null;
    if (folder && !canChangeFolder(folderById(folder) || {})) return null;
    if (dragging?.kind === "folder") {
      const f = folderById(dragging.id);
      if (folder && folderTree(dragging.id).has(folder)) return null;  // (into itself)
      if ((f.parent_id ?? null) === folder) return null;
    } else if (dragging?.many) {
      if (!folder && !CB.folder) return null;
    } else if (dragging) {
      const x = dragging.kind === "paper" ? paperById(dragging.id) : noteById(dragging.id);
      if (folder ? x.folders.includes(folder) : !x.folders.length) return null;
    } else if (!folder) return null;  // (files from the computer: into a folder)
    return { el, folder };
  };
  list.addEventListener("dragstart", (e) => {
    const row = S.view === "cabinet" && e.target.closest(".cb-row[draggable]");
    if (!row) return;
    dragging = row.dataset.cbfolder ? { kind: "folder", id: Number(row.dataset.cbfolder) }
      : row.dataset.paper ? { kind: "paper", id: Number(row.dataset.paper) } : { kind: "note", id: Number(row.dataset.cbnote) };
    // (A picked document drags all the picked ones.)
    if (dragging.kind !== "folder" && CB.sel.has(rowKey(row)) && CB.sel.size > 1) {
      dragging.many = pickedDocs();
      list.querySelectorAll(".cb-row.picked").forEach((r) => r.classList.add("dragging"));
    }
    e.dataTransfer.effectAllowed = "copyMove";
    e.dataTransfer.setData("text/plain", row.querySelector(".cb-open")?.textContent.trim() || "");
    row.classList.add("dragging");
  });
  list.addEventListener("dragover", (e) => {
    const files = !dragging && e.dataTransfer.types.includes("Files");
    if (!dragging && !files) return;
    clearDrop();
    const spot = dropAt(e);
    if (spot) {
      e.preventDefault();
      spot.el.classList.add("cb-drop");
      e.dataTransfer.dropEffect = files || (e.ctrlKey && dragging.kind !== "folder") ? "copy" : "move";
    } else if (files && S.view === "cabinet") {
      e.preventDefault();  // (anywhere else on the page: into the open folder)
      e.dataTransfer.dropEffect = "copy";
    }
  });
  list.addEventListener("dragleave", (e) => { if (!list.contains(e.relatedTarget)) clearDrop(); });
  list.addEventListener("drop", async (e) => {
    if (S.view !== "cabinet") return;
    const spot = dropAt(e), was = dragging, also = e.ctrlKey;
    endDrag();
    if (!was) {
      const files = [...(e.dataTransfer.files || [])];
      if (!files.length) return;
      e.preventDefault();
      const p = await addDocuments(files.map((f) => [f]), spot ? spot.folder : CB.folder);
      renderList();
      if (p && files.length === 1) openPaper(p.id);
      return;
    }
    if (!spot) return;
    e.preventDefault();
    if (was.kind === "folder") {
      if (await api("PATCH", `/cabinet/folders/${was.id}`, { parent_id: spot.folder })) await refresh();
      return;
    }
    if (was.many) {
      const msg = await moveDocs(was.many, spot.folder, also);
      CB.sel.clear();
      renderList();
      return toast(msg);
    }
    const x = was.kind === "paper" ? paperById(was.id) : noteById(was.id);
    const kind = was.kind === "paper" ? "paper" : "note";
    // (Moved: out of the open folder, or out of its only one; at the top, filed nowhere yet.)
    const here = CB.folder && x.folders.includes(CB.folder) ? CB.folder : x.folders.length === 1 ? x.folders[0] : null;
    const folders = spot.folder === null ? x.folders.filter((f) => f !== here)
      : [...new Set([...(also ? x.folders : x.folders.filter((f) => f !== here)), spot.folder])];
    if (await setFolders(x, kind, folders)) {
      renderList();
      toast(spot.folder ? `${also ? "Also filed" : "Moved"} in “${folderById(spot.folder).name}”.` : `Taken out of “${folderById(here)?.name}”.`);
    }
  });
  document.addEventListener("dragend", endDrag);
  document.addEventListener("keydown", (e) => {
    // Ctrl-A (⌘A): every document shown, unless typing.
    if (e.key.toLowerCase() === "a" && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && S.view === "cabinet"
        && !e.target.closest("input, textarea, select, [contenteditable]") && !document.querySelector("dialog[open]")) {
      e.preventDefault();
      for (const en of cabinetEntries()) CB.sel.add(en.kind === "paper" ? `paper:${en.x.id}` : `note:${en.x.id}`);
      return renderList();
    }
    if (e.key === "Escape" && S.view === "cabinet" && (CB.sel.size || CB.selecting) && !document.querySelector("dialog[open]") && $("#ctx").hidden) clearPickedDocs();
  });
  list.addEventListener("click", async (e) => {
    // (The Trash's papers.)
    const trashed = e.target.closest("[data-trash-paper]");
    const b = e.target.closest("button");
    if (trashed && b) {
      const id = Number(trashed.dataset.trashPaper);
      if (b.classList.contains("restore-paper")) await api("PATCH", `/papers/${id}`, { deleted: false });
      else if (b.classList.contains("purge-paper")) {
        if (!confirm("Delete this document, and its files, forever? It can't be undone.")) return;
        await api("DELETE", `/documents/${id}`);
      }
      return refresh();
    }
    if (S.view !== "cabinet") return;
    if (held) { held = false; e.preventDefault(); return; }  // (the click that ends a press and hold)
    const row = e.target.closest(".cb-row");
    if (b?.classList.contains("cb-star")) {
      const p = paperById(Number(b.closest("[data-paper]").dataset.paper));
      if (p && await starPaper(p, !p.starred)) renderList();
      return;
    }
    // Picking: Ctrl (⌘) or Shift with a click, or any tap while selecting.
    if (row && (row.dataset.paper || row.dataset.cbnote) && (e.ctrlKey || e.metaKey || e.shiftKey || CB.selecting)) {
      e.preventDefault();
      return pickRow(row, e.shiftKey);
    }
    if (row && CB.sel.size) { CB.sel.clear(); CB.anchor = null; }  // (a plain click lets go of them)
    const hit = row && (e.target.closest(".cb-open") || e.target.closest(".cb-thumb"));
    if (hit && row.dataset.cbup !== undefined) return openFolder(Number(row.dataset.cbup) || null);
    if (hit && row.dataset.cbfolder) return openFolder(Number(row.dataset.cbfolder));
    // (The picture is the document itself: its files, in the viewer.)
    const files = row?.dataset.paper && e.target.closest(".cb-thumb") && paperById(Number(row.dataset.paper))?.attachments;
    if (files?.length) return openDocument(Number(row.dataset.paper));
    if (hit) {
      return row.dataset.paper ? openPaper(Number(row.dataset.paper)) : openNoteById(Number(row.dataset.cbnote));
    }
    if (!b) return;
    if (b.dataset.cbFilter !== undefined) { CB.filter = b.dataset.cbFilter; return renderList(); }
    if (b.classList.contains("cb-sel-clear")) return clearPickedDocs();
    if (b.classList.contains("cb-sel-all")) { for (const en of cabinetEntries()) CB.sel.add(entryKey(en)); return renderList(); }
    if (b.classList.contains("cb-sel-actions")) {
      const r = b.getBoundingClientRect();
      if (CB.sel.size === 1) {
        const d = pickedDocs()[0];
        Object.assign(menu, { ids: [], project: null, note: null, other: ".cb-selbar", x: r.left, y: r.bottom, openedAt: Date.now() });
        return showItems(docMenuItems(d));
      }
      Object.assign(menu, { ids: [], project: null, note: null, other: ".cb-selbar", x: r.left, y: r.bottom, openedAt: Date.now() });
      return showItems(pickedMenuItems());
    }
    if (b.classList.contains("cb-folders")) return openFolders();
    if (b.classList.contains("cb-new-folder")) return newCabinetFolder(CB.folder);
    if (b.classList.contains("cb-scan")) {
      const pages = await scanPages();
      if (!pages?.length) return;
      const p = await newPaper(`Scan ${new Date().toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}`);
      if (p && await sendScan(p.id, pages)) { renderList(); openPaper(p.id); }
    }
  });
  list.addEventListener("change", async (e) => {
    if (S.view !== "cabinet") return;
    const t = e.target;
    if (t.matches(".cb-folder-value")) {
      CB.folder = Number(t.value) || null;
      save("cabinetFolder", CB.folder ? String(CB.folder) : "");
      return renderList();
    }
    if (t.matches(".cb-files") && t.files.length) {
      const files = [...t.files];
      t.value = "";
      // (Captured PDFs are a document each; files added together are one document's.)
      const p = await addDocuments(t.closest(".cb-capture") ? files.map((f) => [f]) : [files]);
      renderList();
      if (p) openPaper(p.id);
    }
  });
}
document.addEventListener("DOMContentLoaded", bindCabinet);
