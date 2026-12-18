// The Grant Desk: The shortlist (localStorage + URL hash) and its ICS calendar export.
// Loaded in order by _index.src.html; top-level names are shared between the
// desk scripts as globals.

// --- Shortlist (localStorage + URL hash) ---
const PICKS_KEY = 'grantdesk-picks';
const PICKS = new Set();
let SHORTLIST_ONLY = false;

function loadPicks() {
  // Always load the visitor's own stored shortlist first; a shared #picks=
  // link merges into it rather than replacing it, so opening someone else's
  // link never wipes your own picks.
  try {
    const stored = JSON.parse(localStorage.getItem(PICKS_KEY) || '[]');
    if (Array.isArray(stored)) stored.forEach(id => PICKS.add(id));
  } catch (_) {}
  const m = window.location.hash.match(/picks=([^&]*)/);
  if (m && m[1]) {
    // A malformed share link must not throw: loadPicks runs at top level.
    let raw = '';
    try { raw = decodeURIComponent(m[1]); } catch (_) {}
    const ids = raw.split(',').filter(Boolean);
    ids.forEach(id => PICKS.add(id));
    try { localStorage.setItem(PICKS_KEY, JSON.stringify([...PICKS])); } catch (_) {}
  }
}

function savePicks() {
  try { localStorage.setItem(PICKS_KEY, JSON.stringify([...PICKS])); } catch (_) {}
  updateHash();
}

function updateHash() {
  const ids = activePickIds();
  if (ids.length === 0) {
    if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
  } else {
    history.replaceState(null, '', window.location.pathname + window.location.search + '#picks=' + encodeURIComponent(ids.join(',')));
  }
}

// A pick only counts while its grant is still live on the page. Ids whose
// grants have been filed away (archive) or removed from grants.json stay in
// storage, so nothing is lost if a deadline gets extended, but they are
// excluded from the count, the picks-only view, share links, the .ics
// download and exports.
function activePickIds() {
  const out = [];
  PICKS.forEach(id => {
    const f = document.querySelector('.folder[data-grant-id="' + CSS.escape(id) + '"]');
    if (f && !f.classList.contains('is-archive')) out.push(id);
  });
  return out;
}

function refreshPickStates() {
  document.querySelectorAll('.pick-btn').forEach(btn => {
    const id = btn.dataset.pickId;
    const picked = PICKS.has(id);
    btn.classList.toggle('is-picked', picked);
    btn.title = picked ? 'Remove from shortlist' : 'Save to shortlist';
  });
  const count = activePickIds().length;
  const countEl = document.getElementById('sl-count');
  if (countEl) countEl.textContent = count;
  ['sl-share', 'sl-ics'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.disabled = count === 0;
  });
  // Clear stays available while stale (archived/removed) picks linger in
  // storage, so the shortlist can always be emptied for real.
  const clearBtn = document.getElementById('sl-clear');
  if (clearBtn) clearBtn.disabled = PICKS.size === 0;
  if (count === 0 && SHORTLIST_ONLY) {
    SHORTLIST_ONLY = false;
    const t = document.getElementById('sl-toggle');
    if (t) { t.classList.remove('is-active'); t.setAttribute('aria-pressed', 'false'); }
    applyShortlistFilter();
  }
  refreshExportCounts();
}

function applyShortlistFilter() {
  document.querySelectorAll('.folder').forEach(f => {
    if (!SHORTLIST_ONLY) {
      f.classList.remove('not-shortlisted');
    } else {
      // Filed-away picks stay visible in the archive drawer so the shortlist
      // still shows where they went; they are only excluded from the count,
      // share links, .ics and exports.
      f.classList.toggle('not-shortlisted', !PICKS.has(f.dataset.grantId));
    }
  });
  updateSectionCounts();
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.pick-btn');
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  const id = btn.dataset.pickId;
  if (!id) return;
  if (PICKS.has(id)) PICKS.delete(id); else PICKS.add(id);
  savePicks();
  refreshPickStates();
  if (SHORTLIST_ONLY) applyShortlistFilter();
});

