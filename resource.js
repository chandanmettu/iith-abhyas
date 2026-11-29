/* ============================================================
   Abhyas — single resource page (resource.html?id=N)

   The WooCommerce-style "product page" for one uploaded file: course
   identity, which branches take it, and the PDF itself, embedded live
   instead of forcing a download first. Download still exists — it just
   lives here, next to the file it downloads, not on the archive listing
   where clicking it used to just fire a toast and nothing else.

   Viewer: self-hosted PDF.js (Mozilla's official "generic" dist build,
   vendored at assets/pdfjs/, v6.2.108), not the Adobe PDF Embed API
   mentioned in HANDOVER.md — Adobe needs a credential nobody has set up,
   and is exactly the account dependency this project keeps avoiding.
   PDF.js needs no account and renders identically across every browser
   instead of leaning on whatever PDF plugin (or lack of one) the visitor's
   browser happens to ship — a plain <iframe src="files/...pdf"> is at the
   mercy of that, and looks different, or breaks, depending on the browser.
   The whole viewer decision is isolated to renderViewer() below — nothing
   else on this page needs to know which viewer is behind it.
   ============================================================ */

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Number(n || 0).toLocaleString("en-US");

/* Real download/share/view counts, same pattern as releases.js's VOTE_API — one
   more Apps Script web app, source kept at _local/counters-apps-script.gs.
   Deploy it, paste the /exec URL below, and counts start appearing; until
   then this stays a placeholder and the buttons/chips just don't show a number
   (same graceful no-op releases.js already uses for its own PASTE_ guard) —
   never a fabricated number in the meantime. */
const COUNTER_API = "https://script.google.com/macros/s/AKfycbyMe04SXXfbhwXgbn1WuxAy1mmjOJNwgmjj9UYhkWlRk_23f0vtYQEe__n-bk3lYYCkNQ/exec";
const counterConfigured = () => COUNTER_API.indexOf("PASTE_") !== 0;

async function loadCounts(id, action = "read") {
  if (!counterConfigured()) return null;
  try {
    const res = await fetch(`${COUNTER_API}?action=${encodeURIComponent(action)}&id=${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function bumpCount(id, action) {
  if (!counterConfigured()) return;
  /* Fire-and-forget — a download or share should never wait on this, and
     a failed count update shouldn't block or error the actual action. */
  fetch(`${COUNTER_API}?action=${encodeURIComponent(action)}&id=${encodeURIComponent(id)}`).catch(() => {});
}

/* This page doesn't load app.js (no folder grid, no filters — nothing else
   there applies here), so it can't rely on window.showToast from app.js
   even though it shares the same .toast markup. Same behavior, defined
   locally instead of dragging in a script full of unrelated code. */
let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = msg;
  toast.hidden = false;
  toast.offsetHeight;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => { toast.hidden = true; }, 300);
  }, 2600);
}

const KIND = {
  papers:     { label: "Past paper", noun: "quiz or exam paper" },
  notes:      { label: "Notes & slides", noun: "set of notes" },
  assignment: { label: "Assignment", noun: "assignment" },
  reference:  { label: "Reference book", noun: "reference title" },
};

/* courses.json isn't part of data.js's shared ABHYAS_READY load (that's
   resources.json + contributors.json only) — same reasoning as
   contribute.js, which fetches it the same standalone way: it's read-only
   registry data only a couple of pages need, not core archive state. */
async function fetchCourses() {
  try {
    const res = await fetch("courses.json", { cache: "no-cache" });
    if (!res.ok) return {};
    return await res.json();
  } catch {
    return {};
  }
}

function departmentName(code) {
  if (typeof DEPARTMENTS === "undefined") return code;
  return DEPARTMENTS.find((d) => d.code === code)?.short || code;
}
function departmentAccent(code) {
  if (typeof DEPARTMENTS === "undefined") return "var(--ink-soft)";
  return DEPARTMENTS.find((d) => d.code === code)?.accent || "var(--ink-soft)";
}

function renderNotFound(root, reason) {
  root.className = "rp-notfound";
  root.innerHTML = `
    <div class="rp-notfound-badge">404</div>
    <h1>Couldn't find that file</h1>
    <p>${esc(reason)}</p>
    <a class="cta-solid" href="index.html">Back to the archive</a>
  `;
  document.getElementById("rpPageTitle").textContent = "Not found · Abhyas";
}

function renderViewer(fileUrl, title) {
  /* HEAD instead of just dropping the URL straight into an <iframe>: a
     missing PDF still "loads" inside an iframe (as the browser's own
     built-in 404 page), which looks like a broken embed rather than an
     honest "not uploaded yet" message. Checking first lets us show the
     right one. Expected to 404 for now — see HANDOVER.md, real files
     haven't been uploaded yet. */
  const wrap = document.createElement("div");
  wrap.className = "rp-viewer";
  wrap.innerHTML = `<div class="rp-viewer-loading">Loading preview&hellip;</div>`;

  fetch(fileUrl, { method: "HEAD" })
    .then((res) => {
      if (!res.ok) throw new Error(String(res.status));
      /* PDF.js's own viewer page does the rendering; we just hand it the
         file. `file` must be resolved to an absolute URL and then encoded
         as one query value, or a relative path with its own `?`/`#`
         breaks the viewer's query parsing. */
      const absolute = new URL(fileUrl, window.location.href).href;
      const viewerUrl = `assets/pdfjs/web/viewer.html?file=${encodeURIComponent(absolute)}`;
      /* The embed captures touch-scroll: once a finger lands on it, it
         pages the PDF instead of the document, and at full width on a
         phone there is barely any page left to catch. The frame is
         shortened in CSS so there is always page above and below it, and
         this bar gives the real reading path out of the embed entirely. */
      wrap.innerHTML = `
        <iframe class="rp-pdf-frame" src="${esc(viewerUrl)}" title="${esc(title)}" loading="lazy" allow="fullscreen"></iframe>
        <button class="rp-viewer-shield" type="button" aria-label="Tap to scroll inside the document">
          <span>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11V6a2 2 0 1 1 4 0v5"/><path d="M13 11V4a2 2 0 1 1 4 0v7"/><path d="M17 11V7a2 2 0 1 1 4 0v9a5 5 0 0 1-5 5h-3a6 6 0 0 1-5-2.7l-2.6-4a2 2 0 0 1 3.3-2.2L9 14"/></svg>
            Tap to read here
          </span>
        </button>
        <a class="rp-viewer-expand" href="${esc(viewerUrl)}" target="_blank" rel="noopener">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>
          Open full screen
        </a>`;

      /* One tap and the layer is gone for the rest of the visit. Desktop
         never sees it at all — CSS keeps it display:none above 640px. */
      wrap.querySelector(".rp-viewer-shield")?.addEventListener("click", (ev) => {
        ev.currentTarget.hidden = true;
      });
    })
    .catch(() => {
      wrap.innerHTML = `
        <div class="rp-viewer-empty">
          <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="15" x2="15" y2="15"/></svg>
          <b>Preview not available yet</b>
          <span>This file hasn't finished uploading to the archive. Check back soon, or reach out if this looks stuck.</span>
        </div>`;
    });

  return wrap;
}

