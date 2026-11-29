<?php
/**
 * Abhyas — public submission endpoint.
 *
 * The only unauthenticated thing that writes to disk, so every guard
 * here exists for a reason:
 *
 *  - files land in abhyas-pending/, OUTSIDE public_html — an unreviewed
 *    upload is never on the web, not even briefly
 *  - the stored filename is generated, never the uploader's
 *  - a file is a PDF because it STARTS like one, not because of its
 *    extension or the browser's claimed MIME type
 *  - the queue is capped, which is what actually bounds disk/inode abuse
 *  - the cooldown is per-browser, NOT per-IP: campus wifi puts thousands
 *    of students behind one address, so a per-IP limit would either
 *    block everyone on campus or stop nobody
 *
 * No CSRF check here — there's no session worth protecting yet, and the
 * worst a forged request can do is add one more item to a queue a human
 * reviews before anything goes live. That review step is the real
 * mitigation, not a token.
 */
declare(strict_types=1);
require __DIR__ . '/lib.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail(405, 'POST only');
$c = cfg();

start_session();
$now = time();
if (!empty($_SESSION['last_submit']) && $now - $_SESSION['last_submit'] < $c['submit_cooldown']) {
  fail(429, 'Please wait a moment before sending another file.');
}

$pending = $c['pending_dir'];
if (!is_dir($pending)) @mkdir($pending, 0700, true);

$queued = glob($pending . '/*.json') ?: [];
if (count($queued) >= $c['max_pending']) {
  fail(503, 'The review queue is full right now. Please try again later.');
}

if (($_POST['type'] ?? '') === 'reference') fail(400, 'Reference books cannot be submitted as PDFs. Please use the email option.');

/* A submission is ONE PDF or ONE link (a Drive folder of slides, say),
   never both. A link is only text: nothing is fetched, and like a PDF it
   goes nowhere public until an admin opens it and approves it. */
$rawLink = trim((string) ($_POST['link'] ?? ''));
$hasFile = !empty($_FILES['file']) && ($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE;
$link = null;
if ($rawLink !== '') {
  if ($hasFile) fail(400, 'Send a PDF or a link, not both.');
  $link = clean_link($rawLink);
  if ($link === null) fail(400, 'That link doesn\'t look right. Paste the full https:// address.');
}

$id = new_id();
if ($link === null) {
  if (empty($_FILES['file'])) fail(400, 'No file received.');
  if (in_array($_FILES['file']['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
    fail(413, 'That file is too large for the server.');
  }
  if ($_FILES['file']['error'] !== UPLOAD_ERR_OK) fail(400, 'No file received.');
  $f = $_FILES['file'];
  if ($f['size'] <= 0 || $f['size'] > $c['max_upload_bytes']) fail(413, 'That file is too large.');
  if (!is_uploaded_file($f['tmp_name']) || !looks_like_pdf($f['tmp_name'])) fail(415, 'Only PDF files can be accepted.');

  if (!move_uploaded_file($f['tmp_name'], $pending . '/' . $id . '.pdf')) {
    fail(500, 'Could not store the file.');
  }
  @chmod($pending . '/' . $id . '.pdf', 0600);
}

/* What the student typed is kept as a SUGGESTION. The admin corrects it
   in the console before anything is published, so none of it is
   trusted here beyond being stored as text. */
$field = fn(string $k, int $max = 200) => mb_substr(trim((string) ($_POST[$k] ?? '')), 0, $max);

$record = [
  'id'          => $id,
  'status'      => 'pending',
  'submitted'   => date('c'),
  'size'        => $link === null ? $f['size'] : 0,
  // For a link, the "filename" the review card shows is where it points.
  'filename'    => $link === null
                     ? mb_substr(basename((string) $f['name']), 0, 120)
                     : mb_substr((string) parse_url($link, PHP_URL_HOST), 0, 120),
  'sha256'      => $link === null ? hash_file('sha256', $pending . '/' . $id . '.pdf') : '',
  'code'        => strtoupper($field('code', 12)),
  'course'      => $field('course'),
  'department'  => strtoupper(preg_replace('/[^A-Za-z]/', '', $field('department', 20)) ?? ''),
  'type'        => in_array($_POST['type'] ?? '', ['papers', 'notes', 'assignment', 'reference'], true)
                     ? $_POST['type'] : 'papers',
  // "semester" is collected on the form as a free-text hint (e.g. "Sem 3
  // 2024") for the admin's eyes only — never becomes part of a published
  // record. See BACKEND-PLAN-v3.md: the same course can sit in a
  // different semester for different branches, so it was never a fact
  // about the course to store.
  'semesterHint'=> $field('semester', 50),
  // Keep malformed year hints for the admin in semesterHint, but never
  // turn them into a five-digit academic session in the review dropdown.
  'year'        => academic_start_year($_POST['year'] ?? null),
  'examType'    => $field('examType', 100),
  'professor'   => $field('professor'),
  'contributor' => $field('contributor', 80),
  'roll'        => $field('roll', 20),
];
if ($link !== null) $record['link'] = $link;

/* Duplicate check spans BOTH the live index and the pending queue — two
   students can submit the same paper before either is reviewed. Never
   rejected outright: the uploader isn't told what's already in the
   queue, only the admin sees the flag during review. A link is matched
   by link_key() (Drive's many spellings of one folder), a PDF by hash. */
$record['duplicateOf'] = null;
if ($link !== null) {
  $record['duplicateOf'] = find_link_duplicate(read_json($c['private_dir'] . '/resources.json', []), $link);
  if ($record['duplicateOf'] === null) {
    $queuedSubs = array_map(fn($q) => read_json($q, []), $queued);
    if (find_link_duplicate($queuedSubs, $link) !== null) $record['duplicateOf'] = 'another link already waiting in the queue';
  }
} else {
  foreach (read_json($c['private_dir'] . '/resources.json', []) as $r) {
    if (!empty($r['sha256']) && $r['sha256'] === $record['sha256']) {
      $record['duplicateOf'] = $r['file'] ?? ($r['id'] ?? 'an existing file');
      break;
    }
  }
  if ($record['duplicateOf'] === null) {
    foreach ($queued as $q) {
      $prev = read_json($q, []);
      if (!empty($prev['sha256']) && $prev['sha256'] === $record['sha256']) {
        $record['duplicateOf'] = 'another file already waiting in the queue';
        break;
      }
    }
  }
}

$json = json_encode($record, JSON_PRETTY_PRINT);
if ($json === false || file_put_contents($pending . '/' . $id . '.json', $json) === false) {
  @unlink($pending . '/' . $id . '.json');
  @unlink($pending . '/' . $id . '.pdf');
  fail(500, 'Could not store the submission. Please try again.');
}
@chmod($pending . '/' . $id . '.json', 0600);

$_SESSION['last_submit'] = $now;

/* The reference is deliberately short and not the internal id. */
ok(['reference' => strtoupper(substr($id, 0, 6))]);
