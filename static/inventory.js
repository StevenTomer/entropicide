"use strict";

// ---- inventory -------------------------------------------------------------------
// The Inventory page: an inventory's things, by place (or category, or A–Z), with − / + on
// each. What a thing *is* (its name, barcodes, picture, link) is a product, in a catalog of
// one's own (S.data.products); an item is a product in one inventory: how many, where, the
// minimum, who has it. Two wizards, each a dialog of its own:
// - Add to inventory / Use (openCounter): the camera opens at once, and each barcode read
//   counts one in (or out) straight away, can after can; a box takes a typed barcode or name.
// - Add a product (openProductWizard): once for each product. Its barcode is looked up online
//   (the name, brand, picture and Walmart page filled in), then its category, unit, and used
//   up or kept. A barcode Add to inventory doesn't know comes here, and goes back after.
// Add a product keeps what's typed in a draft (localStorage) as it's typed, so nothing
// redrawing the page (or the app reloading) can blank it.
// Things used up (soup, batteries) are counted down and up; below their minimum the server
// adds a "Buy …" task to the inventory's shopping project. Things kept (shears, a ladder) have
// a place, and can be lent. Scanning uses the camera, with the browser's own barcode reader or
// (where there's none) vendor/barcode; a USB or Bluetooth scanner just types into the box. QR
// labels for places open that place (#location:<id>). Loads after app.js and uses its globals.

const IV = {
  inv: Number(load("inventory", "")) || null,
  filter: load("inventoryFilter", ""),           // "" all | low | kept | lent
  tag: load("inventoryTag", ""),                 // only things with this tag ("": any)
  layout: load("inventoryLayout", "places"),     // places | categories | names
  place: null,                                   // a place to show alone (from a label)
  placesOpen: load("inventoryPlacesOpen", ""),   // the line of places shown ("1"), folded ("0"), or as the screen suits ("")
  resumed: false,                                // an unfinished wizard reopened (once a load)
  selecting: false,                              // choosing things (press and hold one), to move or delete them
  sel: new Set(),                                // the ids chosen
};
const VENDOR_URL = `${BASE}/static/vendor`;

// The line of places above the list (rooms, shelves …) can be folded to one line, the place
// chosen: on a phone it takes much of the screen, so it starts folded there, open elsewhere.
// Opening or folding it is remembered on this device.
const placesShown = () => (IV.placesOpen ? IV.placesOpen === "1" : !isPhoneLayout());

const inventoryById = (id) => (S.data.inventories || []).find((i) => i.id === id);
const itemById = (id) => (S.data.items || []).find((i) => i.id === id);
const productById = (id) => (S.data.products || []).find((p) => p.id === id);
const locationById = (id) => (S.data.locations || []).find((l) => l.id === id);
const currentInventory = () => inventoryById(IV.inv) || (S.data.inventories || [])[0] || null;
const invItems = (inv) => (S.data.items || []).filter((i) => i.inventory_id === inv.id);
const itemHere = (inv, productId) => invItems(inv).find((i) => i.product_id === productId);
// A thing in several places (Fresca in two fridges): its places, each with its count (and
// maybe a minimum of its own). In one place (most things), that's the one, from the item.
const isSplit = (it) => !!it.places?.length;
const placesOf = (it) => it.places || (it.location_id ? [{ location_id: it.location_id, quantity: it.quantity, keep_at_least: null }] : []);
const placeOf = (it, locationId) => placesOf(it).find((p) => p.location_id === locationId) || null;

// A place's own minimum (only for a thing in several): what to move there from its other places
// (what they have over their own minimums, the most first), and what that can't cover (to buy).
function placeShortfall(it) {
  const moves = [];
  let buy = 0;
  if (!isSplit(it) || !it.used_up) return { moves, buy };
  const spare = it.places.map((p) => ({ ...p, spare: Math.max(p.quantity - (p.keep_at_least ?? 0), 0) }));
  for (const p of it.places) {
    if (p.keep_at_least == null || p.quantity >= p.keep_at_least) continue;
    let need = p.keep_at_least - p.quantity;
    for (const from of [...spare].sort((a, b) => b.spare - a.spare)) {
      if (!need || from.location_id === p.location_id || !from.spare) continue;
      const n = Math.min(need, from.spare);
      moves.push({ to: p.location_id, from: from.location_id, n });
      from.spare -= n;
      need -= n;
    }
    buy += need;
  }
  return { moves, buy };
}
// How many to buy, by its places' own minimums (what moving between them can't cover).
const placeBuy = (it) => placeShortfall(it).buy;

// Low: below its minimum, or a place below its own with too few elsewhere to move there. A
// product in a class has no minimum of its own: the class is what's low.
const isLow = (it) => it.used_up && !classOf(it) && ((it.keep_at_least != null && it.quantity < it.keep_at_least) || placeBuy(it) > 0);
// Product classes (any brand of baking soda): kept on hand as one. In an inventory, a class's
// total is its products' items there, held against that inventory's minimum for it
// (S.data.class_stock). Counting a product counts toward its class; nothing else changes.
const classById = (id) => (S.data.product_classes || []).find((c) => c.id === id);
const classOf = (it) => {
  const p = it.product_id && productById(it.product_id);
  return (p?.class_id && classById(p.class_id)) || null;
};
const classMembers = (cls) => (S.data.products || []).filter((p) => p.class_id === cls.id);
const classItems = (invId, cls) => (S.data.items || []).filter((i) => i.inventory_id === invId && classOf(i)?.id === cls.id);
const classTotal = (invId, cls) => classItems(invId, cls).reduce((n, i) => n + i.quantity, 0);
const classStock = (invId, cls) => (S.data.class_stock || []).find((x) => x.class_id === cls.id && x.inventory_id === invId) || null;
function classLow(invId, cls) {
  const st = classStock(invId, cls);
  return !!st && st.keep_at_least != null && classTotal(invId, cls) < st.keep_at_least;
}
// The classes low in an inventory (or in any): [{ cls, inv: id, total, stock }].
function lowClasses(invId = null) {
  return (S.data.class_stock || []).filter((st) => invId === null || st.inventory_id === invId).map((st) => {
    const cls = classById(st.class_id);
    return cls && classLow(st.inventory_id, cls) ? { cls, inv: st.inventory_id, total: classTotal(st.inventory_id, cls), stock: st } : null;
  }).filter(Boolean);
}
// What's low (things, and classes): the number on Inventory in the sidebar.
const lowCount = (invId = null) => (S.data.items || []).filter((i) => (invId === null || i.inventory_id === invId) &&
  (isLow(i) || placeShortfall(i).moves.length)).length + lowClasses(invId).length;
// A thing's tags: its own, its product's and its class's (Gluten free baking mixes).
const allTags = (it) => [...new Set([...it.tags, ...((it.product_id && productById(it.product_id)?.tags) || []), ...(classOf(it)?.tags || [])])]
  .sort(natural);

// Low by itself, or one of a class that's low here (for the Low filter, and the row's colour).
const lowHere = (it) => isLow(it) || placeShortfall(it).moves.length > 0 || (it.used_up && !!classOf(it) && classLow(it.inventory_id, classOf(it)));
// A place of a thing below its own minimum there.
const lowAt = (p) => p && p.keep_at_least != null && p.quantity < p.keep_at_least;
const fmtQty = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));
const shownUnit = (unit) => (unit && unit !== "each" ? unit : "");  // ("3", not "3 each")
const qtyText = (it) => `${fmtQty(it.quantity)}${shownUnit(it.unit) ? ` ${it.unit}` : ""}`;
// A barcode, typed (or typed by a USB scanner): a UPC or EAN (6–14 digits), or another kind
// (Code 39, Code 128, a part number: "TOOL-0042"): no spaces, and at least three digits. (Anything
// the camera reads is one, whatever it looks like.)
const looksLikeCode = (text) => /^\d{6,14}$/.test(text) || (/^\S{4,200}$/.test(text) && (text.match(/\d/g) || []).length >= 3);
const fullName = (p) => (p.brand ? `${p.brand} ${p.name}` : p.name);

// A thing's picture: its product's, else (from before products) a photo on the item.
function pictureOf(it) {
  const p = it.product_id && productById(it.product_id);
  if (p?.image) return p.image;
  const pic = (it.attachments || []).find((f) => IMAGE_TYPES.includes(f.mime));
  return pic ? fileUrl(pic) : "";
}

// A place and those it's in: "Basement › Shelf 2 › Blue bin".
function placePath(id) {
  const out = [];
  for (let l = locationById(id); l && !out.includes(l); l = locationById(l.parent_id)) out.push(l);
  return out.reverse().map((l) => l.name).join(" › ");
}

// Names in the order people expect: numbers by their value (Shelf 2 before Shelf 10), and
// ignoring case and accents.
const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });

// An inventory's places as a tree, flattened in order: [[id, its whole path, depth]]. The whole
// path ("Basement › Shelf unit 2 › Shelf 1"), as there can be many a Shelf 1, and a phone's list
// of choices (or a choice made) shows no indenting.
function placeOptions(inv) {
  const out = [], places = (S.data.locations || []).filter((l) => l.inventory_id === inv.id);
  const walk = (parent, depth) => {
    for (const l of places.filter((x) => (x.parent_id ?? null) === parent).sort((a, b) => natural(a.name, b.name))) {
      out.push([l.id, placePath(l.id), depth]);
      walk(l.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

// Categories to choose from: those already used, and (food storage) some to start with.
const STOCK_CATEGORIES = ["Baking", "Breakfast", "Canned goods", "Cleaning", "Condiments", "Dairy", "Drinks", "Frozen",
  "Fruit", "Grains and pasta", "Meat", "Medicine", "Paper products", "Personal care", "Pet supplies", "Snacks",
  "Spices", "Vegetables"];
// A product's, item's or class's categories (it can be in several: Strawberry jam is in
// Sandwiches and Preserves).
const catsOf = (x) => x?.categories || (x?.category ? [x.category] : []);
function categoryList(inv) {
  const own = [...(S.data.products || []), ...(S.data.product_classes || [])].flatMap(catsOf);
  return [...new Set([...own, ...(inv?.kind === "home" ? [] : STOCK_CATEGORIES)])].sort(natural);
}

// Units to choose from: the usual ones, and any others already used.
const UNITS = ["each", "cans", "boxes", "bags", "bottles", "jars", "packs", "rolls", "cases", "lb", "oz", "gal"];
const unitList = () => [...new Set([...UNITS, ...(S.data.products || []).map((p) => p.unit).filter(Boolean)])];

// Chips to pick one of (and a box for anything else): data-pick names what they set.
function pickChips(field, choices, value, other = "Other…") {
  const known = choices.includes(value);
  return `<div class="iv-chips" data-pick="${field}">${choices.map((c) =>
    `<button type="button" class="cat-chip${c === value ? " on" : ""}" data-value="${h(c)}">${h(c)}</button>`).join("")}
    <input class="iv-chip-other" data-w="${field}" value="${known ? "" : h(value || "")}" placeholder="${h(other)}" aria-label="${h(other)}"></div>`;
}

// A drop-down to choose one, for lists that grow long (categories, classes): attr names what it
// sets. none: a first choice of nothing; other: a last choice that asks for a new one's name
// (chosenValue). A value not in the list is kept as a choice of its own.
const OTHER = "\u0001other";
function pickSelect(attr, field, choices, value, { none = "", other = "", ask = "" } = {}) {
  const has = choices.some(([v]) => String(v) === String(value ?? ""));
  const all = [...(none ? [["", none]] : []), ...choices, ...(value && !has ? [[value, value]] : []), ...(other ? [[OTHER, other]] : [])];
  return `<select class="pick-select" ${attr}="${field}"${ask ? ` data-ask="${h(ask)}"` : ""}>${options(all, value ?? "")}</select>`;
}
// What a drop-down chose: its value, or for "Another …" the name typed (null if none was).
function chosenValue(t) {
  if (t.value !== OTHER) return t.value;
  return prompt(t.dataset.ask || "Its name")?.trim() || null;
}
// Tags (a product's or a class's): typed, comma separated, from the same tags as everything else.
const splitTags = (text) => text.split(",").map((x) => x.trim()).filter(Boolean);
function tagsField(attr, tags) {
  return `<label class="pd-select">Tags <input class="tags-input" ${attr}="tags" value="${h((tags || []).join(", "))}"
    placeholder="comma, separated (Gluten free baking mixes)" autocomplete="off"></label>`;
}
// A drop-down list of checkboxes, to choose several (categories). Each change is a change
// event from inside it; checkDropChanged gives what's checked then.
function checkDrop(attr, field, choices, chosen, { none = "None", other = "" } = {}) {
  const all = [...new Set([...choices, ...chosen])].sort(natural);
  return `<details class="check-drop" ${attr}="${field}" data-none="${h(none)}"><summary>${h(chosen.join(", ") || none)}</summary>
    <div class="check-drop-list">${other ? `<input class="check-drop-other" placeholder="${h(other)}" aria-label="${h(other)}" enterkeyhint="done" autocomplete="off">` : ""}
      <div class="check-drop-boxes">${all.map((c) => `<label class="check"><input type="checkbox" value="${h(c)}" ${chosen.includes(c) ? "checked" : ""}> ${h(c)}</label>`).join("")}</div></div></details>`;
}
// What's typed in a check-list's box narrows its list to what has it in.
document.addEventListener("input", (e) => {
  if (!e.target.matches?.(".check-drop-other")) return;
  const typed = e.target.value.trim().toLowerCase();
  for (const l of e.target.closest(".check-drop").querySelectorAll(".check-drop-boxes label")) l.hidden = !!typed && !l.textContent.toLowerCase().includes(typed);
});
// t changed inside a check-list drop-down: the list now checked (a name typed in its last box
// is added, checked), or null if t isn't in one (or nothing changed).
function checkDropChanged(t) {
  const drop = t.closest(".check-drop");
  if (!drop) return null;
  if (t.matches(".check-drop-other")) {
    const name = t.value.trim();
    t.value = "";
    if (!name) return null;
    const box = [...drop.querySelectorAll("input[type=checkbox]")].find((b) => b.value.toLowerCase() === name.toLowerCase());
    if (box) box.checked = true;
    else $(".check-drop-boxes", drop).insertAdjacentHTML("afterbegin", `<label class="check"><input type="checkbox" value="${h(name)}" checked> ${h(name)}</label>`);
    for (const l of drop.querySelectorAll(".check-drop-boxes label")) l.hidden = false;
  }
  const chosen = [...drop.querySelectorAll("input[type=checkbox]:checked")].map((b) => b.value).sort(natural);  // (the first: where Shopping lists it)
  $("summary", drop).textContent = chosen.join(", ") || drop.dataset.none;
  return chosen;
}
// Categories: the check-list, and beside it + New (asks the name, and ticks it).
const categoryDrop = (attr, inv, chosen) => `<div class="pd-row">${checkDrop(attr, "categories", categoryList(inv), chosen,
  { none: "No category", other: "Find one, or type a new one and press Enter" })}
  <button type="button" class="pd-new check-drop-new" title="A new category, for this">+ New</button></div>`;
// + New beside a check-list: the name asked for goes in as if typed into the list's box (so
// it's saved as any other change there is).
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".check-drop-new");
  if (!b) return;
  const box = $(".check-drop-other", b.parentElement);
  const name = prompt("The new category's name")?.trim();
  if (!name || !box) return;
  box.value = name;
  box.dispatchEvent(new Event("change", { bubbles: true }));
});
// (Enter in a check-list's box adds the name, rather than sending the form it's in; a press
// elsewhere folds any that's open.)
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.matches?.(".check-drop-other")) { e.preventDefault(); e.target.blur(); }
  // (Escape folds an open check-list, rather than closing the window it's in.)
  const open = e.key === "Escape" && e.target.closest?.("details.check-drop[open]");
  if (open) { e.preventDefault(); e.stopPropagation(); open.open = false; $("summary", open).focus(); }
}, true);
document.addEventListener("pointerdown", (e) => {
  for (const d of document.querySelectorAll("details.check-drop[open]")) if (!d.contains(e.target)) d.open = false;
});

// A wizard's draft, kept as it's typed (so a reload doesn't lose it).
const loadDraft = (name) => { try { return JSON.parse(load(name, "null")); } catch { return null; } };
const saveDraft = (name, value) => save(name, value ? JSON.stringify(value) : "null");