/* The no-file-hosted case for a reference book — same visual language as
   renderViewer's own empty state, but this one isn't a "check back later,"
   it's the normal, permanent state for a book Abhyas only points at. */
function renderNoFileNotice(bookLink) {
  const wrap = document.createElement("div");
  wrap.className = "rp-viewer";
  const cta = bookLink
    ? `<a class="cta-solid" href="${esc(bookLink)}" target="_blank" rel="noopener" style="margin-top:12px">Find this book online</a>`
    : "";
  wrap.innerHTML = `
    <div class="rp-viewer-empty">
      <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
      <b>No file hosted here</b>
      <span>This is a pointer to a real book, not a copy of it — use the link to find it.</span>
      ${cta}
    </div>`;
  return wrap;
}

/* Where a link resource points, in words a student recognises. Only https
   links are ever stored (api/lib.php clean_link()), but nothing becomes an
   href here unless it parses as https either. */
function linkTarget(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\./, "");
  if (host === "drive.google.com") {
    return { href: url, label: "Open in Google Drive", where: /\/folders\//.test(u.pathname) ? "a Google Drive folder" : "Google Drive", drive: true };
  }
  if (host === "docs.google.com") return { href: url, label: "Open in Google Docs", where: "Google Docs", drive: true };
  return { href: url, label: `Open on ${host}`, where: host, drive: false };
}

function renderLinkNotice(target) {
  const wrap = document.createElement("div");
  wrap.className = "rp-viewer";
  wrap.innerHTML = `
    <div class="rp-viewer-empty rp-viewer-link">
      <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
      <b>This one lives on ${esc(target.where)}</b>
      <span>${target.drive
        ? "Abhyas links to it rather than copying it. If it asks you to sign in, use your IITH Google account."
        : "Abhyas links to it rather than copying it."}</span>
      <a class="cta-solid" href="${esc(target.href)}" target="_blank" rel="noopener noreferrer" style="margin-top:12px">${esc(target.label)}</a>
    </div>`;
  return wrap;
}

