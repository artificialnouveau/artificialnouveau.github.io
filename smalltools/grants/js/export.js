// The Grant Desk: Export panel (shortlist or current filtered view), share link and popovers.
// Loaded in order by _index.src.html; top-level names are shared between the
// desk scripts as globals.

// --- Export (shortlist or current filtered view) ---
// Everything is built client-side from the already-loaded grants.json records,
// so an export is exactly what the visitor is looking at, filters and all.
const EXPORT_STATE = { scope: 'visible', format: 'md', detail: 'full' };

const CATEGORY_LABELS = {};
// A category in two chips (audio is also in the media arts group) keeps its
// first, most specific chip label.
CATEGORY_GROUPS.forEach(g => g.values.forEach(v => { if (!(v in CATEGORY_LABELS)) CATEGORY_LABELS[v] = g.label; }));

const EXPORT_MIME = { md: 'text/markdown', json: 'application/json', csv: 'text/csv' };

// The archive drawer holds expired calls. They are only worth exporting if the
// visitor has deliberately opened the drawer.
function exportVisibleFolders() {
  const archiveOpen = document.getElementById('section-archive')?.getAttribute('data-open') === 'true';
  return Array.from(document.querySelectorAll('.folder:not(.filtered-out):not(.not-new):not(.not-shortlisted)'))
    .filter(f => archiveOpen || !f.classList.contains('is-archive'));
}

// DOM order for both scopes, so an export reads in the same priority order as
// the page (hot first, then new, long, rolling).
function exportSelection() {
  const folders = EXPORT_STATE.scope === 'picks'
    ? Array.from(document.querySelectorAll('.folder')).filter(f => PICKS.has(f.dataset.grantId) && !f.classList.contains('is-archive'))
    : exportVisibleFolders();
  const seen = new Set();
  const out = [];
  for (const f of folders) {
    const g = GRANT_INDEX.get(f.dataset.grantId);
    if (!g || seen.has(g.id)) continue;
    seen.add(g.id);
    out.push(g);
  }
  return out;
}

function activeFilterSummary() {
  const parts = [];
  const groups = [
    ['category', 'Category', v => CATEGORY_LABELS[v] || v],
    ['region', 'Region', v => REGION_LABELS[v] || v],
    ['type', 'Type', v => TYPE_LABELS[v] || v],
    ['applicant', 'Who can apply', v => APPLICANT_LABELS[v] || v],
    ['amount', 'Award size', v => v],
    ['added', 'Added', v => ({ '48h': 'last 48h', '7d': 'this week', '30d': 'this month' }[v] || v)],
  ];
  for (const [key, label, fmt] of groups) {
    const set = FILTER_STATE[key];
    if (set && set.size) parts.push(label + ': ' + [...new Set([...set].map(fmt))].join(', '));
  }
  if (FILTER_STATE.deadline) parts.push('Time to apply: at least ' + FILTER_STATE.deadline + ' days left');
  if (FILTER_STATE.search) parts.push('Search: "' + FILTER_STATE.search + '"');
  if (NEW_ONLY) parts.push('Only grants new since the last visit');
  return parts.length ? parts.join('; ') : 'none (all active grants)';
}

function exportDeadlineText(grant, today) {
  const d = parseDate(grant.deadline);
  if (!d) return 'Rolling / no fixed deadline';
  const days = daysUntil(d, today);
  if (days < 0) return formatDate(d) + ' (closed ' + Math.abs(days) + ' days ago)';
  if (days === 0) return formatDate(d) + ' (closes today)';
  return formatDate(d) + ' (' + days + (days === 1 ? ' day left)' : ' days left)');
}

function exportFeeText(grant) {
  if (grant.fee === false) return 'No application fee';
  if (grant.fee === true) return 'Has an application fee';
  return 'Not stated';
}

function exportApplicantText(grant) {
  const v = detectApplicant(grant);
  if (v === 'individuals') return 'Individuals';
  if (v === 'organizations') return 'Organizations';
  return 'Individuals or organizations';
}

function exportDescription(grant) {
  if (!grant.description) return '';
  return EXPORT_STATE.detail === 'full' ? String(grant.description) : shortenForCopy(grant.description);
}

