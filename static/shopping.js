"use strict";

// ---- shopping --------------------------------------------------------------------
// The Shopping page: a shopping list (shared with a group as a whole, as a journal is), with
// what's running low in its inventories (worked out here from S.data.items: below its Keep at
// least) and what's been added to it (S.data.shopping_entries): a one-off ("gum drops"), or a
// product, with the inventory it goes into once bought. ⚡ Critical (a product's, or a
// one-off's) puts it in Focus too, and turns Shopping in the sidebar red. Ticking one off: what's
// low, or a product, asks how many came and counts them in; a one-off just goes.
// Loads after inventory.js and uses its globals (and app.js's).

const SH = {
  list: Number(load("shoppingList", "")) || null,
};

// (Set by the page's + New product…: what to do with it once Add a product has saved it.)
let shoppingAfterProduct = null;

const shoppingLists = () => S.data.shopping_lists || [];
const shoppingListById = (id) => shoppingLists().find((l) => l.id === id);
const currentShoppingList = () => shoppingListById(SH.list) || shoppingLists().find((l) => l.user_id === S.data.user.id) || shoppingLists()[0] || null;

// The list an inventory's low things show on: its own, if it's one this person sees, else
// their first.
function shoppingListFor(inv) {
  if (shoppingListById(inv.shopping_list)) return inv.shopping_list;
  return (shoppingLists().find((l) => l.user_id === S.data.user.id) || shoppingLists()[0])?.id ?? null;
}

// What's on a list (or, list null, every list): { key, kind: low|entry, name, … } rows.
function shoppingRows(listId = null) {
  const rows = [];
  for (const it of (S.data.items || []).filter(isLow)) {
    const inv = inventoryById(it.inventory_id);
    if (!inv || (listId !== null && shoppingListFor(inv) !== listId)) continue;
    const p = it.product_id && productById(it.product_id);
    // (Enough for its own minimum, and for what its places' own minimums can't get by moving.)
    const own = it.keep_at_least != null && it.quantity < it.keep_at_least ? (it.restock_to ?? it.keep_at_least) - it.quantity : 0;
    const auto = Math.max(own, placeBuy(it), 1), need = it.buy_quantity ?? auto;  // (or as many as chosen on the list)
    rows.push({ key: `low:${it.id}`, kind: "low", item: it, name: it.name, brand: it.brand, unit: it.unit,
      category: catsOf(it)[0] || "", image: pictureOf(it), critical: !!p?.critical, need, auto, inv, url: p?.url || it.url || "", tags: allTags(it) });
  }
  // Something to move between its places (Fresca: 4 to the upstairs fridge, from downstairs), to
  // fill a place's own minimum from what another has over its own.
  for (const it of S.data.items || []) {
    const inv = inventoryById(it.inventory_id);
    if (!inv || (listId !== null && shoppingListFor(inv) !== listId)) continue;
    for (const m of placeShortfall(it).moves) {
      rows.push({ key: `move:${it.id}:${m.from}:${m.to}`, kind: "move", item: it, move: m, name: it.name, brand: it.brand, unit: it.unit,
        category: "Move between places", image: pictureOf(it), critical: false, inv, url: "", tags: [], need: 0 });
    }
  }
  // A class (any brand of baking soda) low in an inventory: one row for it, never its brands.
  for (const { cls, inv: invId, total, stock } of lowClasses()) {
    const inv = inventoryById(invId);
    if (!inv || (listId !== null && shoppingListFor(inv) !== listId)) continue;
    const last = classLast(invId, cls);
    // (Any brand will do, but a shop link to one of them saves a search: the one last counted that has one.)
    const linked = classByLast(invId, cls).find((p) => p.url);
    rows.push({ key: `class:${invId}:${cls.id}`, kind: "class", cls, total, stock, name: cls.name, brand: "", unit: cls.unit,
      category: catsOf(cls)[0] || [...new Set(classItems(invId, cls).flatMap(catsOf))].sort(natural)[0] || "", image: last?.image || "", critical: !!cls.critical, inv, url: linked?.url || "", urlOf: linked ? fullName(linked) : "", tags: cls.tags || [],
      auto: Math.max((stock.restock_to ?? stock.keep_at_least) - total, 1),
      need: stock.buy_quantity ?? Math.max((stock.restock_to ?? stock.keep_at_least) - total, 1) });
  }
  for (const e of S.data.shopping_entries || []) {
    if (listId !== null && e.list_id !== listId) continue;
    const p = e.product;
    rows.push({ key: `entry:${e.id}`, kind: "entry", entry: e, name: p ? p.name : e.name, brand: p?.brand || "",
      unit: p?.unit || "", category: catsOf(p)[0] || "", image: p?.image || "", critical: !!(e.critical || p?.critical), url: p?.url || "",
      need: e.quantity, inv: e.inventory_id && inventoryById(e.inventory_id),
      tags: (e.product_id && productById(e.product_id)?.tags) || p?.tags || [] });
  }
  return rows;
}

