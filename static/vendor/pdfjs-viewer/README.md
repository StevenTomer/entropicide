# pdf.js viewer

pdf.js 4.10.38's generic viewer (the one Firefox uses), from the release's
`pdfjs-4.10.38-dist.zip` (sha256 32bdd9c5198b77dbaa8f02de81f34476888b3abdd64b9fb5f607f81f01487e6a),
Apache-2.0 (LICENSE). The file viewer (app.js showViewerFile) opens PDFs in
`web/viewer.html?file=<url>`, in a frame.

Trimmed from the release: the source maps (`*.map`), the sample PDF, the debugger, and every
translation but US English (`web/locale/en-US`; `locale.json` lists only it).

To update: unzip a newer `pdfjs-<version>-dist.zip` over `build/` and `web/`, trim the same way,
and check the hooks in app.js bindPdfFrame (`#viewerContainer`, `.page[data-page-number]`,
`PDFViewerApplication.findBar`, `#openFile`) still match.