function setupShortlistBar() {
  const toggle = document.getElementById('sl-toggle');
  const share = document.getElementById('sl-share');
  const clear = document.getElementById('sl-clear');
  const ics = document.getElementById('sl-ics');
  if (!toggle) return;
  toggle.addEventListener('click', () => {
    SHORTLIST_ONLY = !SHORTLIST_ONLY;
    toggle.classList.toggle('is-active', SHORTLIST_ONLY);
    toggle.setAttribute('aria-pressed', String(SHORTLIST_ONLY));
    applyShortlistFilter();
  });
  share.addEventListener('click', async () => {
    const active = activePickIds();
    if (!active.length) return;
    const url = window.location.origin + window.location.pathname + '#picks=' + encodeURIComponent(active.join(','));
    try {
      await navigator.clipboard.writeText(url);
      const original = share.textContent;
      share.textContent = 'Copied';
      share.classList.add('copied');
      setTimeout(() => { share.textContent = original; share.classList.remove('copied'); }, 1600);
    } catch (_) {
      window.prompt('Copy this URL:', url);
    }
  });
  clear.addEventListener('click', () => {
    if (!PICKS.size) return;
    const n = activePickIds().length;
    if (!confirm(n ? 'Clear all ' + n + ' shortlisted grants?' : 'Clear leftover shortlist data from filed-away grants?')) return;
    PICKS.clear();
    savePicks();
    refreshPickStates();
    applyShortlistFilter();
  });
  ics.addEventListener('click', async () => {
    try {
      const res = await fetch('grants.json', { cache: 'no-cache' });
      const data = await res.json();
      const active = new Set(activePickIds());
      const picked = (data.grants || []).filter(g => active.has(g.id));
      const blob = new Blob([buildShortlistICS(picked)], { type: 'text/calendar;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'grant-desk-shortlist.ics';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(a.href);
    } catch (err) {
      alert('Could not generate calendar: ' + err.message);
    }
  });
}

function icsEscape(s) {
  if (!s) return '';
  return String(s).replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n').replace(/\r/g, '');
}
function icsDate(d) {
  return d.getFullYear() + String(d.getMonth() + 1).padStart(2,'0') + String(d.getDate()).padStart(2,'0');
}
function icsTimestamp(d) {
  return d.getUTCFullYear() + String(d.getUTCMonth()+1).padStart(2,'0') + String(d.getUTCDate()).padStart(2,'0') + 'T' + String(d.getUTCHours()).padStart(2,'0') + String(d.getUTCMinutes()).padStart(2,'0') + String(d.getUTCSeconds()).padStart(2,'0') + 'Z';
}
// RFC 5545 3.1: content lines are folded at 75 octets (not characters), with
// continuation lines starting with a space. Strict importers reject long lines.
function foldIcsLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts = [];
  let cur = '', curLen = 0, limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (curLen + n > limit) { parts.push(cur); cur = ''; curLen = 0; limit = 74; }
    cur += ch; curLen += n;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

function buildShortlistICS(grants) {
  const now = new Date();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//The Grant Desk//Shortlist//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'NAME:My Grant Desk Shortlist',
    'X-WR-CALNAME:My Grant Desk Shortlist',
  ];
  let withDeadline = 0;
  for (const g of grants) {
    const d = parseDate(g.deadline);
    if (!d) continue;
    withDeadline++;
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const uid = (g.id || g.url || g.title) + '@thegrantdesk.shortlist';
    const moment = deadlineMoment(g);
    const desc = [
      moment ? 'Closes ' + g.deadline + ' at ' + moment.label + '.' : '',
      g.organization,
      g.location ? 'Location: ' + g.location : '',
      g.amount ? 'Award: ' + g.amount : '',
      g.description || '',
      g.url ? 'More: ' + withUtm(g.url, UTM_SOURCE) : ''
    ].filter(Boolean).join('\n\n');
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + uid,
      'DTSTAMP:' + icsTimestamp(now),
      // Never mark the subscriber busy (same as the generated calendars).
      'TRANSP:TRANSPARENT',
    );
    // Always an all-day event on the deadline date; a stated closing time
    // goes in the description only.
    lines.push(
      'DTSTART;VALUE=DATE:' + icsDate(d),
      'DTEND;VALUE=DATE:' + icsDate(end),
      'SUMMARY:' + icsEscape('Deadline: ' + g.title),
    );
    lines.push('DESCRIPTION:' + icsEscape(desc));
    if (g.url) lines.push('URL:' + withUtm(g.url, UTM_SOURCE));
    if (g.location) lines.push('LOCATION:' + icsEscape(g.location));
    lines.push('END:VEVENT');
  }
  if (withDeadline === 0) {
    // RFC 5545 needs at least one component (mirrors EMPTY_CALENDAR_COMPONENT).
    lines.push('BEGIN:VTIMEZONE', 'TZID:UTC', 'BEGIN:STANDARD', 'DTSTART:19700101T000000',
               'TZOFFSETFROM:+0000', 'TZOFFSETTO:+0000', 'TZNAME:UTC', 'END:STANDARD', 'END:VTIMEZONE');
  }
  lines.push('END:VCALENDAR');
  if (withDeadline === 0) {
    setTimeout(() => alert('None of your shortlisted grants have a fixed deadline; the calendar will be empty. Rolling/undated grants cannot be added as calendar events.'), 100);
  }
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

loadPicks();
setupShortlistBar();