// The product a row is of (what's low, or a product added), if there is one.
const shoppingProductId = (r) => (r.kind === "low" || r.kind === "move" ? r.item.product_id : r.kind === "class" ? null : r.entry.product_id) || null;

// A class's products, the one last counted (in or out) in an inventory first: likeliest
// to be the one bought again.
function classByLast(invId, cls) {
  const when = (p) => (S.data.items || []).filter((i) => i.product_id === p.id && i.inventory_id === invId).map((i) => i.updated_at || "").sort().pop() || "";
  return classMembers(cls).sort((a, b) => when(b).localeCompare(when(a)) || natural(fullName(a), fullName(b)));
}
const classLast = (invId, cls) => classByLast(invId, cls)[0] || null;

const shoppingCount = () => shoppingRows().length;
const shoppingCritical = () => shoppingRows().filter((r) => r.critical);

function shoppingRow(r) {
  const unit = shownUnit(r.unit);
  const meta = [
    r.kind === "low" ? `<span class="iv-low">${r.item.keep_at_least != null && r.item.quantity < r.item.keep_at_least
      ? `Low: ${fmtQty(r.item.quantity)} left, keep ${fmtQty(r.item.keep_at_least)}`
      : `Low in ${h(r.item.places.filter(lowAt).map((p) => placePath(p.location_id)).join(", "))}`}</span>` : "",
    r.kind === "move" ? `<span class="sh-move">Move ${fmtQty(r.move.n)} to <b>${h(placePath(r.move.to))}</b>, from ${h(placePath(r.move.from))}</span>` : "",
    r.kind === "class" ? `<span>🧺 any brand</span><span class="iv-low">Low: ${fmtQty(r.total)} left, keep ${fmtQty(r.stock.keep_at_least)}</span>` : "",

    r.inv ? `<span>for ${h(r.inv.name)}</span>` : r.kind === "entry" && !r.entry.product_id ? '<span class="muted">one-off</span>' : "",
    // (Its page at a shop, to order it or check the price there.)
    ...r.tags.map((t) => `<span class="tag">${h(t)}</span>`),
    r.url ? `<a class="sh-link" href="${h(r.url)}" target="_blank" rel="noopener noreferrer" title="${h(r.urlOf ? `${r.urlOf}: ${r.url}` : r.url)}">${h(hostOf(r.url) || "Its page")}${r.urlOf ? ` (${h(r.urlOf)})` : ""} ↗</a>` : "",
  ].filter(Boolean).join("");
  // The brand before the name, as on the inventory list.
  const named = `${r.brand ? `<span class="iv-brand">${h(r.brand)}</span> ` : ""}${h(r.name)}`;
  return `<div class="sh-row${r.critical ? " critical" : ""}" data-sh="${r.key}">
    <input type="checkbox" class="sh-tick" aria-label="${r.kind === "move" ? "Moved" : "Got it"}: ${h(r.name)}" title="${r.kind === "move" ? "Moved them" : "Got it"}">
    ${r.image ? `<img class="iv-thumb" src="${h(r.image)}" alt="" loading="lazy">` : '<span class="iv-thumb"></span>'}
    <div class="row-body">${r.kind === "class"
      ? `<button type="button" class="link sh-name sh-open-class" title="Open the class: its products, and how many to keep">${h(r.name)}</button>`
      : shoppingProductId(r)
      ? `<button type="button" class="link sh-name sh-open" title="Open the product">${named}</button>`
      : `<span class="sh-name">${named}</span>`}${meta ? `<div class="meta">${meta}</div>` : ""}</div>
    ${r.kind === "move" ? "" : `<button type="button" class="sh-crit${r.critical ? " on" : ""}" title="${r.critical ? "Critical: in Focus too (tap: not critical)" : "Make it critical: in Focus too"}"
      aria-pressed="${r.critical}" aria-label="Critical">⚡</button>`}
    ${r.kind === "move" ? "" : `<span class="sh-qty-ctl${r.auto !== undefined && r.need !== r.auto ? " chosen" : ""}"><button type="button" class="sh-less" aria-label="One fewer">−</button>
      <button type="button" class="link sh-qty" title="How many to get (tap to type it)${r.auto !== undefined ? `: ${fmtQty(r.auto)} keeps it at its minimum` : ""}">${fmtQty(r.need || 1)}${unit ? ` ${h(unit)}` : ""}</button>
      <button type="button" class="sh-more" aria-label="One more">+</button></span>`}
    ${r.kind === "entry" ? '<button type="button" class="icon sh-del" title="Take it off the list" aria-label="Take it off the list">✕</button>' : ""}
  </div>`;
}

