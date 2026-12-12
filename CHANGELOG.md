# Changelog

What changed, newest first. The Android app has its own versions (1.0.x), shown in
Settings → Troubleshooting.

## Unreleased

- **Striped lists:** every other row of the inventory and the shopping list is a shade darker,
  so it's easier to follow a name across to its count. The shopping list shows the brand before
  the name, as the inventory does.
- **Product classes, for when any brand will do:** put the brands of baking soda in a class
  “Baking soda” and they're counted together, against one *Keep at least* (for each inventory).
  When there are too few, the class goes on the shopping list, not a brand; scanning any of its
  brands counts toward it. Make one from a product's page (Class) or Products (+ New class).
  Shown by category, a class's brands are together, under a line for the class.
- **Tags on products and product classes** (“Gluten Free Baking Mixes”): everything of them has
  the tags, in every inventory. Tap a tag on a row, or choose one above the list, to see only what
  has it. Class and Category on a product's page are drop-down lists now. The shopping list shows
  tags too.
- **One thing in several places** (Fresca in two fridges): + Another place in its window. Each
  place has its own count, and optionally its own minimum; below it, the shopping list says what to
  move there from its other places (and what to buy if they can't spare enough). By place, it's
  under each; − asks which place. Things in one place are unchanged.
- **The minimum on the inventory list:** each thing's row shows its Keep at least (and Buy back up
  to): grey, or red with “Low” when it's below.
- **📷 Scan on the shopping list:** scan a barcode to put its product on the list, making a new
  product if need be. Products needn't be in any inventory (bagels): bought, they're just ticked off.
  Every line on the list has − / + for how many to get: what's running low starts at what its
  minimum works out to, and can be changed to buy more or fewer (until some are counted in).
- **A class's shop link:** a class on the shopping list (any brand of baking soda) has the shop
  link of one of its brands, when one has one, to order it there.
- **Several categories:** a product or class can be in more than one (Strawberry jam: Sandwiches
  and Preserves), chosen from a drop-down list of checkboxes (with a box to find or add one). By
  category, it's under each.
- **Tag suggestions:** typing in a Tags box (a thing's, product's, class's or document's) suggests
  the tags you have that match.
- **Inventory windows:** tap a thing's picture (in its window) to see it larger; a click outside a
  thing's, product's or class's window closes it.
- **Inventory's line of places folds away:** tap 📍 above it; on a phone it starts folded, showing
  just the place chosen.
- **Folders of links on the toolbar:** star a folder in Links and it's a menu on the toolbar of
  the links in it. Folders can have icons too.
- **A full PDF viewer:** PDFs open in pdf.js's complete viewer (the one Firefox has): page number
  and count, search, thumbnails and outline, zoom, rotate, print, and proper text selection; Copy
  as quotation, Notes and quotation links to a page work in it. (Its files are in
  static/vendor/pdfjs-viewer; the old page-drawing code and static/vendor/pdfjs are gone.)
- **Notes about documents:** 📝 Notes in the viewer opens a document's note, or starts one (in the
  main window, beside a document's own window). A document's page lists its notes; a note lists its
  documents, with + A document….
- **A document's citation:** how to cite it, on its page (and found by search); Copy as quotation
  gives it as the source.
- **Copy as quotation:** text selected in a PDF can be copied with where it's from (the document,
  file and page, and a link that opens it at that page): ❝ beside the selection, its right-click
  menu, or Ctrl+Shift+C.
- **Open in PDF viewer:** ↗ PDF viewer in the file viewer's bar (and in a document's menu, and on a
  PDF on its page) opens a PDF in the browser's or device's own PDF viewer.
- **Copy text from PDFs** in the file viewer: their text can be selected now. A file clicked on a
  document's page opens in the document's own window, at that file.
- **Documents open in a window of their own** (on a computer): one per document, beside the main
  window, with ⓘ Details for its page. Settings → Documents (each device) keeps them in the main
  window instead, as on phones.