function renderInventory(el) {
  const inv = currentInventory();
  const all = S.data.inventories || [];
  if (!inv) {
    el.innerHTML = `<p class="empty">An inventory keeps track of what you have and where it is.<br><br>
      <b>Food storage</b> (a pantry, a store room): things used up and bought again. Count them in and out by
      scanning their barcodes, and when one runs low, it goes on the shopping list.<br>
      <b>Home</b>: things you keep, and where they are (and who you lent them to).<br><br>
      <button type="button" class="primary iv-start" data-kind="stock">Start food storage</button>
      <button type="button" class="iv-start" data-kind="home">Start a home inventory</button></p>`;
    return;
  }
  IV.inv = inv.id;
  const items = invItems(inv);
  const mine = inv.user_id == null || inv.user_id === S.data.user.id;
  const low = lowCount(inv.id), lent = items.filter((i) => i.lent_to).length;
  // (Low is for things used up, Kept and Lent for things kept: each only where there are such.)
  const usesUp = inv.kind !== "home" || items.some((i) => i.used_up), keeps = inv.kind === "home" || items.some((i) => !i.used_up);
  if ((IV.filter === "low" && !usesUp) || (["kept", "lent"].includes(IV.filter) && !keeps)) IV.filter = "";
  const shown = shownItems(inv, items).sort((a, b) => natural(a.name, b.name));
  const inPlace = placesWithin(IV.place);
  let html = `<div class="notes-bar">
    <div class="cat-chips" role="group" aria-label="Inventory">
      ${all.map((x) => `<button type="button" class="cat-chip${x.id === inv.id ? " on" : ""}" data-inventory="${x.id}">${x.icon ? ownIcon(x.icon, "inventories", x.id) : x.kind === "home" ? "🏠" : "🥫"} ${h(x.name)}</button>`).join("")}
      <button type="button" class="link iv-new">+ New inventory</button>
    </div>
    <div class="notes-opts">
      ${inventoryShareField(inv)}
      <button type="button" class="link iv-places">Places…</button>
      <button type="button" class="link iv-labels" title="QR labels for the places: scanning one shows what's there">Labels</button>
      ${(S.data.shopping_lists || []).length > 1 ? `<select class="iv-shoplist" aria-label="Shopping list" title="The shopping list its low things go on">${options(
        S.data.shopping_lists.map((l) => [l.id, `🛒 ${l.name}`]), shoppingListFor(inv) ?? "")}</select>` : ""}
      <button type="button" class="link iv-icon" title="An icon of its own">${inv.icon ? `${ownIcon(inv.icon, "inventories", inv.id)} Icon` : "Icon…"}</button>
      ${shortcutButton(`inventory:${inv.id}`)}
      <button type="button" class="link iv-rename">Rename</button>
      ${mine ? '<button type="button" class="link danger iv-delete">Delete</button>' : ""}
    </div>
  </div>
  ${IV.selecting ? selectBar(shown) : `<div class="iv-actions">
    <button type="button" class="primary iv-add" title="Scan (or type) what's come in">＋ Add</button>
    <button type="button" class="iv-use" title="Scan (or type) what's been used">− Use</button>
    <button type="button" class="iv-look" title="Scan (or type) something to see how many there are, and where (nothing's counted)">🔍 Look up</button>
    <span class="iv-actions-end"><button type="button" class="link iv-select" title="Or press and hold one">Select</button>
      <button type="button" class="link iv-products">Products (${(S.data.products || []).length})</button></span>
  </div>`}
  <div class="iv-filters">
    ${[["", `All · ${items.length}`], usesUp && ["low", `Low · ${low}`], keeps && ["kept", "Kept"], keeps && ["lent", `Lent · ${lent}`]]
      .filter(Boolean).map(([f, label]) => `<button type="button" class="cat-chip${IV.filter === f ? " on" : ""}" data-filter="${f}">${label}</button>`).join("")}
    ${tagSelect(items)}
    <select class="iv-layout" aria-label="Order">${options([["places", "By place"], ["categories", "By category"], ["names", "A–Z"]], IV.layout)}</select>
  </div>
  ${(S.data.locations || []).some((l) => l.inventory_id === inv.id) ? `<details class="iv-place-line"${placesShown() ? " open" : ""}>
    <summary title="Only what's in a place (and what's inside it)">📍 <span class="iv-place-now">${IV.place && locationById(IV.place) ? h(placePath(IV.place)) : "Every place"}</span></summary>
    ${placeField(inv, IV.place, 'class="iv-place-value"', { none: true, add: false, remember: false })}</details>` : ""}`;
  // Groups (by place, category, or first letter), each with a heading; with many things, a bar
  // of them along the top, to jump to one.
  const groups = new Map();
  if (shown.length) {
    // (By place, a thing in several is under each of them, with its count there.)
    const key = IV.layout === "places" ? (it) => {
      const at = placesOf(it).filter((p) => locationById(p.location_id) && (!inPlace || inPlace.has(p.location_id))).map((p) => placePath(p.location_id));
      return at.length ? at : [""];
    }
      : IV.layout === "categories" ? (it) => classCategories(it)
      : (it) => (/[a-z]/i.test(it.name[0] || "") ? it.name[0].toUpperCase() : "#");
    // (By category, a thing in several is under each.)
    for (const it of shown) {
      for (const k of [key(it)].flat()) {
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(it);
      }
    }
  }
  const keys = [...groups.keys()].sort((a, b) => (a === "") - (b === "") || natural(a, b));
  const groupName = (k) => k || (IV.layout === "places" ? "No place" : "No category");
  const headed = IV.layout !== "names" || shown.length > JUMP_FROM;
  if (shown.length > JUMP_FROM && keys.length > 1 && IV.layout !== "places") {
    html += `<nav class="iv-jump" aria-label="Jump to"><button type="button" class="icon" data-iv-jump="top" title="Back to the top" aria-label="Back to the top">↑</button>
      ${keys.map((k, i) => `<button type="button" class="cat-chip" data-iv-jump="${i}" title="${h(groupName(k))}">${h(IV.layout === "places" && k ? k.split(" › ").slice(-2).join(" › ") : groupName(k))}</button>`).join("")}</nav>`;
  }
  if (!shown.length) {
    html += `<p class="empty">${items.length ? "Nothing here matches." : "Nothing in it yet. Press <b>＋ Add</b>, then scan a barcode (or type a name)."}</p>`;
  } else if (!headed) {
    html += shown.map((it) => itemRow(it, true)).join("");
  } else {
    keys.forEach((k, i) => {
      html += `<h2 class="group" id="ivg-${i}">${h(groupName(k))}</h2>` + (IV.layout === "categories"
        ? classGroupedRows(groups.get(k))
        : groups.get(k).map((it) => itemRow(it, IV.layout !== "places", false, IV.layout === "places" && isSplit(it)
          ? placesOf(it).find((p) => placePath(p.location_id) === k)?.location_id : undefined)).join(""));
    });
  }
  el.innerHTML = html;
  if (!IV.resumed) {
    IV.resumed = true;
    if (loadDraft("productDraft")) openProductWizard();
  }
}

// More things than this, and the page has a bar to jump along it (and A–Z has letters).
const JUMP_FROM = 12;

// Choosing things, to move or delete them together: how many, and what to do.
function selectBar(shown) {
  const n = IV.sel.size;
  return `<div class="iv-selbar"><b>${n} chosen</b>
    <button type="button" class="link iv-sel-all">All ${shown.length}</button>
    <button type="button" class="link iv-sel-none">None</button>
    <span class="iv-actions-end"><button type="button" class="iv-sel-move"${n ? "" : " disabled"}>Move…</button>
      <button type="button" class="danger iv-sel-delete"${n ? "" : " disabled"}>Delete…</button>
      <button type="button" class="iv-sel-done">Done</button></span></div>`;
}

// ---- finding things by name ----
// Searching matches word by word (each word anywhere, in any order), and a word and its plural
// alike: "pretzels" finds Pretzel, "boxes" Box, "berries" Blueberry. Both the words searched for
// and the text searched are brought to their singular, without accents or case.

// (singular is app.js's.)
function plainWords(text) {
  return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(singular);
}

// A test for searched words: (texts) => whether every word is in one of them, or null for none.
function wordsTest(query) {
  const words = plainWords(query);
  if (!words.length) return null;
  return (texts) => {
    const hay = texts.map((t) => plainWords(t).join(" ")).join(" ");
    // ("tomatoes" is "tomatoe", so a word ending in e also matches without it: Tomato.)
    return words.every((w) => hay.includes(w) || (w.length > 4 && w.endsWith("e") && hay.includes(w.slice(0, -1))));
  };
}

// What the page shows: the filter, a place (and what's in it), and the search box.
// A place and the places inside it (a Set), or null for none.
const placesWithin = (id) => id && new Set([id, ...(S.data.locations || []).filter((l) => placePath(l.id).startsWith(placePath(id) + " ›")).map((l) => l.id)]);

function shownItems(inv, items) {
  const q = wordsTest(S.search);
  const inPlace = placesWithin(IV.place);
  return items.filter((it) =>
    (!IV.filter || (IV.filter === "low" ? lowHere(it) : IV.filter === "kept" ? !it.used_up : !!it.lent_to)) &&
    (!inPlace || placesOf(it).some((p) => inPlace.has(p.location_id))) &&
    (!IV.tag || allTags(it).includes(IV.tag)) &&
    (!q || q([it.name, it.brand, ...catsOf(it), it.store, classOf(it)?.name || "", ...it.codes, ...allTags(it), ...placesOf(it).map((p) => placePath(p.location_id)), it.lent_to || ""])));
}

// The categories a thing is listed under (by category; [""]: none). A class's products are
// together, under the class's categories (its own, else all its products' here), so its brands
// aren't scattered across categories.
function classCategories(it) {
  const cls = classOf(it);
  const cats = !cls ? catsOf(it) : catsOf(cls).length ? catsOf(cls) : [...new Set(classItems(it.inventory_id, cls).flatMap(catsOf))];
  return cats.length ? cats : [""];
}

// A category's rows: each class's products together (placed by the class's name), under a line
// for the class with their total; everything else by its own name.
function classGroupedRows(items) {
  const sortName = (it) => classOf(it)?.name ?? it.name;
  const sorted = [...items].sort((a, b) => natural(sortName(a), sortName(b)) || (classOf(a)?.id ?? 0) - (classOf(b)?.id ?? 0) || natural(a.name, b.name));
  let html = "", open = null;
  for (const it of sorted) {
    const cls = classOf(it);
    if (cls && cls !== open) {
      const st = classStock(it.inventory_id, cls), low = classLow(it.inventory_id, cls), unit = shownUnit(cls.unit);
      html += `<div class="iv-class-head${low ? " low" : ""}"><button type="button" class="link iv-class" data-class="${cls.id}" title="Open the class: any of its products will do">🧺 ${h(cls.name)}</button>
        <span class="${low ? "iv-low" : "muted"} small">${fmtQty(classTotal(it.inventory_id, cls))}${unit ? ` ${h(unit)}` : ""} in all${st?.keep_at_least != null ? `${low ? ", low" : ""} (keep ${fmtQty(st.keep_at_least)})` : ""}</span></div>`;
    }
    open = cls;
    html += itemRow(it, true, !!cls);
  }
  return html;
}

// Its minimum (Keep at least, and Buy back up to), on its row: red, and "Low", when it's below.
// (One of a class shows the class's, on the class's line; a thing in several places, its
// places' own, on their rows.)
function minimumText(it) {
  if (!it.used_up || classOf(it)) return "";
  if (it.keep_at_least == null) return isLow(it) ? '<span class="iv-low">Low</span>' : "";
  const low = it.quantity < it.keep_at_least;
  return `<span class="${low ? "iv-low" : "iv-min"}" title="Below this, it goes on the shopping list">${low ? "Low: k" : "K"}eep
    ${fmtQty(it.keep_at_least)}${it.restock_to != null && it.restock_to > it.keep_at_least ? `, up to ${fmtQty(it.restock_to)}` : ""}</span>`;
}

function itemRow(it, withPlace, inClass = false, at = undefined) {
  const pic = pictureOf(it);
  // (A thing in several places: under one of them, its count there; elsewhere, its places.)
  const here = at !== undefined ? placeOf(it, at) : null;
  const meta = [
    here ? `<span class="${lowAt(here) ? "iv-low" : "muted"}">${here.keep_at_least != null ? `${lowAt(here) ? "Low here: k" : "K"}eep ${fmtQty(here.keep_at_least)} here · ` : ""}${fmtQty(it.quantity)} in all</span>`
      : isSplit(it) ? `<span>${it.places.map((p) => `${h(placePath(p.location_id))} <b class="${lowAt(p) ? "iv-low" : ""}">${fmtQty(p.quantity)}</b>`).join(" · ")}</span>`
      : withPlace && it.location_id ? `<span>${h(placePath(it.location_id))}</span>` : "",
    !withPlace && catsOf(it).length && IV.layout !== "categories" ? `<span>${h(catsOf(it).join(", "))}</span>` : "",
    it.lent_to ? `<span class="iv-lent">Lent to ${h(it.lent_to)}${it.lent_on ? `, ${h(fmtDate(it.lent_on))}` : ""}</span>` : "",
    minimumText(it),
    inClass ? "" : classChip(it),
    it.group_id ? sharedMeta(it, "item") : "",
    // (What it is, a tap away: its product's page, and its page at a shop.)
    it.product_id && productById(it.product_id) && !IV.selecting ? '<button type="button" class="link iv-product" title="Open the product: its picture, barcodes, ⚡ …">Product</button>' : "",
    it.url && !IV.selecting ? `<a class="sh-link" href="${h(it.url)}" target="_blank" rel="noopener noreferrer" title="${h(it.url)}">${h(hostOf(it.url) || "Its page")} ↗</a>` : "",
    ...allTags(it).map((t) => IV.selecting ? `<span class="tag">${h(t)}</span>`
      : `<button type="button" class="tag iv-tag-pick" data-tag="${h(t)}" title="Only what's tagged ${h(t)}">${h(t)}</button>`),
  ].filter(Boolean).join("");
  const shownQty = here ? here.quantity : it.quantity;
  const count = it.used_up
    ? `<span class="iv-count-ctl"><button type="button" class="iv-minus" aria-label="One less">−</button>
        <span class="iv-qty${shownQty === 0 ? " out" : ""}">${h(qtyText({ ...it, quantity: shownQty }))}</span>
        <button type="button" class="iv-plus" aria-label="One more">+</button></span>`
    : shownQty !== 1 ? `<span class="iv-qty">× ${fmtQty(shownQty)}</span>` : "";
  const chosen = IV.selecting && IV.sel.has(it.id);
  const low = here ? lowAt(here) || (it.keep_at_least != null && isLow(it)) : lowHere(it);
  return `<div class="iv-row${inClass ? " iv-in-class" : ""}${low ? " low" : ""}${chosen ? " chosen" : ""}" data-item="${it.id}"${here ? ` data-at="${at}"` : ""}>
    ${IV.selecting ? `<input type="checkbox" class="iv-check" ${chosen ? "checked" : ""} aria-label="Choose ${h(it.name)}">` : ""}
    ${pic ? `<img class="iv-thumb" src="${h(pic)}" alt="" loading="lazy">` : '<span class="iv-thumb"></span>'}
    <div class="row-body"><button type="button" class="link iv-open">${it.brand ? `<span class="iv-brand">${h(it.brand)}</span> ` : ""}${h(it.name)}</button>${meta ? `<div class="meta">${meta}</div>` : ""}</div>
    ${IV.selecting ? "" : count}
  </div>`;
}

// A class's line on one of its products' rows: how many of the class there are here in all.
function classChip(it) {
  const cls = classOf(it);
  if (!cls || !it.used_up) return "";
  const st = classStock(it.inventory_id, cls), low = classLow(it.inventory_id, cls), unit = shownUnit(cls.unit);
  return `<button type="button" class="link iv-class${low ? " iv-low" : ""}" data-class="${cls.id}" title="Any of its products will do: they're counted together">🧺 ${h(cls.name)}:
    ${fmtQty(classTotal(it.inventory_id, cls))}${unit ? ` ${h(unit)}` : ""} in all${st?.keep_at_least != null ? `${low ? ", low" : ""} (keep ${fmtQty(st.keep_at_least)})` : ""}</button>`;
}

// Only what has a tag (its own, its product's or its class's): a drop-down of the tags here.
function tagSelect(items) {
  const tags = [...new Set(items.flatMap(allTags))].sort(natural);
  if (IV.tag && !tags.includes(IV.tag)) tags.unshift(IV.tag);
  if (!tags.length) return "";
  return `<select class="iv-tag" aria-label="Tag" title="Only what has a tag (its own, its product's or its class's)">${options(
    [["", "Any tag"], ...tags.map((t) => [t, `🏷 ${t}`])], IV.tag)}</select>`;
}

function inventoryShareField(inv) {
  if (!myGroups().length && !inv.group_id) return "";
  if (inv.user_id != null && inv.user_id !== S.data.user.id) {
    return `<span class="muted small">👥 ${h(groupById(inv.group_id)?.name || "Shared")} · ${h(personName(inv.user_id))}'s</span>`;
  }
  return `<select class="iv-share" aria-label="Shared with" title="Who else sees it, and counts in it">${options(
    [["", "Only me"], ...myGroups().filter((g) => g.role !== "viewer" || g.id === inv.group_id).map((g) => [g.id, `👥 ${g.name}`])], inv.group_id ?? "")}</select>`;
}

function replaceItem(it) {
  const i = S.data.items.findIndex((x) => x.id === it.id);
  if (it.deleted_at) { if (i >= 0) S.data.items.splice(i, 1); }
  else if (i >= 0) S.data.items[i] = it;
  else S.data.items.push(it);
}

function replaceProduct(p) {
  S.data.products = S.data.products || [];
  const i = S.data.products.findIndex((x) => x.id === p.id);
  if (i >= 0) S.data.products[i] = p; else S.data.products.push(p);
  S.data.products.sort((a, b) => natural(a.name, b.name));
}

// Counts some of an item (found by item_id or product_id) in or out of an inventory. Returns
// the server's answer, after updating what's on screen; says what happened unless quiet.
async function countIn(found, delta, extra = {}, { quiet = false, inv = currentInventory() } = {}) {
  let r = await api("POST", "/items/count", { inventory_id: inv.id, delta, ...found, ...extra });
  if (r?.which) {
    // (In several places with some in each: which one it came from.)
    const loc = await choosePlaceOf(r.item, r.which, `${r.item.name}: taken from where?`);
    if (!loc) return null;
    r = await api("POST", "/items/count", { inventory_id: inv.id, delta, ...found, ...extra, location_id: loc });
  }
  if (!r || r.unknown !== undefined || r.kept) return r;
  const wasLow = lowCount();
  replaceItem(r.item);
  if (wasLow !== lowCount() || r.made) await refresh(); else renderList();  // (what's low, so the sidebar and Shopping, changed)
  if (!quiet) toast(countSaid(r), r.made ? null : () => countIn({ item_id: r.item.id }, r.before - r.after, r.place ? { location_id: r.place } : {}));
  return r;
}

