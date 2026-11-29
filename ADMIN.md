# Abhyas — admin runbook

Short, task-oriented. For *why* things are built this way, see
`docs/history/BACKEND-PLAN-v3.md`; for the wider handoff picture, see `HANDOVER.md`.

---

## Publish a resource yourself

1. Go to `/admin/`, sign in.
2. Click **Add resource**, pick the PDF — a preview appears before you
   submit anything, entirely in your browser (nothing is uploaded until
   you click Publish).
3. Fill in course code, branch, year, type. The code field autocompletes
   from the course registry if it's a known code.
4. Click **Publish**. If the file looks identical to one already in the
   archive, you'll be told which one and asked to confirm before it goes
   through anyway — it's a heads-up, not a block.

### Links (a Drive folder instead of a PDF)

When the useful thing is a folder that lives elsewhere (a professor's Drive
of lecture slides, say), don't download and re-upload it. In **Add
resource**, switch **What are you adding?** to **A link**, paste the full
`https://` address, and fill in the course fields as usual. The preview
pane shows where it points with an **Open in a new tab** button: check it
opens before you publish.

- A link is notes, a past paper or an assignment, never a reference book.
- A record is a PDF *or* a link, never both. A PDF record can't later
  become a link; a link record's address can be corrected from **Manage**.
- Abhyas hosts nothing for a link. The resource page shows an **Open in
  Google Drive** button, and tells students to use their IITH Google
  account if the folder is IITH-only.
- A link earns **2 points** on the Honor Roll whatever its kind
  (`pointsFor()` in `data.js`), because it's a pointer someone found, not
  files they shared.
- Pasting a link that's already listed (any spelling of the same Drive
  folder) gives the same "click again to confirm" heads-up as a duplicate
  PDF.

### Reference books

Pick **Type → Reference book**. The form changes: the file field now
takes the **book's cover image** (JPG/PNG/WebP), not a PDF, and the book
detail fields appear (title, author, publisher, pages, cover colour,
summary, link). No PDF is ever hosted for a reference book — it's a
pointer to a real textbook, so add a **link** where students can find it.
A reference book needs a cover image *or* a link (ideally both). The
cover you upload is what the Bookshelf renders; with no image it falls
back to the generated colour cover, which is why the cover colour and
author are still required.

To **add or replace a cover on a book that's already published**, open it
from **Manage**, pick an image in the cover field, and Save. A
replacement is written under a new filename and the record re-pointed at
it — the old image stays on disk (nothing here ever overwrites an
uploaded file). Editing a non-reference resource still has no file
field: PDFs are not replaceable this way.

## Review a public submission

Students submit through the Contribute page; nothing they send goes live
until you approve it.

1. The **Pending** tab shows a count and a card per waiting submission —
   original filename, size, whatever they typed for course/contributor.
   A card marked **LINK** is a student's link (the Contribute page's "or
   share a link instead"): Review shows where it points and an **Open in a
   new tab** button instead of a PDF, and the link stays editable.
2. Click **Review** — the PDF streams in from quarantine (never public
   until approved), with their typed fields pre-filled and editable.
   Correct anything they got wrong before approving; nothing is trusted
   from the form beyond being a suggestion.
3. A "possible duplicate" flag means this looks byte-for-byte identical
   to something already in the archive or already waiting — check before
   you approve anyway.
4. **Approve & publish** files it exactly like a direct upload.
   **Reject** asks for an optional reason (kept for your own records,
   never shown to the student) and moves the file to a private rejected
   folder — nothing is deleted outright.

## Edit or remove something already published

- Open the resource from the **Manage** list, change the fields, save.
- **Regenerate ID** (Edit panel) rebuilds the resource's link (its id) and
  stored file name from its *saved* fields. Use it when the id was minted
  from wrong fields, e.g. a semester glued onto the year (`…-42026-…`) or
  notes filed under an assignment's name. Save your edits first. The PDF
  is copied to the new name (the old file stays on disk) and old share
  links to that resource stop working.
- Edit and Delete act on exactly the record you clicked, even where an old
  pair shares one id.
- **Delete** removes it from the archive listing only. The PDF stays on
  disk — per `HANDOVER.md` §4, uploaded files are the one thing here with
  no other copy anywhere, so nothing web-facing deletes one automatically.
  Remove the actual file by hand (FTP/File Manager) once you're sure.

## Add a second admin

1. Ask them to open `api/hash.php` in a browser, type a password, get a
   bcrypt hash back.
2. Add a line to `abhyas-private/config.php`'s `admins` array:
   ```php
   'their-name' => '<hash they gave you>',
   ```
3. Delete `api/hash.php` from the server again — it has no reason to sit
   there once you're done with it.
4. If Basic Auth is enabled on `/admin/` (`HANDOVER.md` §5a), also add
   them to the `.htpasswd` file: `htpasswd abhyas-private/.htpasswd theirname`.

## Reset a forgotten admin password

1. Open `api/hash.php` again (re-upload it temporarily if you deleted it —
   it's in `_local/_archive/` or the repository history if it's gone from
   the server).
2. Generate a new hash for the new password, replace that admin's line in
   `abhyas-private/config.php`.
3. Delete `hash.php` again.

## Restore `resources.json` from a backup

Every write keeps the last 20 snapshots in `abhyas-private/backups/`,
named `YYYYMMDD-HHMMSS-resources.json`. To roll back:

```bash
cp abhyas-private/backups/<the one you want> public_html/resources.json
```

`contributors.json` is backed up the same way, same folder.

## Something looks wrong after a publish

Check `abhyas-private/backups/` for the snapshot from just before —
comparing it to the current `resources.json` shows exactly what changed
(`diff old new`). Nothing here ever loses more than one write's worth of
history, by construction.

If the admin counts load but the tabs or resource cards disappear, inspect
browser cosmetic filtering before changing server data. The old `ad-top`,
`ad-tabs` and `ad-card` CSS classes matched generic EasyList hiding rules;
the console now uses `ab-` classes so a browser blocker can stay enabled.

If a pending submission carries an invalid or missing academic year, Review
shows **Choose academic year**. Check the student's semester/year hint and the
PDF before choosing; the stored hint is not proof of the correct session.
The contribution form does not guess the year from the upload date or course
code. Its optional year is the four-digit start of the academic session; for
example, a January 2026 paper belongs to 2025–26 unless the PDF says otherwise.