- **Documents on task rows:** a task's (or project's) row shows the documents it's about; clicking one
  opens the document, not the task (📎 opens the task's files). Ctrl-A picks every document shown.
- **Several documents at once:** Ctrl-click and Shift-click pick documents (on a phone, Select in a
  document's menu); their menu makes a task for each, or one task about them all, and stars, moves,
  files or trashes them together. Dragging one drags them all.
- **Starred documents:** ☆ on a document stars it, for you alone; ★ Starred lists them.
- **Documents browse like folders:** a folder (and the top) lists its folders and what's filed right
  in it, with ↑ Up to go back; filters and search still look deeper. A document's picture opens
  its file. Drag documents and folders onto folders to move them (Ctrl: file it there too), and
  drop files from the computer in to make documents.
- **Tasks about a document:** from a document's page or menu, make a new task about it (quick add
  works) or link a task or project you have. Tasks and projects list their documents, under
  Documents in their details, with + A document… to link one from there.
- **Documents: just folders, no drawers.** Folders hold folders as deep as you like, and the open
  folder's folders are listed first, to open. Right-click (or press and hold) a folder to open,
  rename, move, share or delete it, or make a folder inside; any folder can be shared, not only one
  at the top. A document's menu opens it, views its files, renames it, moves it to another folder,
  files it in one more, takes it out of the open folder, or moves it to the Trash. ＋ New folder
  makes one in the open folder.
- **File cabinet is now Documents,** and what's in it are documents.
- **PDFs from other apps:** 📄 Capture PDF asks the phone (or computer) for a PDF, so a scanner
  app can hand one straight back; on a computer, a PDF's Open with → Entropicide makes it a
  document. See Help → Getting PDFs in from other apps, and docs/integration.md.
- **Your data's download includes documents and inventories** (with their files and pictures).
- **Files are kept on disk,** beside the database, each once, instead of inside it; nightly
  backups share them too, so each backup costs only what's new. The full backup download is
  now a .zip of the database and its files. (Moved over by itself on the first start.)
- **Papers related to inventory things:** a paper (a manual, a warranty, a receipt) can be tied to
  the things it's about; a thing's details list its papers, to open.
- **File cabinet:** a place for papers worth keeping, in drawers and folders. Add a paper's files, or
  scan its pages with the phone's camera into one PDF; give it the date on it, who it's from, tags and
  notes. A paper can be filed in more than one folder at once (one paper, not copies), and notes and
  journal entries can be filed beside them. *Renews on* adds a reminder task ahead of time, and *Keep
  until* lists what can be shredded. Drawers can be shared with a group. The phone's Share menu can
  put things straight into it.
- The logo at the top left is a link to Entropicide: hold it (or right-click it) to open Entropicide
  in another window. A plain tap goes to Focus.
- In the Inventory list, a thing's brand comes before its name (Progresso Beef & Vegetable Soup), not under it.
- **AVIF pictures** can be a product's picture, and are shown like other pictures when attached.
- **The Inventory page's place filter is the line of places** (Room, Unit, Shelf …), in place of
  the long scrolling bar of every place and the 📍 button, which was hard to read in the dark theme.
- The filters show only what applies to an inventory: Low where things are used up, Kept and Lent
  where things are kept.
- ⚡ on the Shopping list is easier to see in the light theme (off, grey; on, in an amber box).
- **Choosing a place is one line of buttons:** Room [Garage|Storage], Unit [1|2|3], Shelf [1|2|Top],
  each level appearing as you tap, instead of the long tree. + adds the next one (“Shelf 5”).
- Tapping a thing's picture in the Inventory list opens it, as its name does (and on the Shopping
  list, a product's picture opens the product).
- **Notes search finds plurals too** (“pretzels” finds a Pretzel recipe), as task search does.
- The sidebar under Projects is now Shopping, Inventory, Notes, Journal, Timeline, Shared, Review,
  Links, Logbook and Trash.
- On the Shopping list, a product with a shop link has it right there (“walmart.com ↗”), and tapping
  a product's name opens its page. The Inventory list has both too (*Product*, and the shop link).
- **Task search finds plurals too:** “pretzels” finds “Buy pretzel rods”, “dish” finds “Wash the
  dishes”, as the inventory's search does. (A /regex/ search is still exact.)
- **Shopping, a page of its own:** what's running low in your inventories is on it by itself, and
  you can add anything else: a one-off (gum drops) or a product (which goes into its inventory
  once bought). Mark anything ⚡ critical: it's listed first, shows in Focus too, and turns
  Shopping in the sidebar red. Lists can be shared with a group, and you can keep more than one.
  The old “Shopping: …” projects and their “Buy …” tasks are gone (they're in the Trash).
- **A product's barcode, to scan:** *View* beside each barcode on a product's page shows it large,
  as a barcode that can be scanned. Tapping a product's picture shows it larger too.
- **Look it up at a shop:** beside a product's *Its page at a shop*, buttons search Google, Walmart and
  Amazon for it.
- **Inventory search finds plurals:** "pretzels" finds Pretzel (and "berries" Blueberry, "boxes"
  Box), and the words can come in any order.
- A task with a checklist shows the whole checklist in lists, not just its first lines.
- **Which version:** Settings → Troubleshooting says which version of Entropicide is running (its
  commit and date).
- **Fixed:** in the app, Back could still close it, straight after opening or on a second press in
  a row (Chrome lets Back skip steps a page adds by itself). It now uses Chrome's CloseWatcher,
  made for this, where there is one.
- **Back closes things:** on a phone, Android's Back button (and a browser's) closes the open
  dialog, the sidebar, a task's details or a note, one at a time, instead of leaving the app. From a
  project (or a timeline) it goes back to where you opened it from; in the app, Back never leaves: on a
  main screen it slides the sidebar in, and closes it again.
- **Shortcuts on the toolbar:** *☆ Add to the toolbar* on a project, journal or inventory puts a
  button at the top that goes straight to it.
- **Icons of their own:** give a project, journal or inventory an icon (pick one, any emoji, or
  upload an SVG),
  shown in lists, titles and on its toolbar button.
- **Look up** (beside Add and Use, which are shorter now): scan something to open its details,
  without counting anything.
- **Choose several things** (press and hold one, then tap more, or *Select*) to move them all to a
  place, or put them in the trash (it asks first; Undo brings them back).
- **Choosing a place** shows the whole tree, with how many things are in each place, and a box to
  find one; the choice shows its whole path.
- **Only what's in a place:** *📍 A place…* on the Inventory page, or 📷 to scan the place's label.
- **A bar to jump along a long inventory**, by place, category or letter (A–Z now has letters).
- − and + beside the count in a thing's details.
- The Queue no longer shows an inventory's shopping list when there's nothing on it to buy.
- **Photos of products are taken in the app** (with *From gallery* for one you have), not in the
  phone's camera app, which could lose the photo if you took your time.
- **Places show their whole path** in every list (Garage › Shelf unit 2 › Shelf 1), so one Shelf 1
  can be told from another.
- In Add a product, **Next** is at the top, and how many to add has − and + beside it.
- **Things with no barcode:** the scanner has *Something new with no barcode…*, straight to what it is (and *It has no barcode* in Add a product is a proper button).
- **Any kind of barcode:** besides UPCs, the scanner reads Code 128, 39 and 93, ITF, Codabar, QR, Data Matrix, PDF417 and Aztec, and a code with letters (TOOL-0042) works typed or scanned. (Names are looked up online only for UPCs.)
- Adding a new product from the scanner ends with **Save, and add** and how many (not just one), and each count says **Go to item** beside Undo.
- **Scan a place's label to put something there:** 📷 beside every choice of place (a thing's details, adding a product) reads the place's QR label and chooses it.
- Inventory places, categories and things sort naturally: Shelving unit 2 before Shelving unit 10.
- **Inventory, easier:** what a thing *is* and how many you have are kept apart now.
  - **Products** hold what a thing is: its name, brand, size, barcodes, picture, link, category and
    unit. They're one catalog for all your inventories, so a barcode scanned once is known in every
    inventory. Your existing things each became a product, keeping their barcodes and photos.
  - **＋ Add to inventory** and **− Use** open the camera straight away. Each barcode read adds one
    (or takes one away) at once, with a beep, so you scan can after can with no taps in between, with
    Undo for the last one. A box under the camera takes a typed barcode or name instead.
  - **Add a product** is a short wizard (barcode → what it is → details). It runs by itself when you
    scan a barcode nothing has, asks where it goes, then goes back to scanning with one added.