// One of a thing's places (in a small window): its location id, or null if closed.
function choosePlaceOf(it, places, title) {
  const dlg = document.createElement("dialog");
  dlg.className = "iv-wizard choose-place";
  dlg.innerHTML = `<form method="dialog" class="dlg-head"><h2>${h(title)}</h2><button class="icon" aria-label="Close">✕</button></form>
    <ul class="plain pr-list">${places.map((p) => `<li><button type="button" class="pr-open" data-loc="${p.location_id}">
      <span aria-hidden="true">📍</span><span class="pr-name">${h(placePath(p.location_id) || "A place")}
      <span class="muted small">${fmtQty(p.quantity)} there</span></span></button></li>`).join("")}</ul>`;
  document.body.append(dlg);
  closeOnBackdrop(dlg);
  return new Promise((resolve) => {
    let chosen = null;
    dlg.addEventListener("click", (e) => {
      const b = e.target.closest("[data-loc]");
      if (b) { chosen = Number(b.dataset.loc); dlg.close(); }
    });
    dlg.addEventListener("close", () => { dlg.remove(); resolve(chosen); }, { once: true });
    dlg.showModal();
  });
}
const countSaid = (r) => (r.made ? `${r.item.name}: ${qtyText(r.item)}, new here`
  : `${r.item.name}: ${fmtQty(r.before)} → ${qtyText(r.item)}${r.place ? ` (${placePath(r.place)}: ${fmtQty(placeOf(r.item, r.place)?.quantity ?? 0)})` : ""}`);

// The products a barcode, or some typed words, could mean. A code: the one with it (one in
// this inventory first). Words: names (and brands) with them in, those in this inventory first.
function productsFor(inv, text) {
  const all = S.data.products || [], here = (p) => (itemHere(inv, p.id) ? 0 : 1);
  if (all.some((p) => p.codes.includes(text))) return all.filter((p) => p.codes.includes(text)).sort((a, b) => here(a) - here(b)).slice(0, 1);
  const q = wordsTest(text);
  if (!q) return [];
  return all.filter((p) => q([fullName(p), ...catsOf(p)]))
    .sort((a, b) => here(a) - here(b) || natural(a.name, b.name)).slice(0, 12);
}

// ---- the scanner ----
// The camera, reading barcodes continuously (so can after can can be scanned), with the
// browser's own reader, else the vendored one (its engine loaded from here, never a CDN).

// Every kind it can read: product barcodes (UPC, EAN), and the others on tools, parts and
// labels (Code 128, 39 and 93, ITF, Codabar; QR, Data Matrix, PDF417, Aztec).
const BARCODE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "code_93", "itf", "codabar",
  "qr_code", "data_matrix", "pdf417", "aztec"];
let barcodeReader = null;

async function makeBarcodeReader() {
  if (barcodeReader) return barcodeReader;
  if ("BarcodeDetector" in window) {
    try {
      const have = await window.BarcodeDetector.getSupportedFormats();
      const formats = BARCODE_FORMATS.filter((f) => have.includes(f));
      if (formats.length) return (barcodeReader = new window.BarcodeDetector({ formats }));
    } catch { /* (then the vendored one) */ }
  }
  const lib = await import(`${VENDOR_URL}/barcode/barcode.js`);
  lib.prepareZXingModule({ overrides: { locateFile: (path) => `${VENDOR_URL}/barcode/${path}` }, fireImmediately: true });
  return (barcodeReader = new lib.BarcodeDetector({ formats: BARCODE_FORMATS }));
}

// 📷 beside a choice of place: scanning a place's QR label (Labels, on the inventory) chooses
// it, as if picked from the list (so it saves the same way).

// A place, for a button: where it is (muted), then itself. "Garage › Shelf unit 2 › **Shelf 1**".
function placeLabel(id) {
  const path = id ? placePath(id) : "";
  if (!path) return '<span class="muted">No place</span>';
  const parts = path.split(" › ");
  return (parts.length > 1 ? `<span class="muted">${h(parts.slice(0, -1).join(" › "))} › </span>` : "") + `<b>${h(parts.at(-1))}</b>`;
}

// ---- choosing a place: one line of buttons ----
// Each level a joined row of buttons: Room [Storage|Garage]  Unit [1|2|3]  Shelf [1|2|Top].
// Places are mostly numbered, so a level is labelled by the word before the numbers ("Shelving
// unit 3" is Unit [3]), and its buttons are just the numbers; "Top shelf" is [Top] among the
// shelves; a name with no number is a button of its own; rooms drop "room" ("Storage room" is
// Storage). Choosing one shows what's inside it, after it on the same line; choosing it again
// goes back up. The names themselves aren't changed: only how they're shown here.

const capitalized = (w) => w.charAt(0).toUpperCase() + w.slice(1);

// What the line chooses from: a tree of { id, name, parent_id }. An inventory's places (here),
// or the file cabinet's folders (cabinet.js folderSource): what it's called at the
// top, how its paths read, how a new one is made, and whether a label can be scanned.
function placeSource(inv) {
  return {
    key: `inv:${inv.id}`, nodes: (S.data.locations || []).filter((l) => l.inventory_id === inv.id), byId: locationById,
    path: placePath, top: "Room", topText: roomText, none: "No place", scan: true, remember: `inventoryPlace${inv.id}`,
    empty: "No places yet: + adds one (a room, to begin with).",
    addTitle: (chosen) => (chosen ? "A new place inside this one" : "A new room"),
    addPrompt: (where) => (where ? `A new place inside “${where}” (e.g. Shelf 5, Drawer 2, Blue bin)` : "A new room (e.g. Storage room, Garage)"),
    async add(name, parent) {
      const l = await api("POST", "/locations", { inventory_id: inv.id, name, parent_id: parent });
      if (l) S.data.locations.push(l);
      return l;
    },
  };
}
const sourceFor = (key) => (key === "cabinet" ? folderSource() : placeSource(inventoryById(Number(key.slice(4)))));
const asSource = (x) => (x.nodes ? x : placeSource(x));

// A room's button: its name without the word "room" ("Living room": Living; "Bedroom" stays).
function roomText(name) {
  const short = name.replace(/\s*\broom\b\s*/i, " ").trim();
  return short && !/^\d+$/.test(short) ? short : name;
}

// A level's label and buttons ([{id, text}]), from its places (top: the rooms, or folders).
function placeLevel(places, top, src = null) {
  const sorted = [...places].sort((a, b) => natural(a.name, b.name));
  if (top) return { label: src?.top || "Room", buttons: sorted.map((l) => ({ id: l.id, text: (src?.topText || roomText)(l.name) })) };
  // The level's word: the most common last word before a number ("Shelving unit 3": unit).
  // (A year, "2025", is a folder's whole name, not a number of a level: it's kept whole.)
  const numbered = sorted.map((l) => [l, /^\d{4}$/.test(l.name) ? null : l.name.match(/^(.*?)\s*(\d+[a-z]?)$/i)]);
  const counts = new Map();
  for (const [, m] of numbered) {
    const word = m?.[1].trim().split(/\s+/).at(-1)?.toLowerCase();
    if (word) counts.set(word, (counts.get(word) || 0) + 1);
  }
  const word = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  const own = [], nums = [], extra = [];
  for (const [l, m] of numbered) {
    const prefixWord = m?.[1].trim().split(/\s+/).at(-1)?.toLowerCase();
    if (m && word && prefixWord === word) nums.push({ id: l.id, text: m[2] });
    else if (!m && word && new RegExp(`\\b${word}\\b`, "i").test(l.name) && l.name.toLowerCase() !== word) {
      // ("Top shelf", "Shelf top": Top, among the shelves.)
      extra.push({ id: l.id, text: capitalized(l.name.replace(new RegExp(`\\s*\\b${word}\\b\\s*`, "i"), " ").trim()) });
    } else own.push({ id: l.id, text: l.name });
  }
  return { label: word ? capitalized(word) : src?.inLabel || "In", buttons: [...own, ...nums, ...extra] };
}

// The name offered for a new place inside parent (null: a room): the next number of its level
// ("Shelf 5" after Shelf 4), else nothing.
function nextPlaceName(src, parent) {
  const kids = asSource(src).nodes.filter((l) => (l.parent_id ?? null) === parent);
  let best = null;
  for (const l of kids) {
    const m = l.name.match(/^(.*?)\s*(\d+)$/);
    if (m && (!best || Number(m[2]) > best[1])) best = [m[1], Number(m[2])];
  }
  return best ? `${best[0]} ${best[1] + 1}`.trim() : "";
}

// The line of buttons for chosen (an id, or null), from a source (or an inventory's places).
function placeRows(source, chosen, { none = true, add = true } = {}) {
  const src = asSource(source), places = src.nodes;
  const chain = [];
  for (let l = src.byId(chosen); l && !chain.includes(l.id); l = src.byId(l.parent_id)) chain.unshift(l.id);
  const levels = [{ parent: null, on: chain[0] }];
  chain.forEach((id, k) => levels.push({ parent: id, on: chain[k + 1] }));
  let html = "";
  levels.forEach(({ parent, on }, k) => {
    const kids = places.filter((l) => (l.parent_id ?? null) === parent);
    if (!kids.length) return;
    const level = placeLevel(kids, k === 0, src);
    html += `<span class="pr-level"><span class="pr-label">${h(level.label)}</span><span class="pr-seg" role="group" aria-label="${h(level.label)}">${
      level.buttons.map((b) => `<button type="button" class="pr-btn${b.id === on ? " on" : ""}" data-place="${b.id}"
        aria-pressed="${b.id === on}" title="${h(src.path(b.id))}">${h(b.text)}</button>`).join("")}</span></span>`;
  });
  if (!places.length) html += `<span class="muted small">${h(src.empty)}</span>`;
  html += `<span class="pr-tools">${add ? `<button type="button" class="icon pr-add" title="${h(src.addTitle(chosen))}" aria-label="${h(src.addTitle(chosen))}">+</button>` : ""}
    ${src.scan ? '<button type="button" class="icon pr-scan" title="Scan the place\'s QR label" aria-label="Scan the place\'s label">📷</button>' : ""}
    ${none && chosen ? `<button type="button" class="icon pr-none" title="${h(src.none)}" aria-label="${h(src.none)}">✕</button>` : ""}</span>`;
  return `<div class="pr-line" title="${h(chosen ? src.path(chosen) : src.none)}">${html}</div>`;
}

// A place to choose, in a form: the line of buttons, with the choice in a hidden input (attrs:
// its data-f or class), which says "change" as a select would.
const placeField = (source, value, attrs, opts = {}) => `<div class="place-pick" data-src="${asSource(source).key}" data-none="${opts.none !== false}"
  data-add="${opts.add !== false}" data-remember="${opts.remember !== false}">
  <input type="hidden" ${attrs} value="${value ?? ""}">${placeRows(source, value ?? null, opts)}</div>`;

function setPlacePick(pick, id, { quiet = false } = {}) {
  const input = $("input[type=hidden]", pick), src = sourceFor(pick.dataset.src);
  input.value = id ?? "";
  $(".pr-line", pick).outerHTML = placeRows(src, id ?? null, { none: pick.dataset.none === "true", add: pick.dataset.add === "true" });
  if (id && src.remember && pick.dataset.remember !== "false") save(src.remember, String(id));  // (the last place used, for what's added next)
  if (!quiet) input.dispatchEvent(new Event("change", { bubbles: true }));
}

// Chooses a place in an inventory, in a dialog (moving things, showing only what's in a place):
// the line of buttons, a box to find one by name, and go (Move here, Show …). Resolves to its id,
// null for no place, or undefined if nothing was chosen.
function pickPlace(source, current = null, { title = "Choose a place", none = true, add = true, go = "Choose", find = "Or find a place by name" } = {}) {
  const src = asSource(source);
  const label = (id) => {  // (where it is, muted, then itself)
    const parts = src.path(id).split(" › ");
    return (parts.length > 1 ? `<span class="muted">${h(parts.slice(0, -1).join(" › "))} › </span>` : "") + `<b>${h(parts.at(-1))}</b>`;
  };
  return new Promise((done) => {
    const dlg = document.createElement("dialog");
    dlg.className = "place-picker";
    let result;
    dlg.innerHTML = `<form method="dialog" class="dlg-head"><h2>${h(title)}</h2><button class="icon" aria-label="Close">✕</button></form>
      ${placeField(src, current, 'class="pp-value"', { none, add })}
      <p class="muted small pp-path">${h(current ? src.path(current) : src.none)}</p>
      <input class="pp-find" placeholder="${h(find)}" aria-label="${h(find)}" autocomplete="off">
      <ul class="plain pp-list"></ul>
      <p class="pw-buttons"><button type="button" class="primary pp-go">${h(go)}</button></p>`;
    document.body.append(dlg);
    const value = () => ($(".pp-value", dlg).value ? Number($(".pp-value", dlg).value) : null);
    const finish = (id) => { result = id; dlg.close(); };
    dlg.addEventListener("change", (e) => { if (e.target.matches(".pp-value")) $(".pp-path", dlg).textContent = value() ? src.path(value()) : src.none; });
    dlg.addEventListener("input", (e) => {
      if (!e.target.matches(".pp-find")) return;
      const typed = e.target.value.toLowerCase().trim(), words = typed.split(/\s+/).filter(Boolean);
      // (The words together first: "unit 4" is Unit 4 and what's in it before every Shelf 4.)
      const together = (id) => (src.path(id).toLowerCase().includes(typed) ? 0 : 1);
      $(".pp-list", dlg).innerHTML = words.length ? src.nodes.map((l) => l.id).filter((id) => words.every((w) => src.path(id).toLowerCase().includes(w)))
        .sort((a, b) => together(a) - together(b) || natural(src.path(a), src.path(b))).slice(0, 12)
        .map((id) => `<li><button type="button" class="pp-place" data-id="${id}">${label(id)}</button></li>`).join("")
        || '<li class="muted">Nothing is called that.</li>' : "";
    });
    dlg.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b?.matches(".pp-place")) { setPlacePick($(".place-pick", dlg), Number(b.dataset.id)); $(".pp-find", dlg).value = ""; $(".pp-list", dlg).innerHTML = ""; }
      else if (b?.matches(".pp-go")) finish(value());
    });
    dlg.addEventListener("close", () => { dlg.remove(); done(result); });
    dlg.showModal();
  });
}

// The line's buttons, wherever it is: a place (again: up a level), +, 📷, ✕.
document.addEventListener("click", async (e) => {
  const b = e.target.closest(".pr-btn, .pr-add, .pr-scan, .pr-none");
  const pick = b?.closest(".place-pick");
  if (!pick) return;
  e.preventDefault();
  const src = sourceFor(pick.dataset.src), input = $("input[type=hidden]", pick);
  const inv = pick.dataset.src.startsWith("inv:") && inventoryById(Number(pick.dataset.src.slice(4)));
  const current = input.value ? Number(input.value) : null;
  if (b.matches(".pr-btn")) {
    const id = Number(b.dataset.place);
    if (id !== current) return setPlacePick(pick, id);
    const up = src.byId(id)?.parent_id ?? null;  // (chosen again: back up a level)
    return up || pick.dataset.none === "true" ? setPlacePick(pick, up) : null;
  }
  if (b.matches(".pr-none")) return setPlacePick(pick, null);
  if (b.matches(".pr-add")) {
    const name = prompt(src.addPrompt(current ? src.path(current) : ""), nextPlaceName(src, current))?.trim();
    if (!name) return;
    const l = await src.add(name, current);
    return l ? setPlacePick(pick, l.id) : null;
  }
  if (!inv) return;
  openScanner((code) => {
    const m = code.match(/#location:(\d+)/), l = m && locationById(Number(m[1]));
    if (!l || l.inventory_id !== inv.id) return m ? "That's a place in another inventory." : "That isn't a place's label: scan the QR code on the shelf or bin.";
    setPlacePick(pick, l.id);
    toast(`Place: ${placePath(l.id)}`);
    return "stop";
  }, "Scan the place's label");
});

// Opens the camera; each barcode read goes to onCode (the same one again only after a pause).
// onCode returning "stop" closes it.
async function openScanner(onCode, title = "Scan") {
  const dlg = document.createElement("dialog");
  dlg.className = "iv-scanner";
  dlg.innerHTML = `<div class="draw-head"><b>${h(title)}</b><span class="iv-scan-said muted">Point the camera at a barcode.</span>
    <span class="draw-end"><button type="button" class="primary iv-scan-done">Done</button></span></div>
    <video playsinline muted></video>`;
  document.body.append(dlg);
  dlg.showModal();
  let stream = null, stopped = false, last = "", lastAt = 0;
  const close = () => {
    stopped = true;
    stream?.getTracks().forEach((t) => t.stop());
    if (dlg.open) dlg.close();
    dlg.remove();
  };
  dlg.addEventListener("close", close);
  $(".iv-scan-done", dlg).addEventListener("click", close);
  try {
    const reader = await makeBarcodeReader();
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    const video = $("video", dlg);
    video.srcObject = stream;
    await video.play();
    const tick = async () => {
      if (stopped) return;
      try {
        const found = await reader.detect(video);
        const code = found[0]?.rawValue;
        if (code && (code !== last || Date.now() - lastAt > 2500)) {
          last = code; lastAt = Date.now();
          navigator.vibrate?.(60);
          const said = await onCode(code);
          if (said === "stop") return close();
          if (typeof said === "string") $(".iv-scan-said", dlg).textContent = said;
        }
      } catch { /* (a frame it couldn't read) */ }
      setTimeout(tick, 200);
    };
    tick();
  } catch (err) {
    $(".iv-scan-said", dlg).textContent = err?.name === "NotAllowedError"
      ? "The camera isn't allowed: allow it for this site, then try again." : "Couldn't open the camera, or read barcodes, here.";
  }
}

// Takes a photo with the camera, here (resolves to it as a JPEG file, or null if cancelled).
// Here, not in the phone's camera app: while that's open, Android may close this page to save
// memory, and the photo would have nowhere to come back to. "From gallery" chooses one taken
// already; its file box is in this dialog, which nothing redraws.
function takePhoto(title = "Take a photo") {
  return new Promise((done) => {
    const dlg = document.createElement("dialog");
    dlg.className = "iv-scanner iv-photo";
    dlg.innerHTML = `<div class="draw-head"><b>${h(title)}</b><span class="iv-scan-said muted">Opening the camera…</span>
      <span class="draw-end"><button type="button" class="ph-cancel">Cancel</button></span></div>
      <video playsinline muted></video>
      <div class="ph-buttons"><label class="ph-gallery">From gallery<input type="file" accept="image/*" hidden></label>
        <button type="button" class="primary ph-take" disabled>📷 Take photo</button></div>`;
    document.body.append(dlg);
    let stream = null, result = null;
    const finish = (file) => { result = file; if (dlg.open) dlg.close(); };
    dlg.addEventListener("close", () => { stream?.getTracks().forEach((t) => t.stop()); dlg.remove(); done(result); });
    $(".ph-cancel", dlg).onclick = () => finish(null);
    $("input[type=file]", dlg).onchange = (e) => finish(e.target.files[0] || null);
    const video = $("video", dlg);
    $(".ph-take", dlg).onclick = () => {
      // (At most 1600 pixels across: plenty for a product, and quick to upload.)
      const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
      const canvas = Object.assign(document.createElement("canvas"),
        { width: Math.round(video.videoWidth * scale), height: Math.round(video.videoHeight * scale) });
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => finish(blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : null), "image/jpeg", 0.85);
    };
    dlg.showModal();
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } }, audio: false })
      .then(async (cam) => {
        stream = cam;
        if (!dlg.isConnected) return cam.getTracks().forEach((t) => t.stop());
        video.srcObject = cam;
        await video.play();
        $(".iv-scan-said", dlg).textContent = "";
        $(".ph-take", dlg).disabled = false;
      })
      .catch((err) => {
        $(".iv-scan-said", dlg).textContent = err?.name === "NotAllowedError"
          ? "The camera isn't allowed: allow it for this site, or choose one from the gallery." : "No camera here: choose a picture from the gallery.";
      });
  });
}