function shoppingShareField(l) {
  if (!myGroups().length && !l.group_id) return "";
  if (l.user_id !== S.data.user.id) {
    return `<span class="muted small">👥 ${h(groupById(l.group_id)?.name || "Shared")} · ${h(personName(l.user_id))}'s</span>`;
  }
  return `<select class="sh-share" aria-label="Shared with" title="Who else sees it, and changes it">${options(
    [["", "Only me"], ...myGroups().filter((g) => g.role !== "viewer" || g.id === l.group_id).map((g) => [g.id, `👥 ${g.name}`])], l.group_id ?? "")}</select>`;
}

function renderShopping(el) {
  const l = currentShoppingList();
  if (!l) { el.innerHTML = '<p class="empty">Loading…</p>'; return; }
  SH.list = l.id;
  const mine = l.user_id === S.data.user.id;
  const rows = shoppingRows(l.id);
  const typed = SH.typed || "";
  let html = `<div class="notes-bar">
    <div class="cat-chips" role="group" aria-label="Shopping list">
      ${shoppingLists().map((x) => `<button type="button" class="cat-chip${x.id === l.id ? " on" : ""}" data-shopping-list="${x.id}">${x.icon ? ownIcon(x.icon, "shopping_lists", x.id) : "🛒"} ${h(x.name)}</button>`).join("")}
      <button type="button" class="link sh-new-list">+ New list</button>
    </div>
    <div class="notes-opts">
      ${shoppingShareField(l)}
      <button type="button" class="link sh-icon" title="An icon of its own">${l.icon ? `${ownIcon(l.icon, "shopping_lists", l.id)} Icon` : "Icon…"}</button>
      ${shortcutButton(`shopping:${l.id}`)}
      <button type="button" class="link sh-rename">Rename</button>
      ${mine && shoppingLists().filter((x) => x.user_id === S.data.user.id).length > 1 ? '<button type="button" class="link danger sh-delete">Delete</button>' : ""}
    </div>
  </div>
  <form class="sh-add" autocomplete="off">
    <input class="sh-add-text" value="${h(typed)}" placeholder="Add something to buy (gum drops, 2 milk), or find a product" aria-label="Something to buy" enterkeyhint="done">
    <button>Add</button>
    <button type="button" class="sh-scan" title="Scan its barcode: a product (a new one is made, and needn't go in any inventory)">📷 Scan</button>
  </form>
  <div class="sh-matches">${shoppingMatchesHtml(typed)}</div>`;
  if (!rows.length) {
    html += `<p class="empty">Nothing to buy. Things running low in an inventory (below their <em>Keep at least</em>) show here
      by themselves; add anything else above.</p>`;
  } else {
    // ⚡ Critical first, then by category (one-offs under Other), A–Z within each.
    const groups = new Map();
    for (const r of rows.sort((a, b) => natural(a.name, b.name))) {
      const k = r.critical ? "⚡ Critical" : r.category || "Other";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    const keys = [...groups.keys()].sort((a, b) => (b === "⚡ Critical") - (a === "⚡ Critical") || (a === "Other") - (b === "Other") || natural(a, b));
    for (const k of keys) html += `<h2 class="group${k === "⚡ Critical" ? " sh-critical-head" : ""}">${h(k)}</h2>` + groups.get(k).map(shoppingRow).join("");
  }
  el.innerHTML = html;
}

// Products matching what's typed in the add box, to put on the list as themselves.
function shoppingMatchesHtml(typed) {
  const text = parseShoppingText(typed).name;
  if (!text) return "";
  const found = productsFor({ id: 0 }, text).slice(0, 6);
  return found.map((p) => `<button type="button" class="sh-match" data-product="${p.id}">
      ${p.image ? `<img src="${h(p.image)}" alt="">` : "<span></span>"}${h(fullName(p))}</button>`).join("") +
    `<button type="button" class="link sh-new-product">+ “${h(text)}” is a new product…</button>`;
}

// "2 milk": how many, and what.
function parseShoppingText(text) {
  const m = String(text || "").trim().match(/^(\d+(?:[.,]\d+)?)\s*x?\s+(.+)$/i);
  return m ? { quantity: Number(m[1].replace(",", ".")), name: m[2].trim() } : { quantity: null, name: String(text || "").trim() };
}

// Which inventory a product goes into once bought: where it is already, else none (bagels: a
// product, to scan and put on the list, but kept in no inventory: once bought, just ticked off).
function inventoryForProduct(p) {
  return (S.data.items || []).find((i) => i.product_id === p.id)?.inventory_id ?? null;
}

async function addToShopping(fields) {
  const l = currentShoppingList();
  const e = await api("POST", "/shopping", { list_id: l.id, ...fields });
  if (!e) return null;
  S.data.shopping_entries.push(e);
  SH.typed = "";
  render();
  $(".sh-add-text")?.focus();
  return e;
}

async function addProductToShopping(p, quantity = null) {
  const inv = inventoryForProduct(p);
  if (shoppingRows(currentShoppingList().id).some((r) => (r.kind === "entry" && r.entry.product_id === p.id) || (r.kind === "low" && r.item.product_id === p.id))) {
    return toast(`${p.name} is on the list already.`);
  }
  const asClass = p.class_id && shoppingRows(currentShoppingList().id).find((r) => r.kind === "class" && r.cls.id === p.class_id);
  if (asClass) return toast(`${asClass.name} is on the list already (any brand will do).`);
  await addToShopping({ product_id: p.id, inventory_id: inv, quantity });
  toast(inv ? `${p.name}: on the list, for ${inventoryById(inv)?.name || "an inventory"}.` : `${p.name}: on the list.`);
}

// 📷 Scan beside Add: a barcode puts its product on the list; one that's new is made a product
// first (Add a product, which looks it up), and needn't go in any inventory.
async function scanToShopping() {
  const code = await scanOne("Scan something to buy");
  if (!code) return;
  const { quantity } = parseShoppingText($(".sh-add-text")?.value || "");
  const p = (S.data.products || []).find((x) => x.codes.includes(code));
  if (p) return addProductToShopping(p, quantity);
  shoppingAfterProduct = (made) => addProductToShopping(made, quantity);
  openProductWizard({ code });
}

function removeEntryLocally(id) {
  S.data.shopping_entries = S.data.shopping_entries.filter((x) => x.id !== id);
}

// How many to get (− / +, or typed): of something added, its own; of what's low (or a low
// class), more or fewer than its minimum works out to, until some are counted in. Back at that
// number, it's worked out again.
async function changeShoppingCount(key, b) {
  const r = shoppingRows().find((x) => x.key === key);
  if (!r) return;
  const now = r.need || 1;
  const n = b.classList.contains("sh-qty") ? Number(prompt("How many to get?", fmtQty(now))) : now + (b.classList.contains("sh-more") ? 1 : -1);
  if (!(n > 0)) return;
  if (r.kind === "entry") {
    const e = await api("PATCH", `/shopping/${r.entry.id}`, { quantity: n });
    if (e) Object.assign(r.entry, e);
  } else if (r.kind === "low") {
    const it = await api("PATCH", `/items/${r.item.id}`, { buy_quantity: n === r.auto ? null : n });
    if (it) replaceItem(it);
  } else if (r.kind === "class") {
    const res = await api("PUT", `/classes/${r.cls.id}/stock`, { inventory_id: r.inv.id, buy_quantity: n === r.auto ? null : n });
    if (res) r.stock.buy_quantity = res.buy_quantity;
  }
  render();
}

// Got it: counted in (what's low, or a product), or gone (a one-off).
async function gotShopping(key) {
  const r = shoppingRows().find((x) => x.key === key);
  if (!r) return;
  const unit = shownUnit(r.unit);
  // (A one-off, or a product kept in no inventory: bought, it just goes.)
  const nowhere = r.kind === "entry" && r.entry.product_id && !(r.entry.inventory_id || inventoryForProduct({ id: r.entry.product_id }));
  if (nowhere) {
    const e = r.entry;
    await api("DELETE", `/shopping/${e.id}`);
    removeEntryLocally(e.id);
    render();
    return toast(`Got ${r.name}.`, () => addToShopping({ product_id: e.product_id, quantity: e.quantity, critical: e.critical }));
  }
  if (r.kind === "entry" && !r.entry.product_id) {
    const e = r.entry;
    await api("DELETE", `/shopping/${e.id}`);
    removeEntryLocally(e.id);
    render();
    return toast(`Got ${e.name}.`, () => addToShopping({ name: e.name, quantity: e.quantity, critical: e.critical }));
  }
  if (r.kind === "class") return gotClass(r);
  if (r.kind === "move") {
    // (Moved: from the place with some over its own minimum, to the one short.)
    const res = await api("POST", `/items/${r.item.id}/move`, { from: r.move.from, to: r.move.to, quantity: r.move.n });
    if (res?.item) replaceItem(res.item);
    render();
    return res && toast(`Moved ${fmtQty(res.moved)} ${r.name} to ${placePath(r.move.to)}.`);
  }
  const got = prompt(`How many ${unit ? unit + " of " : ""}“${r.name}” did you get?`, fmtQty(r.need || 1));
  const n = Number(got);
  if (got === null || !(n > 0)) return render();
  if (r.kind === "low") {
    const res = await api("POST", "/items/count", { inventory_id: r.item.inventory_id, item_id: r.item.id, delta: n });
    if (res?.item) replaceItem(res.item);
  } else {
    const e = r.entry, invId = e.inventory_id || inventoryForProduct({ id: e.product_id });
    const res = await api("POST", "/items/count", { inventory_id: invId, product_id: e.product_id, delta: n,
      location_id: Number(load(`inventoryPlace${invId}`, "")) || null });
    if (!res?.item) return render();
    await api("DELETE", `/shopping/${e.id}`);
    removeEntryLocally(e.id);
    await refresh();
  }
  render();
  toast(`Got ${fmtQty(n)}${unit ? ` ${unit}` : ""}: ${r.name} counted in.`);
}

// Got some of a class: which of its products, and how many (counted into that one's item in the
// inventory, made there if it's new).
async function gotClass(r) {
  const picked = await pickClassProduct(r);
  if (!picked) return render();
  const { product, n } = picked, invId = r.inv.id;
  // (Where the class's others are kept here, else the place last used in this inventory.)
  const place = classItems(invId, r.cls).find((i) => i.location_id)?.location_id || Number(load(`inventoryPlace${invId}`, "")) || null;
  const res = await api("POST", "/items/count", { inventory_id: invId, product_id: product.id, delta: n, location_id: place });
  if (!res?.item) return render();
  await refresh();
  toast(`Got ${fmtQty(n)}: ${fullName(product)} counted in (${r.cls.name}).`);
}

// "Which one did you get?": the class's products (the one last counted first), or scan it; and
// how many. { product, n }, or null if closed.
function pickClassProduct(r) {
  let dlg = $("#class-got-dialog");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "class-got-dialog";
    dlg.className = "iv-wizard";
    document.body.append(dlg);
  }
  const members = classByLast(r.inv.id, r.cls), unit = shownUnit(r.cls.unit);
  dlg.innerHTML = `<form method="dialog" class="dlg-head"><h2>Got 🧺 ${h(r.name)}</h2><button class="icon" aria-label="Close">✕</button></form>
    <label>How many${unit ? ` (${h(unit)})` : ""} <input type="number" class="cg-n" min="0" step="any" inputmode="decimal" value="${fmtQty(r.need || 1)}"></label>
    <p class="small">Which one did you get?</p>
    <ul class="plain pr-list">${members.map((p) => `<li><button type="button" class="pr-open cg-pick" data-product="${p.id}">
      ${p.image ? `<img src="${h(p.image)}" alt="" loading="lazy">` : "<span></span>"}
      <span class="pr-name">${h(fullName(p))}${p.size ? ` <span class="muted small">${h(p.size)}</span>` : ""}</span></button></li>`).join("")
      || '<li class="muted small">It has no products yet: scan one, or add some in Inventory → Products.</li>'}</ul>
    <p><button type="button" class="cg-scan">📷 Scan it</button></p>`;
  return new Promise((resolve) => {
    let result = null;
    const n = () => Number($(".cg-n", dlg).value);
    const take = (product) => {
      if (!(n() > 0)) return toast("How many is more than none.");
      result = { product, n: n() };
      dlg.close();
    };
    dlg.onclick = async (e) => {
      const b = e.target.closest("button");
      if (b?.classList.contains("cg-pick")) return take(productById(Number(b.dataset.product)));
      if (!b?.classList.contains("cg-scan")) return;
      const code = await scanOne(`A barcode of ${r.name}`);
      if (!code) return;
      const p = (S.data.products || []).find((x) => x.codes.includes(code));
      if (!p) return toast("No product has that barcode: add it in Inventory first (Products, or ＋ Add), and put it in the class.");
      if (p.class_id === r.cls.id) return take(p);
      if (!confirm(`${fullName(p)} isn't in ${r.name}. Put it in, and count it?`)) return;
      const joined = await api("PATCH", `/products/${p.id}`, { class_id: r.cls.id });
      if (joined) { replaceProduct(joined); take(joined); }
    };
    dlg.addEventListener("close", () => { dlg.onclick = null; resolve(result); }, { once: true });
    dlg.showModal();
  });
}