function exportPageUrl() {
  return new URL('.', window.location.href).toString();
}

function exportHeaderLines(grants, today) {
  return [
    ['Source', 'The Grant Desk, ' + exportPageUrl()],
    ['Exported', formatDate(today)],
    ['Selection', EXPORT_STATE.scope === 'picks' ? 'my shortlist' : 'the current filtered view'],
    ['Filters applied', EXPORT_STATE.scope === 'picks' ? 'n/a (shortlist is an explicit set of picks)' : activeFilterSummary()],
    ['Entries', String(grants.length)],
    ['Descriptions', EXPORT_STATE.detail === 'full' ? 'full text as listed on the desk' : 'trimmed to the opening summary'],
  ];
}

function buildExportMarkdown(grants, today) {
  const lines = ['# The Grant Desk export', ''];
  exportHeaderLines(grants, today).forEach(([k, v]) => lines.push('- ' + k + ': ' + v));
  lines.push('');
  lines.push('Each entry below is one funding opportunity. "Days left" is counted from the export date, so re-check the deadline on the application page before relying on it.');
  grants.forEach((grant, i) => {
    lines.push('', '---', '', '## ' + (i + 1) + '. ' + (grant.title || 'Untitled'), '');
    const fields = [];
    if (grant.organization) fields.push(['Organisation', grant.organization]);
    fields.push(['Type', detectTypes(grant).map(t => TYPE_LABELS[t] || t).join(', ')]);
    const cats = [...new Set(grantCategories(grant).map(c => CATEGORY_LABELS[c] || c))];
    if (cats.length) fields.push(['Field', cats.join(', ')]);
    const regions = grantRegions(grant).map(r => REGION_LABELS[r] || r);
    if (regions.length) fields.push(['Region', regions.join(', ')]);
    if (grant.location) fields.push(['Location', grant.location]);
    if (grant.amount) fields.push(['Award', grant.amount]);
    if (grant.duration) fields.push(['Duration', grant.duration]);
    fields.push(['Deadline', exportDeadlineText(grant, today)]);
    if (grant.startDate) fields.push(['Starts', grant.startDate]);
    fields.push(['Open to', exportApplicantText(grant)]);
    fields.push(['Application fee', exportFeeText(grant)]);
    if (grant.addedDate) fields.push(['Added to the desk', grant.addedDate]);
    if (grant.url) fields.push(['Apply', withUtm(grant.url, UTM_SOURCE)]);
    fields.forEach(([k, v]) => lines.push('- **' + k + ':** ' + v));
    const desc = exportDescription(grant);
    if (desc) lines.push('', desc);
  });
  return lines.join('\n') + '\n';
}

function buildExportJSON(grants, today) {
  const meta = {};
  exportHeaderLines(grants, today).forEach(([k, v]) => {
    meta[k.toLowerCase().replace(/ /g, '_')] = v;
  });
  const rows = grants.map(grant => {
    const d = parseDate(grant.deadline);
    return {
      id: grant.id || null,
      title: grant.title || null,
      organization: grant.organization || null,
      types: detectTypes(grant).map(t => TYPE_LABELS[t] || t),
      fields: [...new Set(grantCategories(grant).map(c => CATEGORY_LABELS[c] || c))],
      regions: grantRegions(grant).map(r => REGION_LABELS[r] || r),
      location: grant.location || null,
      amount: grant.amount || null,
      duration: grant.duration || null,
      deadline: grant.deadline || null,
      deadlineIsRolling: !d,
      daysLeft: d ? daysUntil(d, today) : null,
      startDate: grant.startDate || null,
      openTo: exportApplicantText(grant),
      applicationFee: exportFeeText(grant),
      addedDate: grant.addedDate || null,
      tags: grant.tags || [],
      url: grant.url ? withUtm(grant.url, UTM_SOURCE) : null,
      description: exportDescription(grant) || null,
    };
  });
  return JSON.stringify({ export: meta, grants: rows }, null, 2) + '\n';
}