// Scans one barcode: resolves to it, or null if the camera was closed first.
function scanOne(title) {
  return new Promise((done) => {
    let got = null;
    openScanner(async (code) => { got = code; return "stop"; }, title);
    const watch = setInterval(() => { if (!$("dialog.iv-scanner")) { clearInterval(watch); done(got); } }, 150);
  });
}

// ---- a wizard's dialog ----
// One dialog for each wizard, drawn from its state by draw(); typing into a [data-w] box sets
// that in the state (and its draft) without redrawing, so nothing typed is ever lost.

function wizardDialog(id, title) {
  let dlg = document.getElementById(id);
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = id;
    dlg.className = "iv-wizard";
    document.body.append(dlg);
  }
  dlg.dataset.title = title;
  return dlg;
}

// ---- Add to inventory / Use: the counter ----
// One screen, the camera open from the start: each barcode read counts one in, or (Use) one
// out, at once, and it keeps reading, so can after can needs no taps. The
// same barcode counts again once it's been out of sight a moment (so a can held still counts
// once). A box below takes a typed barcode or name (and a USB or Bluetooth scanner, which
// types). A barcode nothing has pauses it for Add a product, and comes back to count it.
// Something new to this inventory goes in the place chosen in Add a product, else the place
// last used (its details can move it).

const CT = { open: null };  // the counter, while it's open: { mode, inv, dlg, stream, stopped, busy, last, lastSeen, undo }
const SAME_CODE_GAP = 800;  // ms a barcode must be out of sight to count again

// A beep for each count (Web Audio, so nothing to download): high for one added, lower for one
// used, rising for something new here, a low buzz for nothing counted. 🔇 on the counter turns
// it off on this device. The sound has to be started from a tap, so openCounter (opened by
// one) wakes it.
let beeper = null;
const beepsOn = () => load("inventoryBeep", "1") === "1";
function wakeBeeper() {
  try {
    beeper = beeper || new (window.AudioContext || window.webkitAudioContext)();
    if (beeper.state === "suspended") beeper.resume();
  } catch { beeper = null; }
}
function beep(kind) {
  if (!beeper || !beepsOn()) return;
  const notes = { add: [[1320, 0, 0.09]], use: [[740, 0, 0.11]], new: [[880, 0, 0.08], [1320, 0.1, 0.1]],
    bad: [[200, 0, 0.25]] }[kind] || [];
  const now = beeper.currentTime;
  for (const [freq, at, long] of notes) {
    const tone = beeper.createOscillator(), loud = beeper.createGain();
    tone.type = kind === "bad" ? "square" : "sine";
    tone.frequency.value = freq;
    // (A quick rise and fall, so it doesn't click.)
    loud.gain.setValueAtTime(0.0001, now + at);
    loud.gain.exponentialRampToValueAtTime(0.3, now + at + 0.01);
    loud.gain.exponentialRampToValueAtTime(0.0001, now + at + long);
    tone.connect(loud).connect(beeper.destination);
    tone.start(now + at);
    tone.stop(now + at + long + 0.02);
  }
}

function openCounter(mode, then = null, place = undefined, qty = 1) {
  const inv = currentInventory();
  if (!inv) return;
  const saved = loadDraft("countDraft");
  mode = mode || saved?.mode || "add";
  saveDraft("countDraft", null);
  closeCounter();
  wakeBeeper();
  const dlg = document.createElement("dialog");
  dlg.className = "iv-counter";
  document.body.append(dlg);
  // (Back from Add a product, its barcode may well still be in front of the camera: it's been
  // counted, so it counts again only once it's been out of sight.)
  const c = CT.open = { mode, inv: inv.id, dlg, stream: null, stopped: false, busy: false,
    last: saved?.code || "", lastSeen: saved?.code ? Date.now() + 1500 : 0, undo: null, said: "", saidKind: "" };
  drawCounter();
  dlg.addEventListener("close", () => { if (CT.open === c) closeCounter(); });
  dlg.addEventListener("click", counterClicked);
  dlg.addEventListener("input", counterTyped);
  dlg.addEventListener("submit", counterSubmitted);
  dlg.showModal();
  startCamera(c);
  if (then) counterCount(then, place, qty);
}

function closeCounter() {
  const c = CT.open;
  if (!c) return;
  CT.open = null;
  c.stopped = true;
  c.stream?.getTracks().forEach((t) => t.stop());
  if (c.dlg.open) c.dlg.close();
  c.dlg.remove();
  renderList();
}

// What each of the counter's modes says. Look up counts nothing: a scan opens what it is.
const COUNTER_MODES = {
  add: { button: "＋ Add", title: "Adding to", go: "Add", hint: "Scan barcodes: each one adds one." },
  use: { button: "− Use", title: "Using from", go: "Use", hint: "Scan barcodes: each one takes one away." },
  look: { button: "🔍 Look up", title: "Looking up in", go: "Look up", hint: "Scan a barcode to see what it is, and how many there are (nothing's counted)." },
};

function drawCounter() {
  const c = CT.open, inv = inventoryById(c.inv);
  const adding = c.mode === "add", m = COUNTER_MODES[c.mode];
  c.dlg.classList.toggle("use", c.mode === "use");
  c.dlg.classList.toggle("look", c.mode === "look");
  c.dlg.innerHTML = `<div class="ct-head">
      <span class="iv-mode" role="group" aria-label="Add, use or look up">
        ${Object.entries(COUNTER_MODES).map(([k, x]) => `<button type="button" class="${c.mode === k ? "on" : ""}" data-mode="${k}">${x.button}</button>`).join("")}</span>
      <b class="ct-title">${m.title} ${h(inv.name)}</b>
      <button type="button" class="icon ct-sound" aria-label="${beepsOn() ? "Turn the beep off" : "Turn the beep on"}" title="Beep on each scan">${beepsOn() ? "🔊" : "🔇"}</button>
      <button type="button" class="primary ct-done">Done</button></div>
    <div class="ct-camera"><video playsinline muted></video><p class="ct-camera-said">Opening the camera…</p></div>
    <div class="ct-panel">
      <p class="ct-said ${c.saidKind}">${c.said ? h(c.said) : counterHint(c)}
        ${counterLinks(c.undo)}</p>
      <form class="ct-type" autocomplete="off">
        <input class="ct-code" placeholder="Or type a barcode or a name" aria-label="Barcode or name" enterkeyhint="go">
        <button>${m.go}</button>
      </form>
      <div class="ct-matches"></div>
      ${adding ? '<p class="ct-no-code-p"><button type="button" class="ct-no-code">Something new with no barcode…</button></p>' : ""}
    </div>`;
}

// After a count: Undo, and Go to item (its details, the scanner closed).
const counterLinks = (undo) => (undo ? ` <button type="button" class="link ct-undo">Undo</button>
  <button type="button" class="link ct-goto" data-item="${undo.item}">Go to item</button>` : "");

const counterHint = (c) => COUNTER_MODES[c.mode].hint;

// What happened, at the bottom (and a buzz): kind "good", "new" or "bad".
function counterSay(text, kind = "good", undo = null, sound = true) {
  const c = CT.open;
  if (!c) return;
  Object.assign(c, { said: text, saidKind: kind, undo });
  const p = $(".ct-said", c.dlg);
  p.className = `ct-said ${kind} flash`;
  p.innerHTML = h(text) + counterLinks(undo);
  navigator.vibrate?.(kind === "bad" ? [60, 60, 60] : 60);
  if (sound) beep(kind === "good" ? (c.mode === "use" ? "use" : "add") : kind);
}

async function startCamera(c) {
  const said = $(".ct-camera-said", c.dlg);
  try {
    const reader = await makeBarcodeReader();
    c.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    if (c.stopped) return c.stream.getTracks().forEach((t) => t.stop());
    const video = $("video", c.dlg);
    video.srcObject = c.stream;
    await video.play();
    said.hidden = true;
    const tick = async () => {
      if (c.stopped) return;
      try {
        const found = await reader.detect(video);
        const code = found[0]?.rawValue;
        if (code) {
          const again = code === c.last && Date.now() - c.lastSeen < SAME_CODE_GAP;
          c.lastSeen = Date.now();
          if (!again && !c.busy) { c.last = code; await counterEntry(code, true); }
        }
      } catch { /* (a frame it couldn't read) */ }
      setTimeout(tick, 150);
    };
    tick();
  } catch (err) {
    c.dlg.classList.add("no-camera");
    said.textContent = err?.name === "NotAllowedError"
      ? "The camera isn't allowed here: allow it for this site, or type below." : "No camera here: type a barcode or name below (a barcode scanner types there too).";
    $(".ct-code", c.dlg)?.focus();
  }
}