- **Looking up new barcodes, better:**
  - The lookup fills in the name, brand, size and a picture (taken automatically). Names that come
    back in ALL CAPS are written normally, and the brand is taken out of the name wherever it appears:
    "CAMPBELL'S SOUP CREAM MUSHROOM" becomes "Soup cream mushroom", brand "Campbell's". A name found
    with no brand gets one of your own brands when it's in the name ("Stove Top Chicken Stuffing",
    with Stove Top a brand you have, is "Chicken stuffing", brand Stove Top).
  - **Paste a Walmart product link** (or share it from the phone) and its name, brand, size and
    picture fill in.
  - **With a Serper key** (Settings → Inventory, free at serper.dev) each new barcode's Walmart page
    is found by itself. Without one, *Find it on Walmart* searches Google for that barcode on walmart.com only.
  - Settings → Inventory walks you through getting a Serper key, and **Test the key** checks it.
- **Unit and category are choices** you tap (cans, boxes, bags …), not something to type each time.
- **Fixed:** on the phone, choosing a category while adding something no longer blanks what you'd
  typed. The wizards keep what's typed, even if the app reloads.
- Things used up no longer offer receipts and manuals; things kept still do.
- **Notes:** a new page for anything worth keeping that isn't a task. Notes have a title,
  formatted text (bold, italic, underline, strike, fonts, headings, lists, quotes, links),
  pictures you can place and drag anywhere in the text, and other files. Give them categories,
  each in its own colour, plus tags and an area; link them to tasks and projects (which show
  their notes); pin the important ones. Sort by when they were written or last edited, filter by
  category, tag and what they have, and search with phrases, `-word`, `#tag`, `cat:`, `has:picture`,
  `before:` and more. They save as you type, offline too.