function csvCell(value) {
  const s = value == null ? '' : String(value);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function buildExportCSV(grants, today) {
  const header = ['title', 'organization', 'type', 'field', 'region', 'location', 'amount', 'duration',
    'deadline', 'days_left', 'start_date', 'open_to', 'application_fee', 'added_date', 'url', 'description'];
  const rows = [header.join(',')];
  for (const grant of grants) {
    const d = parseDate(grant.deadline);
    rows.push([
      grant.title,
      grant.organization,
      detectTypes(grant).map(t => TYPE_LABELS[t] || t).join('; '),
      [...new Set(grantCategories(grant).map(c => CATEGORY_LABELS[c] || c))].join('; '),
      grantRegions(grant).map(r => REGION_LABELS[r] || r).join('; '),
      grant.location,
      grant.amount,
      grant.duration,
      d ? grant.deadline : 'rolling',
      d ? daysUntil(d, today) : '',
      grant.startDate,
      exportApplicantText(grant),
      exportFeeText(grant),
      grant.addedDate,
      grant.url ? withUtm(grant.url, UTM_SOURCE) : '',
      exportDescription(grant),
    ].map(csvCell).join(','));
  }
  return rows.join('\r\n') + '\r\n';
}

function buildExportText() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const grants = exportSelection();
  if (EXPORT_STATE.format === 'json') return { text: buildExportJSON(grants, today), count: grants.length };
  if (EXPORT_STATE.format === 'csv') return { text: buildExportCSV(grants, today), count: grants.length };
  return { text: buildExportMarkdown(grants, today), count: grants.length };
}

function exportFileName() {
  const scope = EXPORT_STATE.scope === 'picks' ? 'shortlist' : 'filtered';
  return 'grant-desk-' + scope + '-' + localDayStr() + '.' + EXPORT_STATE.format;
}

function refreshExportCounts() {
  const visibleEl = document.getElementById('ex-count-visible');
  const picksEl = document.getElementById('ex-count-picks');
  if (visibleEl) visibleEl.textContent = exportVisibleFolders().length;
  if (picksEl) picksEl.textContent = activePickIds().length;
  refreshExportSize();
}

// Building the text costs a few MB of string work on a wide selection, and the
// search box calls this on every keystroke, so the size readout is debounced.
let exportSizeTimer = null;
function refreshExportSize() {
  const panel = document.getElementById('export-panel');
  if (!panel || panel.hidden) return;
  const sizeEl = document.getElementById('ex-size');
  if (sizeEl && !sizeEl.textContent) sizeEl.textContent = 'Measuring...';
  clearTimeout(exportSizeTimer);
  exportSizeTimer = setTimeout(computeExportSize, 150);
}

// Rough size readout so a 400-grant full-text export is not a surprise when it
// lands in a chat window. ~4 characters per token is the usual ballpark.
function computeExportSize() {
  const sizeEl = document.getElementById('ex-size');
  const panel = document.getElementById('export-panel');
  if (!sizeEl || !panel || panel.hidden) return;
  let text = '';
  let count = 0;
  try {
    const built = buildExportText();
    text = built.text;
    count = built.count;
  } catch (_) {
    sizeEl.textContent = '';
    return;
  }
  const kb = Math.max(1, Math.round(text.length / 1024));
  const tokens = Math.round(text.length / 4);
  const tokenText = tokens >= 1000 ? Math.round(tokens / 1000) + 'k' : String(tokens);
  sizeEl.textContent = count === 0
    ? 'Nothing selected'
    : count + (count === 1 ? ' entry' : ' entries') + ' · ~' + kb + ' KB · ~' + tokenText + ' tokens';
  ['ex-copy', 'ex-download'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.disabled = count === 0;
  });
}

function bindExportGroup(id, key) {
  const group = document.getElementById(id);
  if (!group) return;
  group.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || !group.contains(btn)) return;
    EXPORT_STATE[key] = btn.dataset.value;
    group.querySelectorAll('button').forEach(b => b.classList.toggle('is-active', b === btn));
    refreshExportSize();
  });
}

function flashButton(btn, label) {
  // Keep the real label from the first click: a second click during the flash
  // would otherwise capture "Copied" as the label to restore.
  const original = btn.dataset.label || (btn.dataset.label = btn.textContent);
  btn.textContent = label;
  btn.classList.add('copied');
  setTimeout(() => { btn.textContent = original; btn.classList.remove('copied'); }, 1600);
}