// A barcode read or typed, or a name typed: count it, else find it, else make it.
async function counterEntry(text, scanned = false) {
  const c = CT.open, inv = c && inventoryById(c.inv);
  text = (text || "").trim();
  if (!c || !text) return;
  const place = text.match(/#location:(\d+)/);
  if (place) { closeCounter(); return showPlace(Number(place[1])); }
  const found = productsFor(inv, text);
  const isCode = scanned || looksLikeCode(text) || (S.data.products || []).some((p) => p.codes.includes(text));
  $(".ct-matches", c.dlg).innerHTML = "";
  if (isCode && !found.length && c.mode === "look") return counterSay("Nothing has that barcode yet (switch to Add to add it).", "bad");
  if (isCode) return found.length ? counterCount(found[0]) : counterNewProduct({ code: text });
  if (found.length === 1) return counterCount(found[0]);
  $(".ct-matches", c.dlg).innerHTML = matchesHtml(inv, text, found);
}

function matchesHtml(inv, typed, matches) {
  if (!typed || looksLikeCode(typed)) return "";
  return matches.map((p) => `<button type="button" class="ct-match" data-product="${p.id}">
      ${p.image ? `<img src="${h(p.image)}" alt="">` : "<span></span>"}${h(fullName(p))}${itemHere(inv, p.id) ? "" : ' <span class="muted small">(new here)</span>'}</button>`).join("") +
    `<button type="button" class="link ct-new-product" data-name="${h(typed)}">+ “${h(typed)}” is a new product…</button>`;
}

// Counts one of a product in or out; something new here goes in place (else the last used).
async function counterCount(p, place = undefined, qty = 1) {
  const c = CT.open, inv = c && inventoryById(c.inv);
  if (!c || c.busy) return;
  c.busy = true;
  try {
    const here = itemHere(inv, p.id);
    if (c.mode === "look") {
      // (Looking up: what it is, and how many there are. Here, its details; else the product.)
      beep("add");
      closeCounter();
      if (here) return openItem(here.id);
      toast(`${p.name} isn't in ${inv.name}.`);
      return openProduct(p.id, inv);
    }
    if (here && !here.used_up && c.mode === "use") return counterSay(`${p.name} is kept, not used up: nothing taken.`, "bad");
    if (place === undefined) place = Number(load(`inventoryPlace${inv.id}`, "")) || null;
    // (A thing in several places is counted at the place last chosen, when that's one of its.)
    const r = await countIn({ product_id: p.id }, (c.mode === "use" ? -1 : 1) * (qty > 0 ? qty : 1),
      !here ? { location_id: place } : place && isSplit(here) && placeOf(here, place) ? { location_id: place } : {},
      { quiet: true, inv }).catch(() => null);
    if (!r?.item) return r?.kept ? counterSay(`${p.name} is kept, not used up: nothing taken.`, "bad") : null;
    const where = r.made && r.item.location_id ? ` (in ${placePath(r.item.location_id)})` : "";
    counterSay(r.made ? `＋ ${r.item.name}: ${qtyText(r.item)}, new here${where}` : `${c.mode === "use" ? "−" : "＋"} ${countSaid(r)}`,
      r.made ? "new" : "good", { item: r.item.id, delta: r.before - r.after, made: r.made, place: r.place });
  } finally { c.busy = false; }
}

// Off to Add a product (the camera paused), to come back and count it.
function counterNewProduct(start) {
  const c = CT.open;
  saveDraft("countDraft", { mode: c.mode, code: start.code || "" });
  closeCounter();
  openProductWizard({ ...start, back: true });
}

async function counterSubmitted(e) {
  if (!e.target.matches(".ct-type")) return;
  e.preventDefault();
  const box = $(".ct-code", e.target), text = box.value;
  box.value = "";
  await counterEntry(text);
}

function counterTyped(e) {
  const c = CT.open, t = e.target;
  if (!c) return;
  if (t.matches(".ct-code")) {
    const text = t.value.trim(), inv = inventoryById(c.inv);
    $(".ct-matches", c.dlg).innerHTML = text && !looksLikeCode(text) ? matchesHtml(inv, text, productsFor(inv, text)) : "";
  }
}

async function counterClicked(e) {
  const c = CT.open, b = e.target.closest("button");
  if (!c || !b) return;
  if (b.classList.contains("ct-done")) return closeCounter();
  if (b.classList.contains("ct-sound")) {
    save("inventoryBeep", beepsOn() ? "0" : "1");
    b.textContent = beepsOn() ? "🔊" : "🔇";
    b.setAttribute("aria-label", beepsOn() ? "Turn the beep off" : "Turn the beep on");
    wakeBeeper();
    return beep("add");  // (a sample, when it's turned on)
  }
  if (b.dataset.mode) {
    // (Only what says add, use or look up changes: the camera keeps running.)
    c.mode = b.dataset.mode;
    const m = COUNTER_MODES[c.mode];
    c.dlg.classList.toggle("use", c.mode === "use");
    c.dlg.classList.toggle("look", c.mode === "look");
    c.dlg.querySelectorAll("[data-mode]").forEach((x) => x.classList.toggle("on", x.dataset.mode === c.mode));
    $(".ct-title", c.dlg).textContent = `${m.title} ${inventoryById(c.inv).name}`;
    $(".ct-type button", c.dlg).textContent = m.go;
    const noCode = $(".ct-no-code-p", c.dlg);
    if (noCode) noCode.hidden = c.mode !== "add";
    if (!c.said) $(".ct-said", c.dlg).textContent = counterHint(c);
    return;
  }
  if (b.classList.contains("ct-match")) { $(".ct-code", c.dlg).value = ""; $(".ct-matches", c.dlg).innerHTML = ""; return counterCount(productById(Number(b.dataset.product))); }
  if (b.classList.contains("ct-new-product")) return counterNewProduct({ name: b.dataset.name || "" });
  // (No barcode: straight to what it is, with whatever's typed as its name.)
  if (b.classList.contains("ct-no-code")) return counterNewProduct({ name: $(".ct-code", c.dlg)?.value.trim() || "", noCode: true });
  if (b.classList.contains("ct-goto")) {
    const id = Number(b.dataset.item);
    closeCounter();
    if (S.view !== "inventory") setView("inventory");
    return openItem(id);
  }
  if (b.classList.contains("ct-undo") && c.undo) {
    const u = c.undo;
    c.undo = null;
    if (u.made) {
      // (Something new here: taken out again, as it was.)
      await saveItem(u.item, { deleted: true });
      return counterSay("Undone: taken out again.", "good", null, false);
    }
    const r = await countIn({ item_id: u.item }, u.delta, u.place ? { location_id: u.place } : {}, { quiet: true, inv: inventoryById(c.inv) }).catch(() => null);
    if (r?.item) counterSay(`Undone: ${r.item.name} is ${qtyText(r.item)} again.`, "good", null, false);
  }
}

// ---- Add a product ----
// Steps: 1 its barcode; 2 what it is (looked up: name, brand, size, picture, Walmart page);
// 3 its category, unit, and used up or kept. The lookup's picture is a token the server
// fetches when the product's saved; a photo taken here is uploaded then.

const PW = { state: null, photo: null };  // state: the draft; photo: a File taken (not kept in the draft)

function openProductWizard(start = null) {
  const inv = currentInventory();
  const fresh = start && { step: start.code || start.name || start.link || start.noCode ? 2 : 1, code: start.code || "", name: start.name || "",
    brand: "", size: "", categories: [], unit: "", used_up: inv?.kind !== "home", url: "", picture: "", image: "",
    back: !!start.back, looked: false, location: inv ? Number(load(`inventoryPlace${inv.id}`, "")) || null : null };
  PW.state = fresh || loadDraft("productDraft");
  if (!PW.state) return;
  PW.state.categories ??= PW.state.category ? [PW.state.category] : [];  // (a draft from when there was one)
  PW.photo = null;
  saveDraft("productDraft", PW.state);
  const dlg = wizardDialog("product-wizard", "Add a product");
  dlg.onclick = productWizardClicked;
  dlg.oninput = productWizardTyped;
  dlg.onchange = productWizardChanged;
  dlg.onsubmit = (e) => { if (e.target.matches(".pw-body")) { e.preventDefault(); productWizardNext(); } };
  dlg.onclose = () => {
    const s = PW.state;
    if (s?.saving) return;
    shoppingAfterProduct = null;  // (closed without saving: nothing to put on the shopping list)
    PW.state = null;
    saveDraft("productDraft", null);
    if (s?.back) openCounter();  // (back to counting, with nothing new)
  };
  drawProductWizard();
  if (!dlg.open) dlg.showModal();
  if (start?.link) lookUpLink(start.link);
  else if (fresh?.code && !fresh.looked) lookUpCode();
  else $("#product-wizard [data-w]")?.focus();
}

function drawProductWizard() {
  const s = PW.state, dlg = $("#product-wizard"), inv = currentInventory();
  if (!dlg || !s) return;
  const steps = ["Barcode", "What it is", "Details"].map((t, i) =>
    `<span class="${i + 1 === s.step ? "on" : i + 1 < s.step ? "done" : ""}">${i + 1}. ${t}</span>`).join("");
  // (Next is at the top, out from under a phone's keyboard; it submits the form below, so a
  // required name is still asked for.)
  const head = `<form method="dialog" class="dlg-head"><h2>Add a product</h2><button class="icon" aria-label="Close">✕</button></form>
    <div class="pw-top"><div class="pw-steps">${steps}</div>${s.step < 3 ? '<button class="primary pw-next" form="pw-form">Next →</button>' : ""}</div>`;
  let body = "";
  if (s.step === 1) {
    body = `<p>Scan its barcode, or type the number under it.</p>
      <div class="pw-row"><input data-w="code" value="${h(s.code)}" placeholder="Barcode (UPC, or any other kind)" aria-label="Barcode" autocapitalize="characters" enterkeyhint="next">
        <button type="button" class="pw-scan">📷 Scan</button></div>
      <p class="pw-buttons"><button type="button" class="pw-no-code">It has no barcode</button></p>`;
  } else if (s.step === 2) {
    const pic = PW.photo ? URL.createObjectURL(PW.photo) : s.picture;
    body = `${s.looking ? '<p class="pw-looking">Looking it up…</p>' : s.found ? `<p class="muted small">Found at ${h(s.found)}.</p>` : s.looked ? '<p class="muted small">Not found online: type what it is.</p>' : ""}
      ${s.warning ? `<p class="pw-warning">${h(s.warning)}</p>` : ""}
      <div class="pw-what">
        <div class="pw-pic">${pic ? `<img src="${h(pic)}" alt="">` : '<span class="muted small">No picture</span>'}
          <button type="button" class="link small pw-photo">${pic ? "Change" : "+ Photo"}</button></div>
        <div class="pw-fields">
          <label>Name <input data-w="name" value="${h(s.name)}" placeholder="Tomato soup" required></label>
          <label>Brand <input data-w="brand" value="${h(s.brand)}" placeholder="Campbell's"></label>
          <label>Size <input data-w="size" value="${h(s.size)}" placeholder="10.75 oz"></label>
        </div>
      </div>
      <label>Its page at a shop <input data-w="url" class="pw-url" value="${h(s.url)}" type="url" placeholder="Paste a Walmart link (it fills in the rest)"></label>
      ${!s.url && s.find_url ? `<p class="small"><a href="${h(s.find_url)}" target="_blank" rel="noopener noreferrer" class="pw-find">Find it on Walmart ↗</a>
        <span class="muted">(Walmart's pages for this barcode): open the product, then copy its link and paste it above${/Android/.test(navigator.userAgent) ? ", or Share it to Entropicide" : ""}.</span></p>` : ""}
      <p class="pw-buttons"><button type="button" class="link pw-back">← Back</button></p>`;
  } else {
    body = `<p class="pw-summary"><b>${h(s.brand ? `${s.brand} ${s.name}` : s.name)}</b>${s.size ? ` <span class="muted">${h(s.size)}</span>` : ""}</p>
      <div class="pd-select">Categories ${categoryDrop("data-w", inv, s.categories)}</div>
      <h3>Counted in</h3>${pickChips("unit", unitList(), s.unit, "Other unit")}
      <h3>It's</h3><div class="iv-chips" data-pick="used_up">
        <button type="button" class="cat-chip${s.used_up ? " on" : ""}" data-value="1">Used up, and bought again</button>
        <button type="button" class="cat-chip${s.used_up ? "" : " on"}" data-value="">Kept (a tool, a ladder)</button></div>
      ${s.used_up ? `<div class="pd-select" title="When any brand will do: products in a class are counted together">Class
        <div class="pd-row">${pickSelect("data-w", "class_id", classChoices(classesLike(s.name).filter((c) => wordsTest(c.name)?.([s.name]))), s.class_id ? String(s.class_id) : "",
          { none: "None (this brand only)" })}<button type="button" class="pd-new pw-class-new" title="A new class, for this to go in">+ New</button></div></div>` : ""}
      <label class="check pw-critical-row"><input type="checkbox" class="pw-critical" ${s.critical ? "checked" : ""}>
        ⚡ Critical: when it's on the shopping list, it's in Focus too</label>
      ${s.back && inv && placeOptions(inv).length ? `<h3>Where it goes in ${h(inv.name)}</h3>
        ${placeField(inv, s.location, 'class="pw-place"')}` : ""}
      <p class="pw-buttons"><button type="button" class="link pw-back">← Back</button>
        ${s.back ? `<span class="pw-add"><button class="primary pw-save">Save, and add</button>
          <span class="pw-stepper"><button type="button" class="pw-qty-less" aria-label="One fewer">−</button>
          <input type="number" class="pw-qty" data-w="qty" min="1" step="any" value="${h(s.qty || 1)}" inputmode="decimal" aria-label="How many to add">
          <button type="button" class="pw-qty-more" aria-label="One more">+</button></span></span>`
          : '<button class="primary pw-save">Save</button>'}</p>`;
  }
  dlg.innerHTML = head + `<form class="pw-body" id="pw-form" autocomplete="off">${body}</form>`;
}

function productWizardTyped(e) {
  const t = e.target, s = PW.state;
  if (!t.dataset.w || !s || t.value === OTHER) return;  // ("Another …" is asked for once it's chosen)
  s[t.dataset.w] = t.value;
  if (t.classList.contains("iv-chip-other")) t.closest(".iv-chips").querySelectorAll(".cat-chip").forEach((c) => c.classList.remove("on"));
  saveDraft("productDraft", s);
}

async function productWizardChanged(e) {
  const t = e.target;
  const cats = checkDropChanged(t);
  if (cats) { PW.state.categories = cats; return saveDraft("productDraft", PW.state); }
  if (t.matches(".pick-select") && t.value === OTHER) {
    const value = chosenValue(t);
    if (value) { PW.state[t.dataset.w] = value; saveDraft("productDraft", PW.state); }
    return drawProductWizard();
  }
  if (t.classList.contains("pw-critical")) { PW.state.critical = t.checked; return saveDraft("productDraft", PW.state); }
  if (t.classList.contains("pw-place")) {
    PW.state.location = Number(t.value) || null;
    if (PW.state.location) save(`inventoryPlace${currentInventory().id}`, t.value);
    return saveDraft("productDraft", PW.state);
  }
  // A Walmart link pasted: what it says fills in the rest.
  if (t.classList.contains("pw-url") && /walmart\.com\/ip\//i.test(t.value)) lookUpLink(t.value.trim());
}

// The lookup's answer, into the draft: what's not been typed yet (a found page's picture
// over none).
function takeLookup(r) {
  const s = PW.state;
  if (!s || !r) return;
  for (const k of ["name", "brand", "size", "url"]) if (r[k] && !s[k]) s[k] = r[k];
  if (r.image && !PW.photo && (!s.image || r.found_by?.[0] === "Walmart")) { s.image = r.image; s.picture = r.picture; }
  Object.assign(s, { found: (r.found_by || []).join(", "), warning: r.warning || "", find_url: r.find_url || "", looked: true, looking: false });
  saveDraft("productDraft", s);
}

async function lookUpCode() {
  const s = PW.state;
  s.looking = true;
  drawProductWizard();
  // (Only a UPC or EAN can be looked up: another kind of barcode is just yours, so it goes straight
  // to typing what it is.)
  const r = /^\d{6,14}$/.test(s.code)
    ? await api("GET", `/codes/${encodeURIComponent(s.code)}`, undefined, { quiet: true }).catch(() => null) : null;
  if (PW.state !== s) return;
  s.looking = false;
  takeLookup(r || { found_by: [] });
  drawProductWizard();
  $("#product-wizard [data-w=name]")?.focus();
}

async function lookUpLink(link) {
  const s = PW.state;
  Object.assign(s, { url: link, looking: true, step: Math.max(s.step, 2) });
  drawProductWizard();
  const r = await api("POST", "/codes/from-link", { url: link, code: s.code }, { quiet: true }).catch(() => null);
  if (PW.state !== s) return;
  s.looking = false;
  if (r) { for (const k of ["name", "brand", "size"]) if (r[k]) s[k] = r[k]; if (r.url) s.url = r.url; }
  takeLookup(r || {});
  drawProductWizard();
}

async function productWizardNext() {
  const s = PW.state;
  if (s.step === 1) {
    s.code = (s.code || "").replace(/\s+/g, "");
    if (!s.code) return toast("Scan or type its barcode (or: It has no barcode).");
    const known = (S.data.products || []).find((p) => p.codes.includes(s.code));
    if (known) { toast(`That barcode is ${known.name} already.`); return productSaved(known); }
    s.step = 2;
    saveDraft("productDraft", s);
    return lookUpCode();
  }
  if (s.step === 2) {
    if (!s.name.trim()) { toast("What is it called?"); return $("#product-wizard [data-w=name]")?.focus(); }
    s.step = 3;
    saveDraft("productDraft", s);
    return drawProductWizard();
  }
  s.saving = true;
  try {
    let p = await api("POST", "/products", { name: s.name, brand: s.brand, size: s.size, categories: s.categories, unit: s.unit,
      used_up: !!s.used_up, critical: !!s.critical, url: s.url, ...(s.used_up && s.class_id ? { class_id: Number(s.class_id) } : {}), codes: s.code ? [s.code] : [], image_lookup: PW.photo ? undefined : s.image || undefined });
    if (!p) return;
    if (PW.photo) p = (await uploadProductPicture(p.id, PW.photo)) || p;
    replaceProduct(p);
    productSaved(p);
  } finally { s.saving = false; }
}

// Saved (or found already): back to counting it (as many as were said), or just closed.
function productSaved(p) {
  const back = PW.state?.back, place = PW.state?.location ?? null;
  const qty = Number($("#product-wizard .pw-qty")?.value || PW.state?.qty) || 1;
  PW.state.saving = true;
  PW.state = null;
  saveDraft("productDraft", null);
  $("#product-wizard")?.close();
  renderList();
  if (back) openCounter(null, p, place, qty);  // (and they're counted, as the scan that found it would have)
  else if (shoppingAfterProduct) { const add = shoppingAfterProduct; shoppingAfterProduct = null; add(p); }
  else toast(`${p.name} is in your products. ＋ Add to inventory counts some in.`);
}

async function productWizardClicked(e) {
  const b = e.target.closest("button"), s = PW.state;
  if (!b || !s) return;
  if (b.classList.contains("pw-qty-less") || b.classList.contains("pw-qty-more")) {
    s.qty = Math.max(1, (Number(s.qty) || 1) + (b.classList.contains("pw-qty-more") ? 1 : -1));
    $("#product-wizard .pw-qty").value = fmtQty(s.qty);
    return saveDraft("productDraft", s);
  }
  if (b.classList.contains("pw-photo")) {
    const file = await takePhoto(`A picture of ${s.name || "it"}`);
    if (file && PW.state === s) { PW.photo = file; s.image = ""; drawProductWizard(); }
    return;
  }
  if (b.classList.contains("pw-class-new")) {
    const name = prompt("A class is products that are all as good as each other (any brand of baking soda).\n\nIts name:", s.name)?.trim();
    const c = name && await api("POST", "/classes", { name, categories: s.categories || [], unit: s.unit || "each" });
    if (c && PW.state === s) {
      S.data.product_classes.push(c);
      s.class_id = String(c.id);
      saveDraft("productDraft", s);
      drawProductWizard();
    }
    return;
  }
  const chips = b.closest("[data-pick]");
  if (chips && b.dataset.value !== undefined) {
    const f = chips.dataset.pick;
    s[f] = f === "used_up" ? !!b.dataset.value : b.dataset.value;
    saveDraft("productDraft", s);
    chips.querySelectorAll(".cat-chip").forEach((c) => c.classList.toggle("on", c === b));
    const other = $(".iv-chip-other", chips);
    if (other) other.value = "";
    return;
  }
  if (b.classList.contains("pw-scan")) {
    const code = await scanOne("Scan its barcode");
    if (code && PW.state === s) { s.code = code; productWizardNext(); }
    return;
  }
  if (b.classList.contains("pw-no-code")) { s.code = ""; s.step = 2; saveDraft("productDraft", s); drawProductWizard(); return $("#product-wizard [data-w=name]")?.focus(); }
  if (b.classList.contains("pw-back")) { s.step -= 1; saveDraft("productDraft", s); drawProductWizard(); }
}

async function uploadProductPicture(id, file) {
  const form = new FormData();
  form.append("file", file, file.name || "photo.jpg");
  const res = await fetch(`${BASE}/api/products/${id}/image`, { method: "POST", body: form, headers: { "X-Requested-With": "entropicide" } })
    .catch(() => null);
  if (!res?.ok) { toast((await res?.json().catch(() => null))?.error || "Couldn't save the picture."); return null; }
  return res.json();
}

// A link shared (or opened) to Add a product: into the one being added, else a new one.
function productFromLink(link) {
  if (PW.state || loadDraft("productDraft")) {
    if (!PW.state) openProductWizard();
    return lookUpLink(link);
  }
  openProductWizard({ link });
}

// ---- drawing a barcode ----
// A product's barcode drawn again, to scan from the screen: UPC-A (12 digits), EAN-13 (13) and
// EAN-8 (8) when the check digit is right, else Code 128, which carries any text (so a scan of
// it gives back the same code). As an SVG: black bars, with the number under them.

const EAN_L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const EAN_R = EAN_L.map((p) => [...p].map((b) => (b === "1" ? "0" : "1")).join(""));
const EAN_G = EAN_R.map((p) => [...p].reverse().join(""));
const EAN_FIRST = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
// Code 128: each symbol's bar and space widths (values 0–105), and Stop.
const C128 = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 " +
  "113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 " +
  "232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 " +
  "211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 " +
  "121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 " +
  "114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 " +
  "114131 311141 411131 211412 211214 211232").split(" ");
const C128_STOP = "2331112";

// Whether a code's last digit is its EAN/UPC check digit.
function eanOk(code) {
  const d = [...code].map(Number), check = d.pop();
  const sum = d.reverse().reduce((t, x, i) => t + x * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === check;
}

// The barcode as modules ("1" a bar, "0" a space), and what to write under it.
function barcodeModules(code) {
  if (/^\d{12,13}$/.test(code) && eanOk(code)) {
    const d = code.padStart(13, "0"), parity = EAN_FIRST[Number(d[0])];
    let m = "101";
    for (let i = 1; i <= 6; i++) m += (parity[i - 1] === "L" ? EAN_L : EAN_G)[Number(d[i])];
    m += "01010";
    for (let i = 7; i <= 12; i++) m += EAN_R[Number(d[i])];
    return { modules: m + "101", kind: code.length === 12 ? "UPC-A" : "EAN-13" };
  }
  if (/^\d{8}$/.test(code) && eanOk(code)) {
    let m = "101";
    for (let i = 0; i < 4; i++) m += EAN_L[Number(code[i])];
    m += "01010";
    for (let i = 4; i < 8; i++) m += EAN_R[Number(code[i])];
    return { modules: m + "101", kind: "EAN-8" };
  }
  // Code 128, character set B (printable ASCII); anything else is left out.
  const values = [...code].map((c) => c.charCodeAt(0) - 32).filter((v) => v >= 0 && v < 95);
  const all = [104, ...values];
  all.push(all.reduce((t, v, i) => t + v * (i || 1), 0) % 103);
  const widths = all.map((v) => C128[v]).join("") + C128_STOP;
  let m = "";
  [...widths].forEach((w, i) => { m += (i % 2 ? "0" : "1").repeat(Number(w)); });
  return { modules: m, kind: "Code 128" };
}

function barcodeSvg(code) {
  const { modules, kind } = barcodeModules(code);
  const quiet = 10, height = 60, width = modules.length + quiet * 2;
  let bars = "";
  for (let i = 0; i < modules.length;) {
    if (modules[i] !== "1") { i++; continue; }
    let j = i;
    while (modules[j] === "1") j++;
    bars += `<rect x="${quiet + i}" y="0" width="${j - i}" height="${height}"/>`;
    i = j;
  }
  return `<svg class="barcode-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height + 14}" shape-rendering="crispEdges"
    role="img" aria-label="${h(kind)} barcode ${h(code)}"><rect width="${width}" height="${height + 14}" fill="#fff"/>
    <g fill="#000">${bars}</g><text x="${width / 2}" y="${height + 11}" text-anchor="middle" font-family="monospace" font-size="10" fill="#000">${h(code)}</text></svg>`;
}

// Something shown large, filling the screen (a barcode, to scan; a picture): a tap closes it.
// A click outside a dialog's box (on the dimmed page around it) closes it, as ✕ does. (Only a
// press and release both outside: dragging out of a box while selecting text doesn't.)
function closeOnBackdrop(dlg) {
  if (dlg.dataset.backdrop) return;
  dlg.dataset.backdrop = "1";
  const outside = (e) => {
    const r = dlg.getBoundingClientRect();
    return e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  let pressedOutside = false;
  dlg.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
  dlg.addEventListener("click", (e) => {
    if (pressedOutside && outside(e)) dlg.close();
    pressedOutside = false;
  });
}

function showLarge(html, caption = "") {
  const dlg = document.createElement("dialog");
  dlg.className = "show-large";
  dlg.innerHTML = `<div class="sl-body">${html}</div>${caption ? `<p class="sl-caption">${h(caption)}</p>` : ""}
    <button type="button" class="sl-close" aria-label="Close">✕</button>`;
  document.body.append(dlg);
  dlg.addEventListener("click", () => dlg.close());
  dlg.addEventListener("close", () => dlg.remove());
  dlg.showModal();
}

// Searches for a product at a shop, in a new tab: its brand and name (and size).
const SHOP_SEARCH = [
  ["google", "Google", "G", (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`],
  ["walmart", "Walmart", "W", (q) => `https://www.walmart.com/search?q=${encodeURIComponent(q)}`],
  ["amazon", "Amazon", "a", (q) => `https://www.amazon.com/s?k=${encodeURIComponent(q)}`],
];
function shopSearchLinks(p) {
  const q = [p.brand, p.name, p.size].filter(Boolean).join(" ");
  return SHOP_SEARCH.map(([key, name, mark, url]) => `<a class="shop-search shop-${key}" href="${h(url(q))}" target="_blank"
    rel="noopener noreferrer" title="Look for it on ${name}" aria-label="Look for it on ${name}">${mark}</a>`).join("");
}

// ---- products: the catalog ----

function openProducts() {
  const dlg = $("#dialog"), inv = currentInventory();
  let q = "";
  const draw = () => {
    const test = wordsTest(q);
    const all = (S.data.products || []).filter((p) => !test || test([fullName(p), ...catsOf(p), ...p.codes, ...p.tags]));
    const where = (p) => (S.data.items || []).filter((i) => i.product_id === p.id).map((i) => inventoryById(i.inventory_id)?.name).filter(Boolean);
    $(".pr-class-list", dlg).innerHTML = (S.data.product_classes || []).filter((c) => !test || test([c.name, ...catsOf(c), ...c.tags])).map((c) => {
      const n = classMembers(c).length;
      return `<li><button type="button" class="pr-class" data-class="${c.id}"><span class="pr-class-icon" aria-hidden="true">🧺</span>
        <span class="pr-name">${h(c.name)} <span class="muted small">${h([catsOf(c).join(", "), `${n} product${n === 1 ? "" : "s"}, any will do`, ...c.tags.map((t) => `🏷 ${t}`)].filter(Boolean).join(" · "))}</span></span>
      </button></li>`;
    }).join("");
    $(".pr-products", dlg).innerHTML = all.map((p) => `<li><button type="button" class="pr-open" data-product="${p.id}">
        ${p.image ? `<img src="${h(p.image)}" alt="" loading="lazy">` : "<span></span>"}
        <span class="pr-name">${h(fullName(p))}${p.size ? ` <span class="muted small">${h(p.size)}</span>` : ""}
          <span class="muted small">${h([catsOf(p).join(", "), where(p).join(", ") || "in no inventory", p.codes.length ? `${p.codes.length} barcode${p.codes.length > 1 ? "s" : ""}` : "no barcode", ...p.tags.map((t) => `🏷 ${t}`)].filter(Boolean).join(" · "))}</span></span>
      </button></li>`).join("") || `<li class="muted">${q ? "None match." : "No products yet."}</li>`;
  };
  dlg.innerHTML = `<form method="dialog" class="dlg-head"><h2>Products</h2><button class="icon" aria-label="Close">✕</button></form>
    <p class="muted small">What things are: names, barcodes, pictures and links, for all your inventories. How many of each there are is in each inventory.</p>
    <div class="pw-row"><input class="pr-search" placeholder="Search products" aria-label="Search products">
      <button type="button" class="primary pr-add">+ Add a product</button>
      <button type="button" class="pr-new-class" title="Products that are all as good as each other (any brand of baking soda), counted together">+ New class</button></div>
    <ul class="plain pr-list pr-class-list"></ul>
    <ul class="plain pr-list pr-products"></ul>`;
  draw();
  dlg.oninput = (e) => { if (e.target.matches(".pr-search")) { q = e.target.value.trim().toLowerCase(); draw(); } };
  dlg.onclick = (e) => {
    const b = e.target.closest("button");
    if (b?.matches(".pr-add")) { dlg.close(); openProductWizard({}); }
    else if (b?.matches(".pr-open")) openProduct(Number(b.dataset.product), inv);
    else if (b?.matches(".pr-class")) openClass(Number(b.dataset.class), inv);
    else if (b?.matches(".pr-new-class")) newClass(null, inv);
  };
  dlg.addEventListener("close", () => { dlg.oninput = dlg.onclick = null; }, { once: true });
  if (!dlg.open) dlg.showModal();
}

// A product, all on one page, to change (each change saved as it's made).
function openProduct(id, inv = currentInventory()) {
  const p = productById(id);
  if (!p) return;
  let dlg = $("#product-dialog");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "product-dialog";
    dlg.className = "iv-wizard";
    document.body.append(dlg);
    closeOnBackdrop(dlg);
  }
  dlg.dataset.product = id;
  const may = p.user_id === S.data.user.id || invItemsOf(p).some((i) => canChange(i));
  dlg.innerHTML = `<form method="dialog" class="dlg-head"><h2>${h(p.name)}</h2><button class="icon" aria-label="Close">✕</button></form>
    <div class="pw-what">
      <div class="pw-pic">${p.image ? `<img src="${h(p.image)}" alt="" class="pd-pic" title="Show it larger">` : '<span class="muted small">No picture</span>'}
        <button type="button" class="link small pd-photo">${p.image ? "Change" : "+ Photo"}</button></div>
      <div class="pw-fields">
        <label>Name <input data-f="name" value="${h(p.name)}" required></label>
        <label>Brand <input data-f="brand" value="${h(p.brand)}"></label>
        <label>Size <input data-f="size" value="${h(p.size)}"></label>
      </div>
    </div>
    <label for="pd-url">Its page at a shop</label>
    <div class="pd-url-row"><input id="pd-url" data-f="url" type="url" value="${h(p.url || "")}" placeholder="https://www.walmart.com/ip/…">
      ${shopSearchLinks(p)}</div>
    ${p.url ? `<p class="small"><a href="${h(p.url)}" target="_blank" rel="noopener noreferrer">Open its page ↗</a></p>` : ""}
    <div class="pd-select">Categories ${categoryDrop("data-f", inv, catsOf(p))}</div>
    <h3>Counted in</h3>${pickChips("unit", unitList(), p.unit, "Other unit").replaceAll("data-w=", "data-f=")}
    <label class="check"><input type="checkbox" data-f="used_up" ${p.used_up ? "checked" : ""}> Used up, and bought again (else it's kept)</label>
    ${p.used_up ? classField(p) : ""}
    ${tagsField("data-f", p.tags)}
    <label class="check"><input type="checkbox" data-f="critical" ${p.critical ? "checked" : ""}> ⚡ Critical: when it's on the shopping list, it's in Focus too</label>
    <div class="ii-codes"><span>Barcodes</span> ${p.codes.map((c) => `<span class="ii-code"><code>${h(c)}</code><button type="button" class="link pd-code-view" data-code="${h(c)}"
      title="Show it as a barcode, to scan">View</button><button type="button" class="link pd-code-del" data-code="${h(c)}" aria-label="Remove">✕</button></span>`).join("") || '<span class="muted">none</span>'}
      <button type="button" class="link pd-code-scan">+ Scan one</button> <button type="button" class="link pd-code-type">+ Type one</button></div>
    <p class="ii-foot">${invItemsOf(p).length ? "" : '<button type="button" class="danger pd-delete">Delete it</button>'}</p>`;
  if (!may) for (const c of dlg.querySelectorAll("input, button:not(.icon):not(.pd-code-view)")) c.disabled = true;
  const saveProduct = async (changes) => {
    const r = await api("PATCH", `/products/${id}`, changes);
    if (!r) return;
    replaceProduct(r);
    // (Its items say what it says: fetch them again when that's changed.)
    if (["name", "brand", "categories", "unit", "used_up", "url", "class_id"].some((k) => k in changes)) await refresh();
    // (Not redrawn for what's typed, nor while choosing categories, which stays open.)
    // (Nor once it's closed: a click outside, just after a change, saves it and closes the window.)
    if (!["name", "brand", "size", "categories"].some((k) => k in changes) && dlg.open) openProduct(id, inv);
  };
  dlg.onchange = async (e) => {
    const t = e.target, f = t.dataset.f, cats = checkDropChanged(t);
    if (cats) return saveProduct({ categories: cats });
    if (!f) return;
    if (f === "tags") return saveProduct({ tags: splitTags(t.value) });
    if (f === "class_id") {
      if (t.value === OTHER) { t.value = p.class_id ? String(p.class_id) : ""; return newClass(p, inv); }
      return saveProduct({ class_id: t.value ? Number(t.value) : null });
    }
    const value = t.type === "checkbox" ? t.checked : t.tagName === "SELECT" ? chosenValue(t) : t.value;
    if (value === null) return openProduct(id, inv);
    saveProduct({ [f]: value });
  };
  dlg.onclick = async (e) => {
    if (e.target.matches(".pd-pic")) return showLarge(`<img src="${h(p.image)}" alt="">`, fullName(p));
    const b = e.target.closest("button");
    if (!b) return;
    if (b.classList.contains("pd-code-view")) return showLarge(barcodeSvg(b.dataset.code), fullName(p));
    if (b.classList.contains("pd-class-open")) { dlg.close(); return openClass(p.class_id, inv); }
    if (b.classList.contains("pd-class-new")) return newClass(p, inv);
    const chips = b.closest("[data-pick]");
    if (chips && b.dataset.value !== undefined) return saveProduct({ [chips.dataset.pick]: b.dataset.value });
    if (b.classList.contains("pd-photo")) {
      const file = await takePhoto(`A picture of ${p.name}`);
      const r = file && await uploadProductPicture(id, file);
      if (r) { replaceProduct(r); renderList(); openProduct(id, inv); }
      return;
    }
    if (b.classList.contains("pd-code-del")) return saveProduct({ codes: p.codes.filter((c) => c !== b.dataset.code) });
    if (b.classList.contains("pd-code-type")) {
      const code = prompt("The barcode's number")?.trim();
      if (code) saveProduct({ codes: [...p.codes, code] });
      return;
    }
    if (b.classList.contains("pd-code-scan")) {
      const code = await scanOne(`A barcode for ${p.name}`);
      if (code) saveProduct({ codes: [...p.codes, code] });
      return;
    }
    if (b.classList.contains("pd-delete")) {
      if (!confirm(`Delete “${p.name}” from your products?`)) return;
      if (await api("DELETE", `/products/${id}`)) {
        S.data.products = S.data.products.filter((x) => x.id !== id);
        dlg.close();
        if ($("#dialog")?.open) openProducts();
      }
    }
  };
  dlg.onclose = () => renderList();
  if (!dlg.open) dlg.showModal();
}
const invItemsOf = (p) => (S.data.items || []).filter((i) => i.product_id === p.id);

// ---- product classes ----
// Products all as good as each other (any brand of baking soda), counted together: in each
// inventory the class has a minimum of its own, and it's the class that goes on the shopping
// list. A product joins one from its own page (Class) or the class's (+ Add a product).

// A class's name, with whose it is when it's someone else's (in a shared inventory).
const className = (c) => (c.user_id === S.data.user.id ? c.name : `${c.name} (${personName(c.user_id)}'s)`);

// The classes a product can be in (any this person sees, whoever made it): a drop-down, with
// + New class… at its end, and the class's page a tap away.
// (Those in first come first, in its order: the classes named like a new product.)
function classChoices(first = []) {
  const rank = (c) => (first.includes(c) ? first.indexOf(c) : first.length);
  return [...(S.data.product_classes || [])].sort((a, b) => rank(a) - rank(b) || natural(className(a), className(b)))
    .map((c) => [String(c.id), `🧺 ${className(c)}`]);
}
function classField(p) {
  return `<div class="pd-select" title="When any brand will do: products in a class are counted together">Class
    <div class="pd-row">${pickSelect("data-f", "class_id", classChoices(), p.class_id ? String(p.class_id) : "", { none: "None (this brand only)" })}
      <button type="button" class="pd-new pd-class-new" title="A new class, with this in it">+ New</button></div></div>
    ${p.class_id && classById(p.class_id) ? '<p class="small"><button type="button" class="link pd-class-open">Open the class</button></p>' : ""}`;
}

const myClasses = () => (S.data.product_classes || []);
// My classes, those named like name first (Baking soda, for "Pure baking soda"): the likeliest.
function classesLike(name) {
  const like = (c) => (wordsTest(c.name)?.([name]) ? 0 : 1);
  return myClasses().sort((a, b) => like(a) - like(b) || natural(a.name, b.name));
}

// A new class (with p in it, if given), then its page, which offers the products named like it.
async function newClass(p, inv) {
  const name = prompt("A class is products that are all as good as each other (any brand of baking soda): they're counted together.\n\nIts name:",
    p ? p.name : "")?.trim();
  if (!name) return;
  const c = await api("POST", "/classes", { name, ...(p ? { categories: catsOf(p), unit: p.unit || "each", products: [p.id] } : {}) });
  if (!c) return;
  await refresh();
  $("#product-dialog")?.open && $("#product-dialog").close();
  openClass(c.id, inv);
}

// Products named like a class (all its words in theirs; anyone's), not in a class yet: likely members.
function classSuggestions(cls) {
  const test = wordsTest(cls.name);
  return test ? (S.data.products || []).filter((p) => !p.class_id && p.used_up && test([p.name])) : [];
}

function openClass(id, inv = currentInventory()) {
  const c = classById(id);
  if (!c) return;
  let dlg = $("#class-dialog");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "class-dialog";
    dlg.className = "iv-wizard";
    document.body.append(dlg);
    closeOnBackdrop(dlg);
  }
  const mine = c.user_id === S.data.user.id;
  const members = classMembers(c).sort((a, b) => natural(fullName(a), fullName(b)));
  const where = (p) => invItemsOf(p).map((i) => `${fmtQty(i.quantity)} in ${inventoryById(i.inventory_id)?.name || "an inventory"}`).join(", ");
  const productLine = (p, button) => `<li class="cl-product">${p.image ? `<img src="${h(p.image)}" alt="" loading="lazy">` : "<span></span>"}
    <span class="pr-name"><button type="button" class="link cl-open-product" data-product="${p.id}">${h(fullName(p))}</button>${p.size ? ` <span class="muted small">${h(p.size)}</span>` : ""}
      <span class="muted small">${h(where(p) || "in no inventory")}</span></span>${button}</li>`;
  // Where it's kept: the inventories with some of it, or a minimum for it (else every one but homes).
  const invs = (S.data.inventories || []).filter((x) => classStock(x.id, c) || classItems(x.id, c).length);
  const shownInvs = invs.length ? invs : (S.data.inventories || []).filter((x) => x.kind !== "home");
  const unit = shownUnit(c.unit);
  const suggested = classSuggestions(c);
  dlg.dataset.class = id;
  dlg.innerHTML = `<form method="dialog" class="dlg-head"><h2>🧺 ${h(c.name)}</h2><button class="icon" aria-label="Close">✕</button></form>
    <p class="muted small">Any of these will do: they're counted together, and when there are fewer than you keep, it's the class
      that goes on the shopping list, not a brand. Scan whichever you have.</p>
    <label>Name <input data-c="name" value="${h(c.name)}" required></label>
    <h3>How many to keep</h3>
    ${shownInvs.map((x) => {
      const st = classStock(x.id, c), low = classLow(x.id, c);
      return `<div class="ii-class cl-stock" data-inv="${x.id}"><p class="small"><b>${h(x.name)}</b>: ${fmtQty(classTotal(x.id, c))}${unit ? ` ${h(unit)}` : ""} in all${low ? ' <span class="iv-low">Low</span>' : ""}</p>
        <div class="two"><label>Keep at least <input type="number" data-cf="keep_at_least" min="0" step="any" value="${st?.keep_at_least ?? ""}" placeholder="none"></label>
          <label>Buy back up to <input type="number" data-cf="restock_to" min="0" step="any" value="${st?.restock_to ?? ""}" placeholder="the minimum"></label></div></div>`;
    }).join("") || '<p class="muted small">Start an inventory first.</p>'}
    <h3>Its products</h3>
    <ul class="plain pr-list cl-members">${members.map((p) => productLine(p,
      `<button type="button" class="icon cl-remove" data-product="${p.id}" title="Take it out of the class" aria-label="Take it out of the class">✕</button>`)).join("")
      || '<li class="muted small">None yet: add the brands that will do.</li>'}</ul>
    ${suggested.length ? `<p class="small muted">These look like it:</p><ul class="plain pr-list">${suggested.map((p) =>
      productLine(p, `<button type="button" class="link cl-add" data-product="${p.id}">+ Add</button>`)).join("")}</ul>` : ""}
    <input class="cl-find" placeholder="+ Add a product: find it by name" aria-label="Add a product to the class">
    <ul class="plain pr-list cl-found"></ul>
    <div class="pd-select">Categories ${categoryDrop("data-c", inv, catsOf(c))}</div>
    ${tagsField("data-c", c.tags)}
    <h3>Counted in</h3>${pickChips("unit", unitList(), c.unit, "Other unit")}
    <label class="check"><input type="checkbox" data-c="critical" ${c.critical ? "checked" : ""}> ⚡ Critical: when it's on the shopping list, it's in Focus too</label>
    <p class="ii-foot">${mine ? '<button type="button" class="danger cl-delete">Delete the class</button>' : ""}</p>`;
  if (!mine) for (const x of dlg.querySelectorAll("[data-c], [data-pick] button, [data-pick] input, .check-drop input, .pd-new")) x.disabled = true;
  const saveClass = async (changes) => {
    const r = await api("PATCH", `/classes/${id}`, changes);
    if (!r) return;
    S.data.product_classes = S.data.product_classes.map((x) => (x.id === id ? r : x));
    render();
    if (!("categories" in changes) && dlg.open) openClass(id, inv);  // (the categories' list stays open, to choose more)
  };
  const join = async (productId, classId) => {
    if (await api("PATCH", `/products/${productId}`, { class_id: classId })) { await refresh(); openClass(id, inv); }
  };
  dlg.onchange = (e) => {
    const t = e.target, cats = checkDropChanged(t);
    if (cats) return saveClass({ categories: cats });
    if (t.dataset.cf) return saveClassStock(c, Number(t.closest(".cl-stock").dataset.inv), t.closest(".cl-stock"));
    if (t.dataset.c === "tags") return saveClass({ tags: splitTags(t.value) });
    if (t.dataset.c) {
      const value = t.type === "checkbox" ? t.checked : t.tagName === "SELECT" ? chosenValue(t) : t.value;
      return value === null ? openClass(id, inv) : saveClass({ [t.dataset.c]: value });
    }
    if (t.dataset.w && t.value.trim()) return saveClass({ [t.dataset.w]: t.value.trim() });
  };
  dlg.oninput = (e) => {
    if (!e.target.matches(".cl-find")) return;
    const found = productsFor({ id: 0 }, e.target.value.trim()).filter((p) => p.class_id !== id);
    $(".cl-found", dlg).innerHTML = found.map((p) => productLine(p, `<button type="button" class="link cl-add" data-product="${p.id}">${p.class_id ? `Move here from 🧺 ${h(classById(p.class_id)?.name || "another")}` : "+ Add"}</button>`)).join("")
      || (e.target.value.trim() ? '<li class="muted small">No product matches (add it in Products first).</li>' : "");
  };
  dlg.onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const chips = b.closest("[data-pick]");
    if (chips && b.dataset.value !== undefined) return saveClass({ [chips.dataset.pick]: b.dataset.value });
    if (b.classList.contains("cl-add")) return join(Number(b.dataset.product), id);
    if (b.classList.contains("cl-remove")) return join(Number(b.dataset.product), null);
    if (b.classList.contains("cl-open-product")) { dlg.close(); return openProduct(Number(b.dataset.product), inv); }
    if (b.classList.contains("cl-delete")) {
      if (!confirm(`Delete the class “${c.name}”? Its products stay, each on its own (with no minimum: set one on each that needs it).`)) return;
      if (await api("DELETE", `/classes/${id}`)) { dlg.close(); await refresh(); }
    }
  };
  dlg.onclose = () => renderList();
  if (!dlg.open) dlg.showModal();
}

