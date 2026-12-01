# Sending PDFs (and other files) to Entropicide from another app

Entropicide takes files only by the standard means each platform has, so another app (a
scanner app, say) never needs to know about it, and Entropicide doesn't need to know about the
app. If your app does these, it works with Entropicide and with everything else that does too.

| Platform | Your app… | What Entropicide does |
|---|---|---|
| Android | **Shares** the file: `Intent.ACTION_SEND` (or `ACTION_SEND_MULTIPLE`) with the PDF as `EXTRA_STREAM`, a `content://` URI and `FLAG_GRANT_READ_URI_PERMISSION`, type `application/pdf`. | Entropicide (installed, or the web app added to the home screen) is in the Share sheet; the PDF goes where Settings → Sharing says (Documents, or ask each time). |
| Android | **Provides** files: an activity with an intent filter for `android.intent.action.GET_CONTENT`, categories `DEFAULT` and `OPENABLE`, `mimeType="application/pdf"`; it returns a `content://` URI (e.g. from a `FileProvider`) with `setResult(RESULT_OK, Intent().setData(uri).addFlags(FLAG_GRANT_READ_URI_PERMISSION))`. | **📄 Capture PDF** in Documents asks Android for a PDF; your app is listed in the chooser. Whatever it returns becomes a new document. |
| Windows, Linux, macOS | **Opens the file with the user's choice of app:** an *Open with…* action (Windows: `ShellExecute` with the `openas` verb, e.g. Python's `os.startfile(path, "openas")`; Linux: GTK's `Gtk.FileLauncher` with `always_ask`, or the `org.freedesktop.portal.OpenURI` portal with `ask`; macOS: `NSWorkspace`). | Installed from Chrome or Edge, Entropicide registers as a handler for `.pdf` files (the web app manifest's `file_handlers`), so it's listed under *Open with*; the PDF becomes a new document. |
| Anywhere | Saves the PDF where the user can find it. | **📄 Capture PDF** (or ＋ Add a document) picks it with the system's file picker. |

Getting files out of Entropicide uses the same means: a document's files open in the browser's
viewer (download or share from there), and **Settings → Your data** downloads everything,
documents' files included, in `attachments/document-<id>/`.

For programs that add tasks rather than files, see [api.md](api.md).