// ⚡ on or off: a product's (what's low, or a product on the list), or a one-off's.
async function toggleCritical(key) {
  const r = shoppingRows().find((x) => x.key === key);
  if (!r) return;
  if (r.kind === "class") {
    const c = await api("PATCH", `/classes/${r.cls.id}`, { critical: !r.critical });
    if (c) S.data.product_classes = S.data.product_classes.map((x) => (x.id === c.id ? c : x));
    return render();
  }
  const productId = r.kind === "low" ? r.item.product_id : r.entry.product_id;
  if (productId) {
    const p = await api("PATCH", `/products/${productId}`, { critical: !r.critical });
    if (!p) return;
    replaceProduct(p);
    for (const e of S.data.shopping_entries) if (e.product_id === productId && e.product) e.product.critical = p.critical;
    if (r.entry?.critical && !p.critical) await api("PATCH", `/shopping/${r.entry.id}`, { critical: false }).then((x) => x && Object.assign(r.entry, x));
  } else {
    const e = await api("PATCH", `/shopping/${r.entry.id}`, { critical: !r.critical });
    if (e) Object.assign(r.entry, e);
  }
  render();
}

// Focus: what's critical on the shopping lists, to get today.
function shoppingFocusHtml() {
  const rows = S.data?.shopping_entries ? shoppingCritical() : [];
  if (!rows.length) return "";
  return `<h2 class="group sh-critical-head"><button type="button" class="link sh-go" title="The shopping list">🛒 Shopping ⚡</button></h2>` +
    rows.sort((a, b) => natural(a.name, b.name)).map(shoppingRow).join("");
}