// ---- an item's details ----
// How many there are, where, the minimum, and lending; what it *is* is its product's (Edit
// product). Receipts and manuals only for things kept (food doesn't come with a manual).

function openItem(id) {
  const it = itemById(id);
  if (!it) return;
  const inv = inventoryById(it.inventory_id) || currentInventory();
  const p = it.product_id && productById(it.product_id);
  let dlg = $("#item-dialog");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "item-dialog";
    dlg.className = "item-dialog";
    document.body.append(dlg);
    dlg.addEventListener("change", itemChanged);
    dlg.addEventListener("click", itemClicked);
    dlg.addEventListener("close", () => renderList());
    closeOnBackdrop(dlg);
  }
  dlg.dataset.item = id;
  // (A message shown inside the dialog is kept out of the way of the redraw, and put back.)
  const note = $("#toast"), noteInside = note && dlg.contains(note);
  if (noteInside) document.body.append(note);
  const pic = pictureOf(it);
  const files = (it.attachments || []).filter((f) => !IMAGE_TYPES.includes(f.mime) || !it.used_up);
  dlg.innerHTML = `<form method="dialog" class="dlg-head">
      ${pic ? `<img class="ii-pic" src="${h(pic)}" alt="" title="Show it larger">` : ""}
      <div class="ii-title"><b>${h(it.name)}</b>${it.brand ? `<span class="muted">${h(it.brand)}${p?.size ? ` · ${h(p.size)}` : ""}</span>` : ""}</div>
      <button class="icon" aria-label="Close">✕</button></form>
    <p class="small">${p ? '<button type="button" class="link ii-product">Edit product (name, picture, barcodes, unit) …</button>' : ""}
      ${it.url ? ` · <a href="${h(it.url)}" target="_blank" rel="noopener noreferrer">Its page ↗</a>` : ""}</p>
    ${isSplit(it) ? `<div class="ii-count"><span class="ii-place-head">${it.used_up ? "How many left" : "How many"}, in all</span>
      <b class="ii-total">${h(qtyText(it))}</b></div>` : `<div class="ii-count"><span class="ii-place-head" id="ii-count-head">${it.used_up ? "How many left" : "How many"}${shownUnit(it.unit) ? ` (${h(it.unit)})` : ""}</span>
      <span class="ii-stepper"><button type="button" class="ii-less" aria-label="One less">−</button>
        <input type="number" data-f="quantity" min="0" step="any" inputmode="decimal" value="${fmtQty(it.quantity)}" aria-labelledby="ii-count-head">
        <button type="button" class="ii-more" aria-label="One more">+</button></span></div>`}
    ${placesFields(it, inv)}
    ${it.used_up && classOf(it) ? classStockFields(it) : it.used_up ? `<div class="two">
      <label title="Below this, it goes on the shopping list">Keep at least${isSplit(it) ? " (in all)" : ""} <input type="number" data-f="keep_at_least" min="0" step="any" value="${it.keep_at_least ?? ""}" placeholder="none"></label>
      <label title="How many to buy back up to (else the minimum)">Buy back up to <input type="number" data-f="restock_to" min="0" step="any" value="${it.restock_to ?? ""}" placeholder="the minimum"></label>
    </div>` : `<div class="ii-lend">${it.lent_to
      ? `Lent to <b>${h(it.lent_to)}</b>${it.lent_on ? ` on ${h(fmtDate(it.lent_on))}` : ""}. <button type="button" class="ii-returned">It's back</button>`
      : `<button type="button" class="ii-lend-btn">Lend it…</button>`}</div>`}
    <label>Tags <input class="tags-input" data-f="tags" value="${h(it.tags.join(", "))}" placeholder="comma, separated" autocomplete="off"></label>
    ${allTags(it).filter((t) => !it.tags.includes(t)).length ? `<p class="muted small">And from its product or class (change them there):
      ${allTags(it).filter((t) => !it.tags.includes(t)).map((t) => `<span class="tag">${h(t)}</span>`).join(" ")}</p>` : ""}
    <div class="cb-filing ii-papers"><span class="ii-place-head">Documents</span>
      ${(it.related || []).filter((r) => r.kind === "paper").map((r) => `<button type="button" class="cb-chip link ii-open-paper" data-paper="${r.id}"
        title="Open it">📄 ${h(r.title || "Untitled")}</button>`).join("") || '<span class="muted small">None (its manual, warranty, receipt …).</span>'}
      <button type="button" class="link ii-link-paper">+ A document about it…</button></div>
    ${it.used_up ? "" : `<div class="ii-files">${files.map((f) => `<a href="${h(fileUrl(f))}" target="_blank" rel="noopener">📎 ${h(f.name)}</a>`).join(" ")}
      <label class="link small">+ A receipt, manual or photo<input type="file" hidden></label></div>`}
    <p class="ii-foot"><button type="button" class="danger ii-delete">Move to trash</button></p>`;
  if (noteInside) dlg.append(note);
  dlg.classList.toggle("read-only", !canChange(it));
  if (!canChange(it)) for (const c of dlg.querySelectorAll("input, select, .ii-foot button, .ii-lend button")) c.disabled = true;
  if (!dlg.open) dlg.showModal();
}

