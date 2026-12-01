"use strict";

// ---- the file cabinet ------------------------------------------------------------
// Papers kept (a policy, a tax return, a manual: a document of kind "paper", with its files),
// filed in drawers and folders. A paper can be filed in more than one folder, as a file can have
// several hard links: one paper, linked from each (S.data.papers[].folders). Notes and journal
// entries can be filed beside them, as links too (they keep their homes). A paper filed nowhere
// is Unfiled. The folder line at the top is inventory.js's one-line picker, from folderSource.
// Sharing is by drawer (app.py). Loads after inventory.js and uses its globals (and app.js's).

const CB = {
  folder: Number(load("cabinetFolder", "")) || null,  // the folder shown (and what's in its folders), or null: all
  filter: "",                                          // "" | renew | shred | unfiled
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

// The drawers and folders, for the one-line picker (inventory.js placeRows).
function folderSource() {
  return {
    key: "cabinet", nodes: S.data.cabinet_folders || [], byId: folderById, path: folderPath, top: "Drawer", topText: (n) => n, inLabel: "Folder",
    none: "Every drawer", scan: false, remember: null, empty: "No drawers yet: + makes one (Taxes, House, Car, Medical …).",
    addTitle: (chosen) => (chosen ? "A new folder inside this one" : "A new drawer"),
    addPrompt: (where) => (where ? `A new folder inside “${where}” (e.g. 2026, Insurance, Honda)` : "A new drawer (e.g. Taxes, House, Car, Medical)"),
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
  const papers = (S.data.papers || []).map((p) => ({ kind: "paper", x: p, title: p.title || "Untitled", date: p.doc_date || p.created_at?.slice(0, 10) || "" }));
  const notes = (S.data.notes || []).filter((n) => n.folders?.length && !n.deleted_at)
    .map((n) => ({ kind: n.journal_id ? "entry" : "note", x: n, title: noteLabel(n), date: n.entry_date || n.created_at?.slice(0, 10) || "" }));
  let out = [...papers, ...notes];
  if (CB.folder && folderById(CB.folder)) {
    const inside = folderTree(CB.folder);
    out = out.filter((e) => e.x.folders.some((f) => inside.has(f)));
  }
  if (CB.filter === "renew") out = out.filter((e) => e.kind === "paper" && renewsSoon(e.x));
  if (CB.filter === "shred") out = out.filter((e) => e.kind === "paper" && canShred(e.x));
  if (CB.filter === "unfiled") out = out.filter((e) => e.kind === "paper" && !e.x.folders.length);
  const q = fold(S.search.trim());
  if (q) {
    const words = q.split(/\s+/).filter(Boolean);
    out = out.filter((e) => {
      const hay = fold([e.title, e.x.from_whom, textOf(e.x.notes || e.x.body || ""), ...(e.x.tags || []),
        ...e.x.folders.map(folderPath), ...(e.x.attachments || []).map((f) => f.name)].join(" "));
      return words.every((w) => textHas(hay, w));
    });
  }
  return out.sort((a, b) => (b.date || "").localeCompare(a.date || "") || natural(a.title, b.title));
}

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
  return `<div class="cb-row" data-${e.kind === "paper" ? "paper" : "cbnote"}="${x.id}">
    ${pic ? `<img class="iv-thumb cb-thumb" src="${h(fileUrl(pic))}" alt="" loading="lazy">` : `<span class="iv-thumb cb-thumb cb-icon">${icon}</span>`}
    <div class="row-body"><button type="button" class="link cb-open">${h(e.title)}</button>${meta ? `<div class="meta">${meta}</div>` : ""}</div>
  </div>`;
}

function renderCabinet(el) {
  if (CB.folder && !folderById(CB.folder)) CB.folder = null;
  const papers = S.data.papers || [];
  const counts = { renew: papers.filter(renewsSoon).length, shred: papers.filter(canShred).length, unfiled: papers.filter((p) => !p.folders.length).length };
  const shown = cabinetEntries();
  let html = `<div class="iv-actions">
    <label class="primary cb-add-files" title="Choose files (PDFs, photos, scans): a new document">＋ Add a document<input type="file" multiple hidden class="cb-files"></label>
    <button type="button" class="cb-scan" title="Photograph its pages: they're saved as one PDF">📷 Scan</button>
    <label class="cb-capture" title="A PDF from another app (a scanner app, Files, Drive) or this computer: a new document">📄 Capture PDF<input type="file" accept="application/pdf,.pdf" multiple hidden class="cb-files"></label>
    <span class="iv-actions-end"><button type="button" class="link cb-folders">Folders…</button></span>
  </div>
  <div class="iv-filters">
    ${[["", `All · ${papers.length}`], ["renew", `Renewing soon · ${counts.renew}`], ["shred", `Can be shredded · ${counts.shred}`], ["unfiled", `Unfiled · ${counts.unfiled}`]]
      .filter(([f, , n]) => !f || f === CB.filter || (f === "renew" ? counts.renew : f === "shred" ? counts.shred : counts.unfiled))
      .map(([f, label]) => `<button type="button" class="cat-chip${CB.filter === f ? " on" : ""}" data-cb-filter="${f}">${label}</button>`).join("")}
  </div>
  <div class="cb-folder-line">${placeField(folderSource(), CB.folder, 'class="cb-folder-value"', { none: true, add: true, remember: false })}</div>`;
  if (!shown.length) {
    html += papers.length || (S.data.notes || []).some((n) => n.folders?.length)
      ? '<p class="empty">Nothing here matches.</p>'
      : `<p class="empty">Documents keeps papers worth keeping: tax returns, insurance policies, warranties, manuals,
        medical records. Make a drawer or two above (+), then <b>＋ Add a document</b> (its PDFs or photos), <b>📷 Scan</b> one,
        or <b>📄 Capture PDF</b> from a scanner app. A document can be filed in more than one folder, and notes and journal
        entries can be filed beside them.</p>`;
  } else {
    html += shown.map(cabinetRow).join("");
  }
  el.innerHTML = html;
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
      <button class="icon" aria-label="Close">✕</button></form>
    <div class="pp-files">${files.map((f) => `<span class="pp-file" data-file="${f.id}">
        ${IMAGE_TYPES.includes(f.mime) && f.mime !== "image/svg+xml" ? `<img src="${h(fileUrl(f))}" alt="">` : `<span class="pp-file-icon">${f.mime === "application/pdf" ? "📄" : "📎"}</span>`}
        <span class="pp-file-name" title="${h(f.name)}">${h(f.name)}</span>
        <button type="button" class="icon pp-file-del" title="Remove this file" aria-label="Remove ${h(f.name)}">✕</button></span>`).join("")
      || '<span class="muted small">No files yet.</span>'}</div>
    <p class="pp-add"><label class="link">+ Add files<input type="file" multiple hidden class="pp-add-files"></label>
      <label class="link" title="A PDF from another app (a scanner app, Files, Drive) or this computer">📄 Capture PDF<input type="file" accept="application/pdf,.pdf" multiple hidden class="pp-add-files"></label>
      <button type="button" class="link pp-scan">📷 Scan pages</button></p>
    <div class="two">
      <label>Date on it <input type="date" data-f="doc_date" value="${h(p.doc_date || "")}"></label>
      <label>From <input data-f="from_whom" value="${h(p.from_whom)}" list="pp-froms" placeholder="State Farm, IRS, Dr. Lee"></label>
    </div>
    <datalist id="pp-froms">${froms.map((x) => `<option value="${h(x)}">`).join("")}</datalist>
    ${filingHtml(p)}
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
    <label>Tags <input data-f="tags" value="${h((p.tags || []).join(", "))}" placeholder="comma, separated"></label>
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
  if (await savePaper(id, { [f]: value }) && !["title", "notes_text", "from_whom", "tags"].includes(f)) openPaper(id);
}

async function paperClicked(e) {
  const b = e.target.closest("button"), id = Number($("#paper-dialog").dataset.paper), p = paperById(id);
  if (!p) return;
  const tile = e.target.closest(".pp-file");
  if (tile && !b) return openViewer(p.attachments, Number(tile.dataset.file));
  if (!b) return;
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
  if (b.classList.contains("cb-file-in")) { if (await fileIn(p, "paper")) openPaper(id); return; }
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
async function addDocuments(groups) {
  let last = null;
  for (const files of groups) {
    const p = await newPaper(files[0].name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " "));
    if (!p) break;
    const data = await uploadTo("paper", p.id, files);
    last = data ? (replacePaper(data), data) : p;
  }
  return last;
}

async function newPaper(title) {
  const p = await api("POST", "/papers", { title, folders: CB.folder ? [CB.folder] : [] });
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

// ---- folders: renaming, moving, sharing a drawer, deleting ----

function openFolders() {
  const dlg = $("#dialog");
  const draw = () => {
    const rows = [];
    const walk = (parent, depth) => {
      for (const f of (S.data.cabinet_folders || []).filter((x) => (x.parent_id ?? null) === parent).sort((a, b) => natural(a.name, b.name))) {
        rows.push([f, depth]);
        walk(f.id, depth + 1);
      }
    };
    walk(null, 0);
    const filed = (id) => [...(S.data.papers || []), ...(S.data.notes || [])].filter((x) => x.folders?.includes(id)).length;
    dlg.innerHTML = `<form method="dialog" class="dlg-head"><h2>Drawers and folders</h2><button class="icon" aria-label="Close">✕</button></form>
      <p class="muted small">A drawer (Taxes, House) holds folders, and folders can hold folders. Sharing a drawer with a group
        shares its folders and what's filed in them. Deleting a folder doesn't delete what's filed there.</p>
      <ul class="plain iv-place-list">${rows.map(([f, depth]) => {
        const shareable = !f.parent_id && f.user_id === S.data.user.id && (myGroups().length || f.group_id);
        return `<li data-cbf="${f.id}" style="--depth: ${depth}">
          <span class="pl-branch" aria-hidden="true">${depth ? "└" : "🗄"}</span>
          <input class="cf-name" value="${h(f.name)}" aria-label="Name">
          <span class="muted small">${filed(f.id) || ""}</span>
          ${shareable ? `<select class="cf-share" aria-label="Shared with">${options([["", "Only me"], ...myGroups().filter((g) => g.role !== "viewer" || g.id === f.group_id)
            .map((g) => [g.id, `👥 ${g.name}`])], f.group_id ?? "")}</select>` : f.group_id && !f.parent_id ? `<span class="muted small">👥 ${h(groupById(f.group_id)?.name || "Shared")}</span>` : ""}
          <button type="button" class="link danger cf-del">Delete</button></li>`;
      }).join("") || '<li class="muted">No drawers yet.</li>'}</ul>
      <form class="inline cf-add"><input name="name" placeholder="A new drawer (Taxes, House, Car)" required><button>Add</button></form>`;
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
    const b = e.target.closest(".cf-del");
    if (!b) return;
    const f = folderById(Number(b.closest("[data-cbf]").dataset.cbf));
    if (!confirm(`Delete “${folderPath(f.id)}”, and the folders in it? What's filed there stays (filed nowhere else, a document is Unfiled).`)) return;
    await api("DELETE", `/cabinet/folders/${f.id}`);
    await refresh();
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
      <p class="muted small">A link to it, in Documents: it stays where it is, too. Filing it in a shared drawer doesn't share it.</p>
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
    const row = e.target.closest(".cb-row");
    if (row && (e.target.closest(".cb-open") || e.target.closest(".cb-thumb"))) {
      return row.dataset.paper ? openPaper(Number(row.dataset.paper)) : openNoteById(Number(row.dataset.cbnote));
    }
    if (!b) return;
    if (b.dataset.cbFilter !== undefined) { CB.filter = b.dataset.cbFilter; return renderList(); }
    if (b.classList.contains("cb-folders")) return openFolders();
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