function render(root, resource, course, contributor, allResources) {
  const kind = KIND[resource.type] || KIND.papers;
  /* Most reference books have no hosted file at all — a pointer to a real
     (usually copyrighted) textbook, not a copy of one, per
     api/publish.php build_record(). Every other type has a PDF or, since
     link records, a link out to where the material lives. */
  const hasFile = Boolean(resource.file);
  /* Served through PHP, not a static path — files/ moved to
     abhyas-private/, outside anything a deploy can touch. See
     api/file.php for why. */
  const fileUrl = hasFile ? "api/file.php?path=" + encodeURIComponent(resource.file) : "";
  const bookLink = resource.book?.link || "";
  // A link record: notes/papers/assignments that live elsewhere (a Drive
  // folder), pointed to rather than hosted. Never alongside a file.
  const linkOut = !hasFile && resource.link ? linkTarget(resource.link) : null;
  const branches = (course && Array.isArray(course.branches) && course.branches.length)
    ? course.branches
    : [resource.department];

  /* Real count, not a placeholder: how many resources in the archive carry
     this same contributor id. Same computation the Honor Roll already does
     per contributor — reused here as the avatar's content instead of
     initials, since "how much has this person actually shared" is a more
     useful first impression than their initials, and unlike a download/
     share count, this number needs no backend to be real right now. */
  const contribCount = contributor
    ? allResources.filter((r) => r.contributor === contributor.id).length
    : 0;

  document.getElementById("rpPageTitle").textContent = `${resource.title} · Abhyas`;

  root.className = `rp-layout k-${resource.type}`;
  root.innerHTML = `
    <div class="rp-masthead">
      <h1 class="rp-title">${esc(resource.title)}</h1>
      <!-- Two groups, not four loose chips: left to wrap on their own at
           375px the four broke wherever they happened to run out of room,
           stranding the view chip alone on a line of its own. What the
           chip says pairs it -- kind and code identify the file, year and
           views describe it -- so each pair wraps as a unit. -->
      <div class="rp-head-top">
        <span class="rp-chip-group">
          <span class="rp-kind-chip"><span class="rp-kind-dot"></span>${esc(kind.label)}</span>
          <span class="rp-plain-chip">${esc(resource.code)}</span>
        </span>
        <span class="rp-chip-group">
          ${resource.year ? `<span class="rp-plain-chip">${esc(academicYear(resource.year))}</span>` : ""}
          <span class="rp-plain-chip rp-views-chip" id="rpViewChip" hidden><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg><span id="rpViewCount"></span></span>
        </span>
      </div>
    </div>

    <div class="rp-body">
      <div class="rp-main">
        <div id="rpViewerSlot"></div>
      </div>

      <aside class="rp-side">
        <div class="rp-side-card">
          <div class="rp-actions">
            ${hasFile ? `
            <a class="btn-open rp-download" href="${esc(fileUrl)}" id="rpDownloadBtn" download="${esc(resource.file.split("/").pop())}">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              Download<span class="rp-btn-count" id="rpDlCount" hidden></span>
            </a>` : linkOut ? `
            <a class="btn-open rp-download" href="${esc(linkOut.href)}" target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              ${esc(linkOut.label)}
            </a>` : bookLink ? `
            <a class="btn-open rp-download" href="${esc(bookLink)}" target="_blank" rel="noopener">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              Find this book online
            </a>` : ""}
            <button class="btn-share" type="button" id="rpShareBtn">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
              Share<span class="rp-btn-count" id="rpShareCount" hidden></span>
            </button>
          </div>

          ${contributor ? `
          <div class="rp-contrib">
            <div class="rp-avatar" title="${contribCount} file${contribCount === 1 ? "" : "s"} shared to Abhyas">${contribCount}</div>
            <div class="rp-contrib-info">
              <b>${esc(contributor.name || "An IITH student")}</b>
              <span>${contribCount} file${contribCount === 1 ? "" : "s"} shared</span>
            </div>
          </div>` : ""}

          <dl class="rp-facts">
            <div><dt>Course</dt><dd>${esc(resource.course)}</dd></div>
            <div><dt>Code</dt><dd>${esc(resource.code)}</dd></div>
            ${resource.year ? `<div><dt>Year</dt><dd>${esc(academicYear(resource.year))}</dd></div>` : ""}
            ${resource.professor && resource.professor !== "—" ? `<div><dt>Professor</dt><dd>${esc(resource.professor)}</dd></div>` : ""}
            ${resource.pages ? `<div><dt>Pages</dt><dd>${esc(String(resource.pages))}</dd></div>` : ""}
            <div id="rpViewsRow" hidden><dt>Views</dt><dd id="rpViewsFact"></dd></div>
          </dl>

          <div class="rp-branches">
            <span class="rp-branches-label">Taken by</span>
            <div class="rp-branch-chips">
              ${branches.map((b) => `<span class="rp-branch-chip" style="--bc: ${departmentAccent(b)}" title="${esc(departmentName(b))}">${esc(b)}</span>`).join("")}
            </div>
          </div>
        </div>
      </aside>
    </div>
  `;

  document.getElementById("rpViewerSlot").appendChild(
    hasFile ? renderViewer(fileUrl, resource.title)
      : linkOut ? renderLinkNotice(linkOut)
      : renderNoFileNotice(bookLink)
  );

  const dlCountEl = document.getElementById("rpDlCount");
  const shareCountEl = document.getElementById("rpShareCount");
  const viewChipEl = document.getElementById("rpViewChip");
  const viewCountEl = document.getElementById("rpViewCount");
  const viewsRowEl = document.getElementById("rpViewsRow");
  const viewsFactEl = document.getElementById("rpViewsFact");

  /* Views increment once per browser session per resource. sessionStorage
     throws in strict privacy settings (e.g. cookies blocked) — wrap in
     try/catch so a storage failure degrades to a non-incrementing read
     rather than crashing the page render. */
  let isNewView = false;
  const viewKey = `abhyas_viewed_${resource.id}`;
  try {
    isNewView = !sessionStorage.getItem(viewKey);
  } catch {
    isNewView = false;
  }
  /* Deliberately NOT marked as viewed yet -- the flag is written once the
     view has actually been recorded (below). Setting it here instead would
     burn the session on a view that never counted: every visit before the
     Apps Script is deployed, and any request that fails afterwards. The
     cost is a narrow double-count window on a very fast reload, which is
     the right way round for a metric that should undercount, not over. */
  const initialAction = isNewView ? "view" : "read";

  /* Hold numeric counts in memory to avoid reading formatted text (e.g. "1,240")
     back out of the DOM, which would parse to NaN on optimistic increment. */
  let currentViews = null;
  let currentDownloads = null;
  let currentShares = null;

  loadCounts(resource.id, initialAction).then((counts) => {
    if (!counts) return;
    if (isNewView) {
      try { sessionStorage.setItem(viewKey, "1"); } catch { /* storage blocked — worst case this view counts twice */ }
    }

    if (typeof counts.views === "number") {
      currentViews = counts.views;
      if (viewCountEl) viewCountEl.textContent = `${fmt(currentViews)} view${currentViews === 1 ? "" : "s"}`;
      if (viewChipEl) viewChipEl.hidden = false;
      if (viewsFactEl) viewsFactEl.textContent = fmt(currentViews);
      if (viewsRowEl) viewsRowEl.hidden = false;
    }

    // Nothing to count downloads OF when there's no file to download —
    // "Find this book online" leaves the archive entirely, not something
    // this site's counters track. Share still applies either way.
    if (dlCountEl && typeof counts.downloads === "number") {
      currentDownloads = counts.downloads;
      dlCountEl.textContent = ` ${fmt(currentDownloads)}`;
      dlCountEl.hidden = false;
    }

    if (shareCountEl && typeof counts.shares === "number") {
      currentShares = counts.shares;
      shareCountEl.textContent = ` ${fmt(currentShares)}`;
      shareCountEl.hidden = false;
    }
  });

  if (hasFile) {
    document.getElementById("rpDownloadBtn").addEventListener("click", () => {
      bumpCount(resource.id, "download");
      if (currentDownloads !== null && dlCountEl) {
        currentDownloads += 1;
        dlCountEl.textContent = ` ${fmt(currentDownloads)}`;
        dlCountEl.hidden = false;
      }
    });
  }

  document.getElementById("rpShareBtn").addEventListener("click", () => {
    const url = new URL(`resource.html?id=${resource.id}`, window.location.href).href;
    if (navigator.clipboard) navigator.clipboard.writeText(url).catch(() => {});
    showToast(`Link copied for "${resource.title}"`);
    bumpCount(resource.id, "share");
    if (currentShares !== null && shareCountEl) {
      currentShares += 1;
      shareCountEl.textContent = ` ${fmt(currentShares)}`;
      shareCountEl.hidden = false;
    }
  });
}

(async function init() {
  const root = document.getElementById("rpRoot");
  const id = new URLSearchParams(window.location.search).get("id");

  if (!id) {
    renderNotFound(root, "No file id was given in the link.");
    return;
  }

  const [resources, courses] = await Promise.all([
    (typeof ABHYAS_READY !== "undefined" ? ABHYAS_READY : Promise.resolve([])),
    fetchCourses(),
  ]);

  const resource = resources.find((r) => String(r.id) === String(id));
  if (!resource) {
    renderNotFound(root, "This file may have been removed, or the link is out of date.");
    return;
  }

  const course = courses[resource.code];
  const contributor = (globalThis.CONTRIBUTORS || []).find((c) => c.id === resource.contributor);

  render(root, resource, course, contributor, resources);
})();