- **Journals:** tick *Journal entry* on a note to put it in a journal, at a point in time: a day
  and a time (now, unless you change it), as many entries in a day as you like. The Journal page
  reads each journal in order, under its months; keep as many as you like.
- **Share to notes:** Settings → Sharing to Entropicide can send what you share from your phone
  (photos especially) to a new note, or as a new entry in a journal, instead of the Inbox; or
  **ask each time**, offering the Inbox, a new note, or a new entry in each journal.
- **Make it a note:** a task can become a note (right-click it, or the button in its details),
  with its notes, tags, files and links.
- The Trash no longer says "Nothing here" when it only holds projects or notes.
- **Convert to project:** right-click a task (or open it) → *Convert to project*. The project
  takes its name, notes, area, due date, priority, star, tags and files; what it was blocked by
  and related to, and what waited on it, move to the project; and its checklist lines can become
  the project's tasks.
- **Projects get tags, files, Blocked by and Related to,** like tasks. A project's tags count for
  all its tasks (in the tag filter), its files show in each task's details, and while it's blocked
  none of its tasks show in the Queue or Focus. Tasks can be blocked by, and related to, projects too.
- **Project priorities:** drag a project's ↕ on the Projects page to raise or lower it, as for
  tasks; higher ones come first.
- **A right-click menu for projects** (press and hold on a phone): set its status (Active,
  Someday, Later, Completed) in one click, its area, priority and tags, star it, make it
  sequential, open it or move it to the trash.