// ---- the page's events (and the rows on Focus) ----

function bindShopping() {
  const list = $("#list");
  list.addEventListener("click", async (e) => {
    const row = e.target.closest(".sh-row");
    if (row && e.target.matches(".sh-tick")) { e.preventDefault(); return gotShopping(row.dataset.sh); }
    // (A product's picture opens it, as its name does.)
    if (row && e.target.matches(".iv-thumb")) { const open = $(".sh-open, .sh-open-class", row); if (open) return open.click(); }
    const b = e.target.closest("button");
    if (!b) return;
    if (b.classList.contains("sh-go")) return setView("shopping");
    if (row && b.classList.contains("sh-open")) {
      const r = shoppingRows().find((x) => x.key === row.dataset.sh), id = r && shoppingProductId(r);
      if (!productById(id)) return toast("That product is someone else's, in an inventory you don't see.");
      return openProduct(id, r.inv || currentInventory());
    }
    if (row && b.classList.contains("sh-open-class")) {
      const r = shoppingRows().find((x) => x.key === row.dataset.sh);
      return r && openClass(r.cls.id, r.inv);
    }
    if (row && b.classList.contains("sh-crit")) return toggleCritical(row.dataset.sh);
    if (row && b.matches(".sh-less, .sh-more, .sh-qty")) return changeShoppingCount(row.dataset.sh, b);
    if (row && b.classList.contains("sh-del")) {
      const id = Number(row.dataset.sh.slice(6)), e2 = S.data.shopping_entries.find((x) => x.id === id);
      await api("DELETE", `/shopping/${id}`);
      removeEntryLocally(id);
      render();
      return toast(`${e2?.product?.name || e2?.name || "It"}: off the list.`, () => addToShopping(
        e2.product_id ? { product_id: e2.product_id, inventory_id: e2.inventory_id, quantity: e2.quantity, critical: e2.critical }
          : { name: e2.name, quantity: e2.quantity, critical: e2.critical }));
    }
    if (S.view !== "shopping") return;
    if (b.dataset.shoppingList) { SH.list = Number(b.dataset.shoppingList); save("shoppingList", b.dataset.shoppingList); return render(); }
    const l = currentShoppingList();
    if (b.classList.contains("sh-match")) {
      const { quantity } = parseShoppingText($(".sh-add-text").value);
      return addProductToShopping(productById(Number(b.dataset.product)), quantity);
    }
    if (b.classList.contains("sh-scan")) return scanToShopping();
    if (b.classList.contains("sh-new-product")) {
      const { quantity, name } = parseShoppingText($(".sh-add-text").value);
      shoppingAfterProduct = (p) => addProductToShopping(p, quantity);
      return openProductWizard({ name, noCode: false });
    }
    if (b.classList.contains("sh-new-list")) {
      const name = prompt("Name the new list (e.g. Costco, Hardware store)")?.trim();
      if (!name) return;
      const x = await api("POST", "/shopping-lists", { name });
      if (!x) return;
      S.data.shopping_lists.push(x);
      SH.list = x.id;
      save("shoppingList", String(x.id));
      return render();
    }
    if (b.classList.contains("sh-icon")) return chooseIcon("shopping_lists", l, "shopping-lists");
    if (b.classList.contains("sh-rename")) {
      const name = prompt("Rename the list", l.name)?.trim();
      if (name) { Object.assign(l, await api("PATCH", `/shopping-lists/${l.id}`, { name })); render(); }
      return;
    }
    if (b.classList.contains("sh-delete")) {
      const n = S.data.shopping_entries.filter((x) => x.list_id === l.id).length;
      if (!confirm(`Delete the list “${l.name}”${n ? `, and the ${n} thing${n > 1 ? "s" : ""} added to it` : ""}? (What's low in an inventory moves to another list.)`)) return;
      await api("DELETE", `/shopping-lists/${l.id}`);
      SH.list = null;
      return refresh();
    }
  });
  list.addEventListener("input", (e) => {
    if (!e.target.matches(".sh-add-text")) return;
    SH.typed = e.target.value;
    $(".sh-matches").innerHTML = shoppingMatchesHtml(SH.typed);
  });
  list.addEventListener("submit", async (e) => {
    if (!e.target.matches(".sh-add")) return;
    e.preventDefault();
    const { quantity, name } = parseShoppingText($(".sh-add-text", e.target).value);
    if (!name) return;
    // (Exactly a product's name: that product. Otherwise a one-off.)
    const exact = (S.data.products || []).filter((p) => p.name.toLowerCase() === name.toLowerCase() || fullName(p).toLowerCase() === name.toLowerCase());
    if (exact.length === 1) return addProductToShopping(exact[0], quantity);
    await addToShopping({ name, quantity });
  });
  list.addEventListener("change", async (e) => {
    if (S.view !== "shopping" || !e.target.matches(".sh-share")) return;
    const l = currentShoppingList();
    if (await api("PATCH", `/shopping-lists/${l.id}`, { group_id: e.target.value ? Number(e.target.value) : null })) {
      await refresh();
      toast(e.target.value ? "Shared: everyone in the group sees it, and can add to it and tick things off." : "It's yours alone again.");
    } else render();
  });
}
document.addEventListener("DOMContentLoaded", bindShopping);