// Where it is: one place (most things), with + Another place; or, kept in several, each with
// its count, − / +, its own minimum (optional), ✕, and Move some….
function placesFields(it, inv) {
  if (!isSplit(it)) {
    return `<div class="ii-place"><span class="ii-place-head">Place</span>${placeField(inv, it.location_id, 'data-f="location_id"')}</div>
      ${it.location_id ? `<p class="small ii-pl-actions"><button type="button" class="link ii-pl-add">+ Another place</button>
        <span class="muted">(some kept somewhere else too: a second fridge)</span></p>` : ""}`;
  }
  return `<div class="ii-places"><span class="ii-place-head">Places</span>
    ${it.places.map((p) => `<div class="ii-pl${lowAt(p) ? " low" : ""}" data-loc="${p.location_id}">
      <span class="ii-pl-name">${h(placePath(p.location_id) || "A place")}${lowAt(p) ? ' <span class="iv-low small">Low here</span>' : ""}</span>
      <span class="ii-stepper"><button type="button" class="ii-pl-less" aria-label="One less here">−</button>
        <input type="number" data-pq min="0" step="any" inputmode="decimal" value="${fmtQty(p.quantity)}" aria-label="How many here">
        <button type="button" class="ii-pl-more" aria-label="One more here">+</button></span>
      ${it.used_up ? `<label class="ii-pl-keep" title="Below this here, some are moved here from its other places (or, with too few, it's bought)">Keep
        <input type="number" data-pk min="0" step="any" value="${p.keep_at_least ?? ""}" placeholder="—"></label>` : ""}
      <button type="button" class="icon ii-pl-del" title="Not kept here any more" aria-label="Not kept here any more">✕</button></div>`).join("")}
    <p class="small ii-pl-actions"><button type="button" class="link ii-pl-add">+ Another place</button> ·
      <button type="button" class="link ii-pl-move">Move some…</button></p></div>`;
}

// The places in the item window, as the server takes them.
const placesInWindow = (dlg) => [...dlg.querySelectorAll(".ii-pl")].map((row) => ({
  location_id: Number(row.dataset.loc), quantity: Number($("[data-pq]", row).value) || 0,
  keep_at_least: $("[data-pk]", row)?.value === "" || !$("[data-pk]", row) ? null : Number($("[data-pk]", row).value) }));

// For one of a class: the class's minimum in this inventory (any of its products will do).
function classStockFields(it) {
  const cls = classOf(it), st = classStock(it.inventory_id, cls), unit = shownUnit(cls.unit);
  return `<div class="ii-class"><p class="small">Kept up as part of <button type="button" class="link ii-class-open">🧺 ${h(cls.name)}</button>
      (any of its products will do): ${fmtQty(classTotal(it.inventory_id, cls))}${unit ? ` ${h(unit)}` : ""} in all here.</p>
    <div class="two">
      <label title="When the class has fewer than this here, it goes on the shopping list">Keep at least (of all of them)
        <input type="number" data-cf="keep_at_least" min="0" step="any" value="${st?.keep_at_least ?? ""}" placeholder="none"></label>
      <label title="How many to buy back up to (else the minimum)">Buy back up to <input type="number" data-cf="restock_to" min="0" step="any"
        value="${st?.restock_to ?? ""}" placeholder="the minimum"></label>
    </div></div>`;
}

// A class's minimum in an inventory, from the two boxes in el (its keep_at_least and restock_to).
async function saveClassStock(cls, invId, el) {
  const num = (f) => { const v = $(`[data-cf="${f}"]`, el)?.value ?? ""; return v === "" ? null : Number(v); };
  const wasLow = lowCount();
  const r = await api("PUT", `/classes/${cls.id}/stock`, { inventory_id: invId, keep_at_least: num("keep_at_least"), restock_to: num("restock_to") });
  if (!r) return null;
  S.data.class_stock = (S.data.class_stock || []).filter((x) => !(x.class_id === cls.id && x.inventory_id === invId));
  if (r.keep_at_least != null || r.restock_to != null) S.data.class_stock.push(r);
  if (wasLow !== lowCount()) render(); else renderList();
  return r;
}

async function saveItem(id, changes) {
  const it = await api("PATCH", `/items/${id}`, changes);
  if (!it) return null;
  const wasLow = lowCount();
  replaceItem(it);
  if (["keep_at_least", "restock_to", "quantity", "lent_to", "deleted"].some((k) => k in changes) &&
      (wasLow !== lowCount() || "lent_to" in changes)) await refresh();
  if ($("#item-dialog")?.open && Number($("#item-dialog").dataset.item) === id && !("tags" in changes)) openItem(id);
  return it;
}

async function itemChanged(e) {
  const t = e.target, id = Number($("#item-dialog").dataset.item), it = itemById(id);
  if (t.type === "file") {
    const files = [...t.files];
    t.value = "";
    const data = await uploadTo("item", id, files);
    if (data) { replaceItem(data); openItem(id); }
    return;
  }
  if (t.dataset.cf) return saveClassStock(classOf(it), it.inventory_id, t.closest(".ii-class"));
  if (t.matches("[data-pq], [data-pk]")) return saveItem(id, { places: placesInWindow($("#item-dialog")) });
  const f = t.dataset.f;
  if (!f) return;
  const value = f === "tags" ? t.value.split(",").map((x) => x.trim()).filter(Boolean)
    : ["quantity", "keep_at_least", "restock_to"].includes(f) ? (t.value === "" ? null : Number(t.value))
    : f === "location_id" ? (t.value ? Number(t.value) : null) : t.value;
  if (f === "location_id" && value) save(`inventoryPlace${it.inventory_id}`, String(value));
  return saveItem(id, { [f]: value });
}

async function itemClicked(e) {
  const b = e.target.closest("button"), id = Number($("#item-dialog").dataset.item), it = itemById(id);
  if (e.target.matches(".ii-pic") && it) return showLarge(`<img src="${h(e.target.src)}" alt="">`, [it.brand, it.name].filter(Boolean).join(" "));
  if (!b || !it) return;
  if (b.classList.contains("ii-open-paper")) {
    const p = Number(b.dataset.paper);
    if (!paperById(p)) return toast("That document is in a folder you don't see.");
    $("#item-dialog").close();
    return openPaper(p);
  }
  if (b.classList.contains("ii-link-paper")) {
    if (!(S.data.papers || []).length) return toast("No documents yet: add one in Documents first.");
    if (await linkPaperTo(id)) openItem(id);
    return;
  }
  if (b.classList.contains("ii-less") || b.classList.contains("ii-more")) {
    return saveItem(id, { quantity: Math.max(0, it.quantity + (b.classList.contains("ii-more") ? 1 : -1)) });
  }
  const row = b.closest(".ii-pl"), loc = row && Number(row.dataset.loc), inv = inventoryById(it.inventory_id);
  if (b.matches(".ii-pl-less, .ii-pl-more")) {
    await countIn({ item_id: id }, b.classList.contains("ii-pl-more") ? 1 : -1, { location_id: loc }, { quiet: true, inv });
    return openItem(id);
  }
  if (b.classList.contains("ii-pl-add")) {
    const where = await pickPlace(inv, null, { title: `Another place for ${it.name}`, none: false });
    if (!where) return;
    if (placeOf(it, where)) return toast("It's kept there already.");
    return saveItem(id, { places: [...placesOf(it), { location_id: where, quantity: 0, keep_at_least: null }] });
  }
  if (b.classList.contains("ii-pl-del")) {
    const gone = placeOf(it, loc), others = placesOf(it).filter((p) => p.location_id !== loc);
    // (What's there goes to another of its places: the one left, or the one chosen.)
    let to = others[0];
    if (gone.quantity && others.length > 1) {
      const chosen = await choosePlaceOf(it, others, `${fmtQty(gone.quantity)} ${it.name} from ${placePath(loc)} go where?`);
      if (!chosen) return;
      to = others.find((p) => p.location_id === chosen);
    }
    return saveItem(id, { places: others.map((p) => (p === to ? { ...p, quantity: p.quantity + gone.quantity } : p)) });
  }
  if (b.classList.contains("ii-pl-move")) {
    const some = it.places.filter((p) => p.quantity > 0);
    if (!some.length) return toast(`There's no ${it.name} in any of its places to move.`);
    const from = some.length === 1 ? some[0].location_id : await choosePlaceOf(it, some, "Move some from where?");
    if (!from) return;
    const to = await choosePlaceOf(it, it.places.filter((p) => p.location_id !== from), `From ${placePath(from)} to where?`);
    if (!to) return;
    const n = Number(prompt(`How many to move from ${placePath(from)} to ${placePath(to)}?`, fmtQty(placeOf(it, from).quantity)));
    if (!(n > 0)) return;
    const r = await api("POST", `/items/${id}/move`, { from, to, quantity: n });
    if (r?.item) { replaceItem(r.item); render(); openItem(id); toast(`Moved ${fmtQty(r.moved)} to ${placePath(to)}.`); }
    return;
  }
  if (b.classList.contains("ii-class-open")) { $("#item-dialog").close(); return openClass(classOf(it).id, inventoryById(it.inventory_id)); }
  if (b.classList.contains("ii-product")) { $("#item-dialog").close(); return openProduct(it.product_id, inventoryById(it.inventory_id)); }
  if (b.classList.contains("ii-lend-btn")) {
    const who = prompt(`Lend “${it.name}” to whom?`)?.trim();
    if (who) { await saveItem(id, { lent_to: who }); toast(`Lent to ${who}: “Get ${it.name} back from ${who}” is in Waiting.`); }
    return;
  }
  if (b.classList.contains("ii-returned")) return saveItem(id, { lent_to: null });
  if (b.classList.contains("ii-delete")) {
    await saveItem(id, { deleted: true });
    $("#item-dialog").close();
    toast("Moved to trash.", async () => { await api("PATCH", `/items/${id}`, { deleted: false }); await refresh(); });
  }
}