- **A tidier sidebar:** projects are no longer listed there; *Projects* (with how many are active)
  opens their page.
- **Today's calendar** in Focus leaves out events that have already ended.
- **Editing pictures in notes:** click a picture to crop it (drag a box over the part to keep),
  turn it, fade it with the ◐ slider, or put it **behind the text**. The original is kept, so a
  crop can be changed or undone later (*Original*).
- **Formatted notes on tasks and projects,** in the same editor as notes: bold, italic, headings,
  lists, links, and pictures placed in the text (cropped, turned, faded, behind the words), instead
  of typing Markdown. Notes written before are converted as they were shown.
- **Real checklists:** the ☐ button makes one, in a task, project or note; tick items in the
  details, on a task's row, in Focus mode, or on a note's card.
- **Vim keys edit the HTML:** with Settings → Notes editor → Vim, text opens as its HTML (one block
  to a line), for tasks, projects and notes alike; `:check` ticks a checklist item, `:item` adds one.
  *</>* in the toolbar switches between the formatted text and its HTML on any device.
- **Subprojects:** a project can be a part of a bigger one (*New subproject…*, *Move into*, or *Part
  of* in its details). The Projects page shows them as a tree that folds away. A project that's
  waiting, or in Someday or Later, holds back everything in it. On a project's page its tasks and
  subprojects are in one order you drag; a sequential project takes them one at a time, a
  subproject's tasks showing when its turn comes. A task converted to a project inside one becomes
  its subproject, in the same place.
- **Change what something is:** a note can become a task or a project (at the bottom of the note),
  and an empty project a task or a note, keeping its title, text, tags, files and links. Converting
  a task now keeps it the same item, so links to it, and what waited on it, simply stay.
- Moving a task into a project that waits on it, or a project into one it waits on, is refused (it
  could never finish).
