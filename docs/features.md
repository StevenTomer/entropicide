# Feature tour

The in-app **Help** (sidebar, or press `?`) explains every list and feature with examples.
In brief:

- **Lists:** Inbox, Focus, Queue (GTD's *next actions*), Soon, Later, Someday, Waiting, Scheduled,
  Recurring, then All. **Focus** shows starred tasks
  plus anything due today or overdue.
  **All** shows every open task, grouped by list (except repeating tasks' next copies, which
  stay in Recurring). The **Logbook** is grouped by the day each task was completed.
- **Scheduled** tasks move to the Queue on their start date.
- **Repeating** tasks follow the calendar, not your completions: when one copy's start
  date arrives, the next copy appears in **Recurring** (a list of its own, so Scheduled
  holds only one-off tasks). **If missed** decides what happens to
  an unfinished copy once the next one starts: *keep* it open alongside the new one
  (e.g. register the van) or *replace* it, logged as Missed (e.g. load the dishwasher).
  Editing the newest copy's dates changes the schedule from then on; editing an older
  copy moves only that one. Set Repeat to Never, or trash every copy, to stop it.
  Repeat can be daily, weekdays, weekly, monthly, yearly, on certain days of the week, or every
  N days, weeks, months or years, or a weekday of the month (quick add: `every 6 weeks`,
  `every 3 months`, `every monday`, `every mon, wed and fri`, `every last friday`).
  Adding a task while viewing Recurring makes it repeat weekly from tomorrow; the editor
  opens on Repeat so you can change that.
- **Projects** have a page of their own (the sidebar just counts them), sorted by priority, which
  you drag with each project's ↕ as for tasks. They can be *sequential*, so only their first action
  shows in the Queue, and have tags (which count for all their tasks), files (shown in each task's
  details), Blocked by (holding back all their tasks) and Related to. They're in the same lists as
  tasks (Inbox, Queue, Soon, Waiting, Scheduled, Someday, Later) or Completed, and moving one further
  off takes its tasks along (each can be moved nearer again); a start date schedules it, and them.
  A list's tasks come under their project, and (a setting) projects show in the lists too.
- **Subprojects:** a project can be a part of a bigger one, at any depth (*New subproject…*,
  *Move into*, or *Part of* in its details); the Projects page shows them as a tree that folds. A
  project that's waiting, or in Someday or Later, holds back everything in it. On the project's
  page, tasks and subprojects are in one order you drag; a sequential project takes them one at a
  time, a subproject's tasks showing when its turn comes.
- **Convert to project:** a task that turns out to be bigger becomes a project with its name,
  notes, dates, tags, files and links; its checklist items can become the project's tasks.
- **Change what something is:** tasks, projects and notes are one kind of thing underneath, so a
  note can become a task or a project, and an empty project a task or a note, keeping its title,
  text, tags, files and links.
- **Notes** (a page of their own): formatted text (bold, italic, underline, strike, fonts,
  headings, lists, quotes, links) with pictures placed and dragged anywhere in it (cropped,
  turned, faded, or put behind the words), drawings (✎: a pen-and-ink sketch, or a diagram of
  shapes, arrows and words), other files,
  a title, a category (each with a colour, which the note shows in), tags, an area, and links to
  tasks and projects (which show their notes). Pin the important ones; sort by last edited,
  newest, oldest, title or best match; filter by category, tag, area, and pinned / pictures /
  files / web links / linked tasks. Search looks in titles, text, tags, categories, file names
  and linked tasks, with `"phrases"`, `-word`, `#tag`, `cat:`, `journal:`, `area:`, `has:`,
  `is:pinned`, `before:` / `after:` / `on:`. Saved as you type, and offline too. A task can
  become a note. Stored as cleaned HTML (`richtext.py`).
- **Icons and toolbar shortcuts:** projects, journals and inventories can have an emoji icon, and
  a toolbar button that goes straight to them. Android's Back closes the open dialog, sidebar or
  details before it leaves the app.
- **Inventory:** food storage, supplies and household things, shareable with a group.
  - **Products:** a catalog of what things are (name, brand, size, barcodes, picture, link,
    category, unit), shared by all your inventories.
  - **Add a product:** a wizard that looks a new barcode up and fills in the name, brand, size and
    picture. The sources are Open Food Facts, UPCitemdb, and Walmart's product page, found through
    Serper with a key or pasted or shared as a link. ALL CAPS names are tidied.
  - **Add to inventory / Use:** scan (camera, or a USB/Bluetooth scanner) or type a name, set the
    count, done.
  - **Running low:** below its minimum, a thing is on the Shopping page by itself.
  - **Classes (any brand will do):** products that are all as good as each other (baking soda,
    soy sauce) are counted together against one minimum per inventory; the class, not a brand,
    goes on the shopping list, and ticking it off asks which brand came (or scans it).
  - **Tags** on things, and on products and classes (which everything of them has); the list
    can be narrowed to one tag. Tags are suggested as they're typed.
  - **Categories:** a product or class can be in several; by category, it's listed under each.
  - **Several places:** a thing can be split across places (two fridges), each with its count and
    an optional minimum; the shopping list says what to move between them, and what to buy.
- **Documents** (a file cabinet): papers (PDFs, photos, scans made into one PDF, PDFs captured
  from other apps or opened with Entropicide) with the date on them, who they're from, tags and
  notes, in drawers and folders; a document can be in several folders (links, not copies), and notes and journal entries can be filed too. Renewal reminders become tasks;
  "keep until" lists what can be shredded. Drawers are shared with groups.
- **Shopping:** a shopping list (shareable, one or several) with what's low in your inventories,
  one-offs and products you add (typed, or 📷 scanned; a product needn't be in any inventory);
  ⚡ critical things are in Focus too and turn Shopping red; ticking
  one off counts it into its inventory.
  - **Places and lending:** nested places with printable QR labels; lending, with a Waiting task
    to get it back; receipts and manuals for things kept.
- **Groups and sharing:** people with accounts on the same server, in groups (a family, a club),
  invited by username, each an owner, editor or viewer. Share a project (with everything in it), a
  journal (every entry), or a single task or note; give a shared task to someone or leave it for
  anyone; each person keeps their own star, area and order. Others' changes show within 30 seconds,
  and two edits of a shared note at once keep both versions.
- **Weekly review:** a guided GTD review (get clear, get current, each project due, Someday and
  Later), with a review interval per project, stalled projects flagged, and a weekly reminder.
- **Timelines:** tasks, projects, notes and entries marked as waypoints (⚑) on a line through
  today (done behind, coming ahead): for everything, a project, or a journal; or everything dated.
  Waypoints also make a strip across the Notes and Journal pages to jump to.
- **Notes** also show as a list by category, draw a batch at a time as you scroll, can be archived
  (still searchable) and have a right-click menu.
- **Journals:** a note ticked as a journal entry belongs to a journal, at a point in time (a day
  and, if you like, a time; any number in a day). The Journal page reads them in order, under
  their months. As many journals as you like.
- **Areas** (Work, Home, …) filter the whole app from the sidebar dropdown: tick one or several
  (or *No area*); none ticked shows everything. New tasks go in the first area ticked. Each can have an
  SVG icon (Settings → Areas: upload a file, or give a URL to download it from), shown before
  its tasks. Icons are cleaned of scripts and external links when saved; URLs must be on the
  public internet.
- **Quick add:** `Call Bob #phone !waiting +work !2` adds the tag *phone*, puts the task in
  Waiting, in the *Work* area, with priority 2. `!focus` stars it; `+side` is enough for
  *Side Projects* if no other area starts that way. Typing `#`, `!` or `+` suggests the choices.
- **Dates in quick add:** `Call dentist tomorrow 3pm`, `Gym mon 7:30am`, `Renew passport in 2 weeks`,
  `Taxes due apr 15`. A date or time is when the task starts: a later one puts it in Scheduled
  until then. After `due` or `by` it's the due date. `today` alone stars the task (Focus).
  Understood: today, tonight (6 pm), tomorrow, weekdays (`fri`, `on sat`, `this fri`, `next fri` =
  Friday of next week), `next week`/`next month`, `this weekend`, `in 3 days`/`2 weeks`/`a month`,
  `nov 5`, `5 nov`, `11/5`, `2026-11-05`; times `3pm`, `3:30 pm`, `15:00`, `noon`, `at 3`.
  A line under the box shows how it was read before you press Enter.
- **Formatted notes** on tasks and projects, in the same editor as notes: bold, italic, underline,
  strike, sizes, headings, lists, tickable checklists (in the details, on the row, in Focus mode), quotes,
  links and pictures placed in the text; or edit the HTML directly. Titles take a little Markdown.
- **Vim keys** (Settings → Notes editor, per device), editing the text's HTML, with `:check` to
  tick a checklist item and `:item` to add one: CodeMirror 5.65.21 with its Vim
  keymap, served from `static/vendor/codemirror` (MIT; loaded only on devices that choose it).
- **Attachments**: add files to a task from its details (button, drag and drop, or paste an image);
  up to 25 MB each, 1 GB per user, stored in the database. Pictures, PDFs and text open in a
  viewer over the task (PDFs drawn with pdf.js); anything else downloads.
- **Search** filters the list by title and notes; `/regex/` for a regular expression.
- **Priority** is a number, 0 by default (negative pushes a task down); rows are tinted red above 0
  and blue below, deeper the further from 0. **Focus** and the
  **Queue** list higher numbers first, in your drag order within the same number. Change it
  by dragging the ↕ on each task up or down, right-click → Priority, `+`/`-` on the open or selected tasks, or
  the editor. Dragging a task within Focus or the Queue gives it the priority of where it lands.
- **Drag** tasks to reorder them, or drop them on a sidebar list, Logbook (to complete them)
  or Trash.
- **Select several tasks** with Ctrl/⌘-click, Shift-click (a range) or Ctrl/⌘-A (all shown);
  on a phone, press and hold a task → *Select*, then tap others. Right-click one of them (or use
  *Actions* in the bar above the list) to move, tag, defer, star, complete or trash them all,
  or drag them together.
- **Links:** save web pages you often need, in folders (drag to rearrange or move into a
  folder). Star a link to put it in the **toolbar** across the top of every list; give it an SVG
  icon (✎ → Upload icon / From URL, as for areas) and the toolbar shows just the icon. A starred folder is a menu on the toolbar; folders and links can have SVG icons.
- **Google Calendar** (Settings → Google Calendar): tasks with a due date (or else a start date)
  appear as events on a calendar you choose — a shared one like *Family*, or a new *Entropicide*
  calendar. Sync runs both ways every minute: move or rename a task's event in Google and the
  task follows; delete it and the task goes to the Trash. On the app's own calendar, events you
  add become tasks; on a shared calendar its other events are left alone. Events from your
  calendars show in **Focus** (today) and the **Calendar** (next two weeks; the calendar icon in the toolbar).
- **People** (with Google connected): a read-only copy of your Google Contacts, refreshed hourly
  and deleted on Disconnect. `@Mom` in quick add (suggested as you type; `@BobSmith` for a full
  name) or *People* in the editor names contacts on a task; the row shows the name and the
  editor their phone numbers (call, text), email addresses and addresses (map).
- **Text size** (Settings → Text size, 75–200%) is kept per device, so a tablet can use larger
  text than a laptop. The whole layout scales with it.
- **Phone app** (Settings → Phone app, or `/install` on your site): an Android download (if the
  site has one: see [android.md](android.md)), or *Install* / *Add to Home Screen* from the browser.
- **New task shortcut:** right-click the installed app's taskbar or dock icon (press and hold on
  Android) → *New task* opens it ready to type one (`?new`, the manifest's `shortcuts`).
- **Add from the phone** (Android app): a notification you reply to in place, and a Quick Settings
  tile, add tasks without leaving the app you're in; what you type is read like quick add, and it
  waits on the phone when there's no signal.
- **Offline:** once opened on a device, the app also works without a connection, showing your
  tasks as last loaded. Adding, editing, completing, moving and trashing tasks and projects
  still works: the changes are kept on the device (a badge counts them, even across a
  reload) and sent in order when the connection is back. If the same task was changed
  elsewhere meanwhile, the later change wins. Settings, the Logbook and Trash need a connection.
- **Reminders** (Settings → Notifications, per device): a task's *Remind me* time (or snoozed:
  1 hour, tonight, tomorrow), timed starts, and a morning summary, as Web Push notifications
  with ✓ Done and Snooze buttons, and quiet hours that hold them overnight. The server's VAPID key is `data/vapid_private.pem` (made on first use;
  if it's lost, devices must turn notifications on again).
- **Add from other apps** (Settings → Add from other apps): a key per app; `POST /api/add` with
  the task's text, read like quick add; a key allowed to read gets `GET /api/read/focus` (or any
  list) with a summary to say, and one allowed to complete gets `POST /api/complete` ("call the
  dentist" finds *Call dentist*) ([api.md](api.md): curl, Alexa, Home Assistant, Shortcuts).
- **Share menu:** the installed app (Android) takes shared pages, text, photos and files as new
  Inbox tasks (`/share`, the manifest's `share_target`), or (Settings → Sharing to Entropicide)
  as a new note, or a new entry in a journal, with pictures placed in the text; or it
  asks each time.
- **Repeating tasks** start each copy with its checklist unticked, and can carry their
  attachments to each copy (stored once).
- **Blocked by:** a task can wait on other tasks or on projects; until they're done it stays out of
  the Queue and Focus. **Related to** links tasks and projects both ways without waiting: click one to open it.
- **Today's calendar** in Focus shows the day's events that haven't ended yet.
- **Templates:** *Save as template* from a project (dates kept as days from the project's date),
  then *New project* from it with a date. A template can repeat, making a new project on
  schedule, some days ahead (*Monthly bills (Nov 1)*).
- **Ctrl/⌘+K** finds anything (lists, projects, tags, areas, links, tasks) and runs commands,
  including the right-click actions on the selected tasks.
- **Repeat from completion:** a repeat can count from when a copy is completed instead of the
  calendar; the next copy is made then.
- **Reminders before the due date:** *Remind me* can be a time, or a day to three months
  before the due date; either way it moves when the due date does.
- **Focus timer:** one task full screen with a countdown; the time is added to the task.
- **Keys:** `↑`/`↓` or `j`/`k` move through tasks, `h`/`l` (`←`/`→`) to the lists on the left and
  back (there `j`/`k` change the list), `Enter` opens, `x` completes, `s` stars, `t` focus timer, `n` new task, `/` search, `Esc` clear the selection or close the editor, `Ctrl/⌘-A` select all, `+`/`-` raise/lower priority.