// ---- places, and their labels ----

function openPlaces() {
  const inv = currentInventory();
  const dlg = $("#dialog");
  const draw = () => {
    const places = (S.data.locations || []).filter((l) => l.inventory_id === inv.id);
    dlg.innerHTML = `<form method="dialog" class="dlg-head"><h2>Places in ${h(inv.name)}</h2><button class="icon" aria-label="Close">✕</button></form>
      <p class="muted small">Where things are, inside one another: a room, a shelf in it, a bin on the shelf. Each can have a QR
        label (<em>Label</em>): scanning it with a phone shows what's there.</p>
      <ul class="plain iv-place-list">${placeOptions(inv).map(([id, , depth]) => {
        const l = locationById(id), count = invItems(inv).filter((i) => placeOf(i, id)).length;
        return `<li data-place="${id}" style="--depth: ${depth}">
          <span class="pl-branch" aria-hidden="true">${depth ? "└" : "▪"}</span>
          <input class="pl-name" value="${h(l.name)}" aria-label="Name">
          <span class="muted small">${count || ""}</span>
          <button type="button" class="link pl-inside" title="A place inside this one">+ Inside</button>
          <select class="pl-parent" aria-label="Move it into" title="Move it into another place">${options([["", "Move into…"], ["top", "(the top)"],
            ...placeOptions(inv).filter(([x]) => x !== id && !placePath(x).startsWith(placePath(id) + " ›")).map(([x, n]) => [x, n])], "")}</select>
          <button type="button" class="link pl-label">Label</button>
          <button type="button" class="link danger pl-del">Delete</button></li>`;
      }).join("") || '<li class="muted">No places yet. Start with the rooms (Storage room, Master bedroom), then add what\'s inside each.</li>'}</ul>
      <form class="inline pl-add"><input name="name" placeholder="New place at the top (a room)" required><button>Add</button></form>
      ${places.length ? '<p><button type="button" class="pl-all-labels">Print labels for every place</button></p>' : ""}`;
  };
  draw();
  dlg.onsubmit = async (e) => {
    if (!e.target.matches(".pl-add")) return;
    e.preventDefault();
    const l = await api("POST", "/locations", { inventory_id: inv.id, name: e.target.elements.name.value.trim() });
    if (l) { S.data.locations.push(l); draw(); }
  };
  dlg.onchange = async (e) => {
    const li = e.target.closest("[data-place]");
    if (!li) return;
    if (e.target.matches(".pl-parent") && !e.target.value) return;
    const id = Number(li.dataset.place), changes = e.target.matches(".pl-name") ? { name: e.target.value } : { parent_id: Number(e.target.value) || null };
    const l = await api("PATCH", `/locations/${id}`, changes);
    if (l) { Object.assign(locationById(id), l); draw(); }
    else draw();
  };
  dlg.onclick = async (e) => {
    const b = e.target.closest("button"), id = Number(b?.closest("[data-place]")?.dataset.place);
    if (b?.matches(".pl-inside")) {
      const name = prompt(`A place inside “${locationById(id).name}” (e.g. Shelf 1, Drawer 6)`)?.trim();
      if (!name) return;
      const l = await api("POST", "/locations", { inventory_id: inv.id, name, parent_id: id });
      if (l) { S.data.locations.push(l); draw(); }
    } else if (b?.matches(".pl-label")) printLabels([id]);
    else if (b?.matches(".pl-all-labels")) printLabels(placeOptions(inv).map(([x]) => x));
    else if (b?.matches(".pl-del")) {
      if (!confirm(`Delete “${locationById(id).name}”, and the places in it? What's there stays, with no place.`)) return;
      await api("DELETE", `/locations/${id}`);
      await refresh();
      draw();
    }
  };
  dlg.addEventListener("close", () => { dlg.onsubmit = dlg.onchange = dlg.onclick = null; renderList(); }, { once: true });
  if (!dlg.open) dlg.showModal();
}

// A new place, from an item's details: its name, and where it is (inside the item's place, to
// begin with). Resolves to it, or null.
function newPlace(inv, inside) {
  return new Promise((done) => {
    const dlg = document.createElement("dialog");
    dlg.className = "iv-new-place";
    dlg.innerHTML = `<form method="dialog" class="stack"><h3>A new place</h3>
      <label>Name <input name="name" required placeholder="Shelf 1, Drawer 6, Blue bin"></label>
      <label>Inside <select name="parent">${options([["", "Nothing: it's a room, or the like"], ...placeOptions(inv)], inside ?? "")}</select></label>
      <p><button class="primary" value="add">Add</button> <button value="" formnovalidate>Cancel</button></p></form>`;
    document.body.append(dlg);
    dlg.addEventListener("close", async () => {
      const f = $("form", dlg).elements;
      let l = null;
      if (dlg.returnValue === "add" && f.name.value.trim()) {
        l = await api("POST", "/locations", { inventory_id: inv.id, name: f.name.value.trim(), parent_id: Number(f.parent.value) || null }).catch(() => null);
        if (l) S.data.locations.push(l);
      }
      dlg.remove();
      done(l);
    });
    dlg.showModal();
  });
}

// A sheet of QR labels, one for each place: its name, and an address that opens it here.
async function printLabels(ids) {
  if (!ids.length) return toast("Add some places first (Places…).");
  const { default: qrcode } = await import(`${VENDOR_URL}/qrcode/qrcode.mjs`);
  const label = (id) => {
    const qr = qrcode(0, "M");
    qr.addData(new URL(`${BASE}/#location:${id}`, location.href).href);
    qr.make();
    return `<div class="label">${qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}<div class="name">${h(placePath(id))}</div></div>`;
  };
  const w = window.open("", "_blank");
  if (!w) return toast("Allow pop-ups for this site to print labels.");
  w.document.write(`<!doctype html><meta charset="utf-8"><title>Labels · ${h(currentInventory()?.name || "")}</title>
    <style>body{font:14px system-ui,sans-serif;margin:12mm}.sheet{display:grid;grid-template-columns:repeat(auto-fill,52mm);gap:6mm}
    .label{border:1px dashed #bbb;border-radius:3mm;padding:3mm;text-align:center;break-inside:avoid}.label svg{width:40mm;height:40mm}
    .name{font-weight:600;margin-top:1mm}@media print{.hint{display:none}.label{border-color:#ddd}}</style>
    <p class="hint">Print this page (Ctrl+P), cut the labels out, and stick each on its place. Scanning one with a phone's camera opens it in Entropicide.</p>
    <div class="sheet">${ids.map(label).join("")}</div>`);
  w.document.close();
}

// A place, alone (a label scanned, or #location:<id> opened).
function showPlace(id) {
  const l = locationById(id);
  if (!l) return toast("That place isn't in any inventory you can see.");
  IV.inv = l.inventory_id;
  save("inventory", String(l.inventory_id));
  IV.place = id;
  IV.filter = "";
  if (S.view !== "inventory") setView("inventory"); else renderList();
}

// Opened from a label: #location:<id>.
function openFromLabel() {
  const m = location.hash.match(/^#location:(\d+)$/);
  if (!m) return;
  history.replaceState(history.state, "", location.pathname + location.search);
  showPlace(Number(m[1]));
}
window.addEventListener("hashchange", openFromLabel);

// ---- the page's events ----

async function newInventory(kind) {
  const name = prompt(kind === "home" ? "Name it (e.g. House)" : "Name it (e.g. Pantry, Food storage)")?.trim();
  if (!name) return;
  const inv = await api("POST", "/inventories", { name, kind });
  if (!inv) return;
  IV.inv = inv.id;
  save("inventory", String(inv.id));
  IV.filter = kind === "home" ? "" : IV.filter;
  await refresh();
}

function bindInventory() {
  const list = $("#list");
  // Press and hold a thing (or right-click it): choosing begins, with it chosen.
  // held: a hold just began choosing, so the click that ends it isn't a tap. (The list is
  // redrawn by then, so that click may never come: held is let go of soon after, and at the
  // next press, so it can't swallow a later tap.)
  let hold = null, held = false;
  const stopHold = () => { clearTimeout(hold); hold = null; };
  list.addEventListener("pointerdown", (e) => {
    held = false;
    const row = S.view === "inventory" && !IV.selecting && e.target.closest(".iv-row");
    if (!row || e.button > 0) return;
    const x = e.clientX, y = e.clientY;
    hold = setTimeout(() => { held = true; navigator.vibrate?.(30); startChoosing(Number(row.dataset.item)); }, 500);
    const moved = (m) => { if (Math.abs(m.clientX - x) + Math.abs(m.clientY - y) > 10) stopHold(); };
    list.addEventListener("pointermove", moved);
    window.addEventListener("pointerup", () => {
      stopHold();
      list.removeEventListener("pointermove", moved);
      if (held) setTimeout(() => { held = false; }, 400);
    }, { once: true });
  });
  list.addEventListener("pointercancel", stopHold);
  list.addEventListener("contextmenu", (e) => {
    const row = S.view === "inventory" && e.target.closest(".iv-row");
    if (!row) return;
    e.preventDefault();
    if (!IV.selecting && !held) startChoosing(Number(row.dataset.item));
  });
  list.addEventListener("click", async (e) => {
    if (S.view !== "inventory") return;
    // (The click that ends a press and hold isn't a tap on the thing.)
    if (held) { held = false; e.preventDefault(); return; }
    if (IV.selecting) {
      const row = e.target.closest(".iv-row");
      if (row) {
        e.preventDefault();
        const id = Number(row.dataset.item);
        if (IV.sel.has(id)) IV.sel.delete(id); else IV.sel.add(id);
        return renderList();
      }
    }
    // (A thing's picture opens it, as its name does.)
    if (e.target.matches(".iv-row .iv-thumb")) return openItem(Number(e.target.closest(".iv-row").dataset.item));
    const b = e.target.closest("button");
    if (!b) return;
    const row = b.closest("[data-item]"), inv = currentInventory();
    if (b.dataset.ivJump !== undefined) {
      const to = b.dataset.ivJump === "top" ? $(".notes-bar", list) : document.getElementById(`ivg-${b.dataset.ivJump}`);
      return to?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    if (b.classList.contains("iv-select")) return startChoosing();
    if (b.classList.contains("iv-sel-done")) { IV.selecting = false; IV.sel.clear(); return renderList(); }
    if (b.classList.contains("iv-sel-none")) { IV.sel.clear(); return renderList(); }
    if (b.classList.contains("iv-sel-all")) { for (const it of shownItems(inv, invItems(inv))) IV.sel.add(it.id); return renderList(); }
    if (b.classList.contains("iv-sel-move")) return moveChosen(inv);
    if (b.classList.contains("iv-sel-delete")) return deleteChosen();
    if (b.classList.contains("iv-look")) return openCounter("look");
    if (b.classList.contains("iv-start")) return newInventory(b.dataset.kind);
    if (b.dataset.inventory) { IV.inv = Number(b.dataset.inventory); IV.place = null; IV.selecting = false; IV.sel.clear(); save("inventory", b.dataset.inventory); return renderList(); }
    if (b.classList.contains("iv-new")) {
      return newInventory(confirm("Is it for things used up and bought again (food storage, supplies)?\n\nOK: yes. Cancel: things kept (a home inventory).") ? "stock" : "home");
    }
    if (b.classList.contains("iv-add")) return openCounter("add");
    if (b.classList.contains("iv-use")) return openCounter("use");
    if (b.classList.contains("iv-products")) return openProducts();
    if (b.dataset.filter !== undefined && b.closest(".iv-filters")) { IV.filter = b.dataset.filter; save("inventoryFilter", IV.filter); return renderList(); }
    if (b.classList.contains("iv-places")) return openPlaces();
    if (b.classList.contains("iv-labels")) return printLabels(placeOptions(inv).map(([x]) => x));
    if (b.classList.contains("iv-icon")) return chooseIcon("inventories", inv);
    if (b.classList.contains("iv-rename")) {
      const name = prompt("Rename the inventory", inv.name)?.trim();
      if (name && await api("PATCH", `/inventories/${inv.id}`, { name })) await refresh();
      return;
    }
    if (b.classList.contains("iv-delete")) {
      const n = invItems(inv).length;
      if (!confirm(`Delete “${inv.name}”${n ? `, and the ${n} thing${n > 1 ? "s" : ""} in it, for good` : ""}? This can't be undone. (Your products stay.)`)) return;
      await api("DELETE", `/inventories/${inv.id}`);
      IV.inv = null;
      return refresh();
    }
    if (row && b.classList.contains("iv-open")) return openItem(Number(row.dataset.item));
    if (b.classList.contains("iv-tag-pick")) { IV.tag = IV.tag === b.dataset.tag ? "" : b.dataset.tag; save("inventoryTag", IV.tag); return renderList(); }
    if (b.classList.contains("iv-class")) return openClass(Number(b.dataset.class), inv);
    if (row && b.classList.contains("iv-product")) return openProduct(itemById(Number(row.dataset.item)).product_id, inv);
    if (row && (b.classList.contains("iv-minus") || b.classList.contains("iv-plus"))) {
      const it = itemById(Number(row.dataset.item));
      const at = Number(row.dataset.at) || (IV.place && placeOf(it, IV.place) ? IV.place : null);
      return countIn({ item_id: it.id }, b.classList.contains("iv-plus") ? 1 : -1, at && isSplit(it) ? { location_id: at } : {});
    }
  });
  // ("toggle" doesn't bubble: caught on the way down.)
  list.addEventListener("toggle", (e) => {
    if (S.view !== "inventory" || !e.target.matches?.(".iv-place-line")) return;
    IV.placesOpen = e.target.open ? "1" : "0";
    save("inventoryPlacesOpen", IV.placesOpen);
  }, true);
  list.addEventListener("change", async (e) => {
    if (S.view !== "inventory") return;
    const t = e.target, inv = currentInventory();
    if (t.matches(".iv-layout")) { IV.layout = t.value; save("inventoryLayout", t.value); renderList(); }
    if (t.matches(".iv-tag")) { IV.tag = t.value; save("inventoryTag", t.value); renderList(); }
    // (The line of places along the top: only what's in the one chosen.)
    else if (t.matches(".iv-place-value")) { IV.place = Number(t.value) || null; renderList(); }
    else if (t.matches(".iv-shoplist")) {
      if (await api("PATCH", `/inventories/${inv.id}`, { shopping_list_id: Number(t.value) })) {
        await refresh();
        toast(`What runs low here goes on “${shoppingListById(Number(t.value))?.name}”.`);
      }
    }
    else if (t.matches(".iv-share")) {
      if (await api("PATCH", `/inventories/${inv.id}`, { group_id: t.value ? Number(t.value) : null })) {
        await refresh();
        toast(t.value ? "Shared: everyone in the group sees it, and counts in it." : "It's yours alone again.");
      } else renderList();
    }
  });
}
document.addEventListener("DOMContentLoaded", bindInventory);

// ---- choosing several, to move or delete them ----

function startChoosing(id = null) {
  IV.selecting = true;
  IV.sel.clear();
  if (id) IV.sel.add(id);
  renderList();
}

async function changeChosen(changes) {
  const r = await api("POST", "/items/bulk", { ids: [...IV.sel], changes });
  if (!r) return null;
  await refresh();
  return r;
}

async function moveChosen(inv) {
  const n = IV.sel.size;
  const id = await pickPlace(inv, Number(load(`inventoryPlace${inv.id}`, "")) || null, { title: `Move ${n} thing${n > 1 ? "s" : ""} to`, go: "Move here" });
  if (id === undefined) return;
  const split = [...IV.sel].map(itemById).filter((it) => it && isSplit(it));
  if (split.length && !confirm(`${split.map((it) => it.name).join(", ")} ${split.length > 1 ? "are" : "is"} kept in several places: move all of ${split.length > 1 ? "them" : "it"} to ${id ? placePath(id) : "no place"}?`)) return;
  if (!(await changeChosen({ location_id: id }))) return;
  IV.selecting = false;
  IV.sel.clear();
  renderList();
  toast(`Moved ${n} to ${id ? placePath(id) : "no place"}.`);
}

async function deleteChosen() {
  const ids = [...IV.sel], n = ids.length;
  if (!confirm(`Move ${n} thing${n > 1 ? "s" : ""} to the trash? (The Trash can bring them back.)`)) return;
  if (!(await changeChosen({ deleted: true }))) return;
  IV.selecting = false;
  IV.sel.clear();
  renderList();
  toast(`${n} moved to the trash.`, async () => { await api("POST", "/items/bulk", { ids, changes: { deleted: false } }); await refresh(); });
}