- **Drawing:** ✎ in the editor's toolbar draws a picture into a note, task or project: a
  **Sketch** (pen and ink, in six colours and three sizes, with an eraser and undo; it follows a
  stylus's pressure) or a **Diagram** (boxes, arrows, shapes and words, with Excalidraw built in).
  They're placed like any picture, and *Edit drawing* opens them again to carry on.
- **Fixed:** in an inventory, pressing Enter after typing a name or barcode did nothing (and so did
  a USB or Bluetooth barcode scanner, which presses it too). There's also a ↵ button beside Scan.
- Keyboard shortcuts work with capitals too (N as well as n), so Shift or Caps Lock doesn't stop them.
- **Go to a task's project:** the project's name on a task's line is a button to it, and the
  right-click menu has *Go to project*.
- Settings → Weather finds places by ZIP or postcode (84081: West Jordan, Utah), and Settings no
  longer lists your largest attachments, just how much space they use.
- **Weather on Focus:** beside Today, an icon and the temperature now; beside Tomorrow, its
  forecast and high/low; pointing at (or tapping) either shows the week, with each day's chance of
  rain or snow. Settings → Weather says where (a town, or your location), in °F or °C;
  from Open-Meteo, asked by the server.
- **Adding from the phone feels quicker:** an open Entropicide shows a task added from the phone's
  notification or tile (or Alexa, or another app) within half a minute, and at once when you switch
  to it. **Android app 1.0.9** says “Adding …” the moment you send it, keeps its connection for the
  next one, and sends tasks left waiting for a connection along with the next one that gets through.
- **Focus's calendar:** today's and tomorrow's events side by side, one line each, the time first
  (which calendar each is from only when there's more than one). − makes an event small, as not
  one to focus on; + beside the day brings them all back. The same on every device (an open one
  catches up within half a minute).
- **Inventory:** keep track of food storage, supplies and things around the house, alone or
  shared with a group. Each thing has a name and brand (looked up from its barcode), a category,
  where it's bought and a link to it there. Count things in and out by scanning their barcodes (type 12, scan: 12
  cans added), with the camera or a barcode scanner; a new barcode asks once what it is. Things
  used up get a minimum, and below it “Buy …” goes on the inventory's shopping list; things kept
  have a place (nested places, with printable QR labels that open them) and can be lent.
- **Groups:** Settings → Groups makes a group (a family, a club) of people with an account here,
  invited by username, each an owner, editor or viewer.
- **Sharing:** share a project (and everything in it), a journal (and every entry), or a single
  task or note with a group. 👥 marks what's shared, *by Ann* who made it, and **👥 Shared** in the
  sidebar lists it. A shared task can be given to someone (in their lists alone, with a
  notification and its reminders) or left for anyone; your star, area and order stay your own.
  Viewers only look. Changes by others show within 30 seconds; two edits of a note at once keep both.
- **Projects use the same lists as tasks:** Inbox, Queue (what was Active), Soon, Waiting,
  Scheduled, Someday and Later, or Completed. Moving a project further off takes its tasks and
  subprojects with it (unless they're further off already), and moving it nearer brings them back;
  any can then be moved nearer on its own. A task added to a project starts no nearer than it.
- **A project's start date:** one still to come puts it, and what's in it, in Scheduled until then.
- **Lists by project:** a list's tasks come under their project, with the list's projects shown
  too (Settings → Lists turns that off on a device, leaving each project's name as a heading).
- **Fixed:** the Vim editor stayed light in dark mode.
- **Weekly review:** *Review* in the sidebar walks you through GTD's weekly review: empty the
  Inbox and loose notes, look over what's overdue, waited for and coming up, then each project due
  for a look (stalled ones flagged), and Someday and Later. Projects come up every week by default
  (or every 2 or 4 weeks, or never), and a weekly reminder can be set in Settings.
- **A project's completed tasks and subprojects** are listed at the bottom of its page, under
  *Completed* (folded away until opened; it stays open on that device). Untick one to reopen it.
- **Timelines:** mark tasks, projects, notes and journal entries as **waypoints** (⚑) and see them
  on a line through today: what's done behind, what's coming ahead. *Timeline* in the sidebar for
  all your tasks and projects, one for each project and each journal, or everything dated.
  Waypoints also line up in a strip across the Notes and Journal pages, to jump to.
- **Notes as a list, by category,** as well as cards; long pages draw as you scroll, so many
  notes (and pictures) stay quick.
- **Archive notes:** out of the way, off the Notes page, but still found by search (and listed under
  *Show → Archived*).
- **A right-click menu for notes:** category, tags, pin, waypoint, archive, make it a task or
  project, trash.
- **Text sizes:** a size list in the editor (Small, Normal, Large, Larger, Huge), for the words
  selected or what you type next, in tasks, projects and notes alike.
- **Search tasks like notes:** all the words, anywhere (title, text, tags, project, files,
  people), `"a phrase"`, `-word`, `#tag`, `project:`, `area:`, `in:queue`, `is:overdue` /
  `blocked` / `focus`, `has:checklist` / `file` / `reminder`, and `before:` / `after:` / `on:today`
  by its due (or start) date. `/regex/` still works. Notes' dates take `today` and `yesterday` too.
- **Fixed:** a project moved to the trash took only itself, leaving its tasks in the Queue; now
  everything in it goes too (listed under it in the Trash) and comes back with it. Deleting a
  project for good no longer leaves its subprojects behind.

- **Priority by dragging:** each task's ▲/▼ is now one ↕: press and drag up to raise the
  priority, down to lower it, and let go to set it. The row stays put until then, so it no
  longer jumps away between clicks.
- **A quicker right-click menu:** Move to and Area are rows of buttons at the top (one click
  instead of a submenu), then Priority, Tag and Defer, then Open, Focus timer, Star, Complete
  and Duplicate.
- **Android app 1.0.5:** the Add task tile's box shows its text light on dark in dark mode
  (it was black on dark grey).
- The compass symbol, in grey bas-relief, now sits faintly behind every page.
- **Remind me** can now be a day to three months before the due date, as well as a time; it
  sits under Due, and either kind moves when the due date does.
- **A tidier task editor:** on the right, where it belongs (project, area, tags), then **When**
  (Starts, Due, Remind me, Repeat), then **More** (priority, time, energy, blocked by), folded
  away unless one is set. Starts is always there: a future start date schedules the task by
  itself, and clearing it puts it back in the Queue. ★ Focus moved to the top.
- **Repeat on certain days of the week:** Mon, Wed and Fri, say, with a button for each day
  under Repeat, or `every mon, wed and fri` when adding.
- **Repeat on a weekday of the month:** the first Monday, the second Tuesday, the last Friday
  (`every first monday`, `every last friday of the month` when adding).
- **Alexa:** a ready-made skill in `alexa/` ("Alexa, tell Entropicide to add buy milk tomorrow",
  "… what's due today", "… I finished call the dentist"), run on your own server with
  `sudo ./alexa/install.sh`; see docs/alexa.md.
- **Related to:** link tasks that belong together, both ways, without either waiting on the other
  (in a task's details, under More). Click one to open it; rows show 🔗 and how many.
- **Add tasks from other apps:** Settings → Add from other apps makes a key for an Alexa skill,
  Home Assistant, an iPhone shortcut or a script, which sends the task's text to `/api/add`
  and has it read like quick add. A key can also be allowed to read your lists
  (`GET /api/read/focus`, `/queue`, …), with a sentence ready to say: "Focus has 3 tasks: …",
  and to complete them by what they're called (`POST /api/complete` with "call the dentist";
  it can check first, and asks which when several match).
  See docs/api.md.
- **People in tasks, from Google Contacts:** the Google connection can now keep a read-only copy
  of your contacts. Type `@Mom` in quick add (it suggests names) or add people in a task's
  details; the name shows on the task, and the details have their numbers to call or text, their
  email and a map of their address. Already connected? Settings → Google Calendar → Reconnect,
  and tick Google Contacts. (Site owners: enable the People API and add the
  `contacts.readonly` scope; see docs/google-calendar.md.)
- **New task** from the installed app's icon: right-click it in the taskbar or dock (or
  press and hold it on Android) to open the app ready to type a task.
- Choosing another list in the sidebar now closes the open task's details.
- A task's "Created" date was the UTC one (a task made in the evening said "Tomorrow").
- **Expiry dates are gone** (the Expires field, the Expiries list, its notices and the
  `expires …` quick-add word): Start, Due and a reminder before the due date cover the same ground.

## 0.1.0 (2026-11-01)

The first public release.

- **Renamed** from Todo to **Entropicide**, with a new logo. Existing installs move over by
  themselves: `deploy/install.sh` moves `/opt/todo` to `/opt/entropicide` (after a backup), and
  sign-ins, saved device settings, old backups and older Android apps keep working.
- **Runs anywhere:** a container image and `docker-compose.yml`; the site's address, the
  Android app's package and the operator's details are settings rather than built in.
- Add tasks from the phone without leaving the app you're in: a reply-in-place notification and
  a Quick Settings tile (Android app 1.0.4), read like quick add, and kept until there's signal.
- Reminders: ✓ Done from the notification, and quiet hours.
- Attachments open in a viewer over the task (pictures, PDFs, text).
- Search takes regular expressions (`/pattern/`).
- An App log (Settings → Troubleshooting) of shares and Android app launches.
- Security: sign-in throttling also per address across usernames; framing and referrer
  headers; the Android app asks before connecting to an account.
- Licensed under the AGPL-3.0; the name and logo are trademarks (TRADEMARKS.md).