// navigator.clipboard needs a secure context and can reject on very large
// payloads, so fall back to the old textarea trick before giving up.
async function copyExportText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
}

function setupExportPanel() {
  const openBtn = document.getElementById('sl-export');
  const panel = document.getElementById('export-panel');
  if (!openBtn || !panel) return;

  const setOpen = (open) => {
    panel.hidden = !open;
    openBtn.classList.toggle('is-active', open);
    openBtn.setAttribute('aria-expanded', String(open));
    if (open) refreshExportCounts();
  };
  openBtn.addEventListener('click', () => setOpen(panel.hidden));
  document.getElementById('ex-close').addEventListener('click', () => {
    setOpen(false);
    openBtn.focus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) setOpen(false);
  });

  bindExportGroup('ex-scope', 'scope');
  bindExportGroup('ex-format', 'format');
  bindExportGroup('ex-detail', 'detail');

  document.getElementById('ex-copy').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const { text, count } = buildExportText();
    if (!count) return;
    const ok = await copyExportText(text);
    if (ok) flashButton(btn, 'Copied');
    else alert('Could not copy automatically. Use "Download file" instead.');
  });

  document.getElementById('ex-download').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const { text, count } = buildExportText();
    if (!count) return;
    const blob = new Blob([text], { type: (EXPORT_MIME[EXPORT_STATE.format] || 'text/plain') + ';charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = exportFileName();
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
    flashButton(btn, 'Downloaded');
  });
}

setupExportPanel();

(function setupShareLink() {
  const SHARE_URL = 'https://tinyurl.com/artnougrants';
  const copyBtn = document.getElementById('copy-share');
  const nativeBtn = document.getElementById('native-share');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(SHARE_URL);
        const original = copyBtn.textContent;
        copyBtn.textContent = 'Copied';
        copyBtn.classList.add('copied');
        setTimeout(() => { copyBtn.textContent = original; copyBtn.classList.remove('copied'); }, 1600);
      } catch (_) {
        window.prompt('Copy this link:', SHARE_URL);
      }
    });
  }
  if (nativeBtn && navigator.share) {
    nativeBtn.hidden = false;
    nativeBtn.addEventListener('click', async () => {
      try {
        await navigator.share({
          title: 'The Grant Desk',
          text: 'Paid open calls, fellowships and residencies in AI, tech, research, and digital and mixed-media arts.',
          url: SHARE_URL
        });
      } catch (_) { /* user cancelled or unsupported */ }
    });
  }
})();

(function setupPopovers() {
  // The popovers hang off their pill (right- or left-anchored), which at some
  // window widths pushes them past the screen edge. After opening, measure and
  // slide the panel back inside the viewport with a small gutter.
  const GUTTER = 12;
  const clampIntoView = (pop) => {
    pop.style.transform = '';
    const vw = document.documentElement.clientWidth;
    // 100vw in the CSS max-width includes a classic scrollbar; cap to the
    // usable width so the clamp can keep both gutters.
    pop.style.maxWidth = (vw - 2 * GUTTER) + 'px';
    const r = pop.getBoundingClientRect();
    let dx = 0;
    if (r.right > vw - GUTTER) dx = (vw - GUTTER) - r.right;
    if (r.left + dx < GUTTER) dx = GUTTER - r.left;
    if (dx) pop.style.transform = `translateX(${Math.round(dx)}px)`;
  };
  const clampOpen = () => {
    document.querySelectorAll('.strip-pop:not([hidden])').forEach(clampIntoView);
  };
  window.addEventListener('resize', clampOpen);
  const closeAll = () => {
    document.querySelectorAll('.strip-pop').forEach(p => p.setAttribute('hidden', ''));
    document.querySelectorAll('.strip-pill').forEach(b => b.setAttribute('aria-expanded', 'false'));
  };
  document.querySelectorAll('.strip-pill').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pop = document.getElementById(btn.dataset.pop);
      if (!pop) return;
      const wasOpen = !pop.hasAttribute('hidden');
      closeAll();
      if (!wasOpen) {
        pop.removeAttribute('hidden');
        btn.setAttribute('aria-expanded', 'true');
        clampIntoView(pop);
      }
    });
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.strip-pop, .strip-pill')) closeAll();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAll();
  });
})();
