// The Grant Desk: Filter facets: chips, remembered filters, the facet bar, applyFilters and
// the "new since last visit" banner.
// Loaded in order by _index.src.html; top-level names are shared between the
// desk scripts as globals.

// Category filter chips, alphabetical by label; 'Other' stays last as the
// catch-all. A chip naming a taxonomy group (media-arts) takes that group's
// members, so the site filter and the group's feeds hold the same categories.
const CATEGORY_GROUP_MEMBERS = Object.fromEntries(TAXONOMY.categoryGroups.map(g => [g.slug, g.members]));
const CATEGORY_GROUPS = TAXONOMY.siteCategoryChips.map(c => ({
  values: c.group ? CATEGORY_GROUP_MEMBERS[c.group] : c.values,
  label: c.label,
}));

const MULTI_FILTER_KEYS = ['category', 'region', 'type', 'applicant', 'amount', 'added', 'fee', 'eligibility', 'attendance', 'career', 'duration'];
const FILTER_STATE = { deadline: '', search: '' };
for (const k of MULTI_FILTER_KEYS) FILTER_STATE[k] = new Set();

// --- Remember my filters ---
// Chip selections and the deadline threshold persist in this browser's
// localStorage and are restored on the next visit. The free-text search box is
// deliberately not remembered. "Clear all" resets the saved state too.
const FILTERS_STORE_KEY = 'grantdesk-filters-v1';

function saveFilterState() {
  try {
    const data = {};
    for (const k of MULTI_FILTER_KEYS) data[k] = [...FILTER_STATE[k]];
    data.deadline = FILTER_STATE.deadline;
    localStorage.setItem(FILTERS_STORE_KEY, JSON.stringify(data));
  } catch (e) {}
}

function restoreFilterState() {
  let data = null;
  try {
    const raw = localStorage.getItem(FILTERS_STORE_KEY);
    if (raw) data = JSON.parse(raw);
  } catch (e) {}
  if (!data) return;
  let any = false;
  // Chips only render for values present in the data, so a saved value whose
  // chip no longer exists would hide cards with no visible way to clear it.
  const chipValues = k => new Set([...document.querySelectorAll('#filter-' + k + ' .chip')]
    .flatMap(c => (c.dataset.value || '').split(',').filter(Boolean)));
  for (const k of MULTI_FILTER_KEYS) {
    if (Array.isArray(data[k]) && data[k].length) {
      const valid = chipValues(k);
      const vals = data[k].map(String).filter(v => valid.has(v));
      if (vals.length) {
        FILTER_STATE[k] = new Set(vals);
        any = true;
      }
    }
  }
  if (typeof data.deadline === 'string' && data.deadline && chipValues('deadline').has(data.deadline)) {
    FILTER_STATE.deadline = data.deadline;
    any = true;
  }
  if (!any) return;
  document.querySelectorAll('#facet-bar .filter-group').forEach(g => {
    const k = g.dataset.filter;
    if (k === 'deadline') {
      g.querySelectorAll('.chip').forEach(c =>
        c.classList.toggle('is-active', (c.dataset.value || '') === FILTER_STATE.deadline));
    } else if (FILTER_STATE[k]) {
      syncChipGroup(g, k);
    }
  });
  applyFilters();
}

function syncChipGroup(group, key) {
  const all = group.querySelector('.chip[data-value=""]');
  const others = group.querySelectorAll('.chip:not([data-value=""])');
  if (FILTER_STATE[key].size === 0) {
    if (all) all.classList.add('is-active');
    others.forEach(c => c.classList.remove('is-active'));
  } else {
    if (all) all.classList.remove('is-active');
    others.forEach(c => {
      const values = (c.dataset.value || '').split(',').filter(Boolean);
      c.classList.toggle('is-active', values.length > 0 && values.every(v => FILTER_STATE[key].has(v)));
    });
  }
}

function bindMultiSelectGroup(group, key) {
  if (!group) return;
  group.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip || !group.contains(chip)) return;
    const raw = chip.dataset.value || '';
    if (raw === '') {
      FILTER_STATE[key].clear();
    } else {
      const values = raw.split(',').filter(Boolean);
      const allPresent = values.every(v => FILTER_STATE[key].has(v));
      if (allPresent) {
        values.forEach(v => FILTER_STATE[key].delete(v));
      } else {
        values.forEach(v => FILTER_STATE[key].add(v));
      }
    }
    syncChipGroup(group, key);
    applyFilters();
  });
}

// Single-select chip group (one value at a time, or All). Used by the
// "Time to apply" deadline filter, where overlapping thresholds would be
// ambiguous as a multi-select.
function bindSingleSelectGroup(group, key) {
  if (!group) return;
  group.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip || !group.contains(chip)) return;
    FILTER_STATE[key] = chip.dataset.value || '';
    group.querySelectorAll('.chip').forEach(c =>
      c.classList.toggle('is-active', (c.dataset.value || '') === FILTER_STATE[key]));
    applyFilters();
  });
}

// --- Facet bar: popover open/close, button summaries, active-filter row ---

function initFacetBar() {
  const bar = document.getElementById('facet-bar');
  if (!bar) return;
  const facets = Array.from(bar.querySelectorAll('.facet'));
  const closeAll = () => facets.forEach(f => {
    f.classList.remove('is-open');
    const p = f.querySelector('.facet-panel');
    if (p) p.hidden = true;
    const b = f.querySelector('.facet-btn');
    if (b) b.setAttribute('aria-expanded', 'false');
  });
  facets.forEach(f => {
    const btn = f.querySelector('.facet-btn');
    const panel = f.querySelector('.facet-panel');
    if (!btn || !panel) return;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = f.classList.contains('is-open');
      closeAll();
      if (!wasOpen) {
        f.classList.add('is-open');
        panel.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
      }
    });
    // Clicks inside a panel (toggling chips) keep the panel open.
    panel.addEventListener('click', (e) => e.stopPropagation());
  });
  document.addEventListener('click', closeAll);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });
}

function chipLabelText(chip) {
  const clone = chip.cloneNode(true);
  clone.querySelectorAll('.chip-count').forEach(n => n.remove());
  return clone.textContent.trim();
}

function updateFacetSummaries() {
  const bar = document.getElementById('facet-bar');
  if (!bar) return;
  bar.querySelectorAll('.facet').forEach(f => {
    const btn = f.querySelector('.facet-btn');
    const group = f.querySelector('.filter-group');
    if (!btn || !group) return;
    const base = f.dataset.facetLabel || '';
    const active = Array.from(group.querySelectorAll('.chip.is-active:not([data-value=""])'));
    if (!active.length) {
      btn.textContent = base;
      btn.classList.remove('has-selection');
      return;
    }
    btn.classList.add('has-selection');
    const names = active.map(chipLabelText);
    btn.textContent = names.length === 1 ? `${base}: ${names[0]}` : `${base}: ${names[0]} +${names.length - 1}`;
  });
}

function renderActiveFilters() {
  const row = document.getElementById('active-filters');
  const bar = document.getElementById('facet-bar');
  if (!row || !bar) return;
  const entries = [];
  bar.querySelectorAll('.facet').forEach(f => {
    const group = f.querySelector('.filter-group');
    if (!group) return;
    const isSingle = group.dataset.filter === 'deadline';
    group.querySelectorAll('.chip.is-active:not([data-value=""])').forEach(chip => {
      // Removing a single-select value means resetting that group to All.
      const removeTarget = isSingle ? group.querySelector('.chip[data-value=""]') : chip;
      entries.push({ removeTarget, label: chipLabelText(chip) });
    });
  });
  row.innerHTML = '';
  if (!entries.length) { row.hidden = true; return; }
  row.hidden = false;
  const lbl = document.createElement('span');
  lbl.className = 'af-label';
  lbl.textContent = 'Active:';
  row.appendChild(lbl);
  entries.forEach(({ removeTarget, label }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip af-chip';
    b.appendChild(document.createTextNode(label));
    const x = document.createElement('span');
    x.className = 'af-x';
    x.textContent = '×';
    b.appendChild(x);
    b.addEventListener('click', () => { if (removeTarget) removeTarget.click(); });
    row.appendChild(b);
  });
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'chip af-clear';
  clear.textContent = 'Clear all';
  clear.addEventListener('click', clearAllFilters);
  row.appendChild(clear);
}

function clearAllFilters() {
  MULTI_FILTER_KEYS.forEach(k => FILTER_STATE[k].clear());
  FILTER_STATE.deadline = '';
  document.querySelectorAll('#facet-bar .filter-group').forEach(g => {
    if (g.dataset.filter === 'deadline') {
      g.querySelectorAll('.chip').forEach(c =>
        c.classList.toggle('is-active', (c.dataset.value || '') === ''));
    } else {
      syncChipGroup(g, g.dataset.filter);
    }
  });
  applyFilters();
}

// Per-option counts for the browsable facets, computed over live (non-archived)
// cards once at build time.
function addChipCounts() {
  const folders = Array.from(document.querySelectorAll('.folder')).filter(f => !f.closest('#section-archive'));
  // Filter key -> the card's space-separated dataset attribute it matches.
  const datasetKeys = {
    category: 'categories',
    region: 'regions',
    type: 'types',
    fee: 'fee',
    eligibility: 'eligibility',
    attendance: 'attendance',
    career: 'careers',
    duration: 'durations',
  };
  for (const [key, attr] of Object.entries(datasetKeys)) {
    const group = document.getElementById('filter-' + key);
    if (!group) continue;
    group.querySelectorAll('.chip:not([data-value=""])').forEach(chip => {
      const values = (chip.dataset.value || '').split(',').filter(Boolean);
      const n = folders.filter(f => {
        const labels = (f.dataset[attr] || '').split(' ');
        return values.some(v => labels.includes(v));
      }).length;
      const span = document.createElement('span');
      span.className = 'chip-count';
      span.textContent = String(n);
      chip.appendChild(span);
    });
  }
}

const SEED_REGIONS = TAXONOMY.regions.map(r => r.slug);

function buildFilterChips() {
  const folders = Array.from(document.querySelectorAll('.folder'));
  const regions = new Set(SEED_REGIONS);
  const types = new Set();
  const categories = new Set();
  for (const f of folders) {
    for (const r of (f.dataset.regions || '').split(' ')) if (r) regions.add(r);
    for (const t of (f.dataset.types || '').split(' ')) if (t) types.add(t);
    for (const c of (f.dataset.categories || '').split(' ')) if (c) categories.add(c);
  }

  // Region chips sort alphabetically by their visible label.
  const regionLabel = r => (r === 'Remote' || r === 'Worldwide') ? 'Remote/Worldwide'
    : r === 'LatAm' ? 'Latin America' : (REGION_LABELS[r] || r);
  const sortedRegions = [...regions].sort((a, b) => regionLabel(a).localeCompare(regionLabel(b)));

  // Type chips sort alphabetically by label, with Other always last.
  const typeLabel = t => TYPE_LABELS[t] || t;
  const sortedTypes = [...types].sort((a, b) => (a === 'other') - (b === 'other') || typeLabel(a).localeCompare(typeLabel(b)));

  const categoryGroup = document.getElementById('filter-category');
  for (const g of CATEGORY_GROUPS) {
    // 'Other' always renders so the catch-all is visible even while empty.
    if (!g.values.some(v => categories.has(v)) && g.values[0] !== 'other') continue;
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.type = 'button';
    btn.dataset.value = g.values.join(',');
    btn.textContent = g.label;
    categoryGroup.appendChild(btn);
  }

  const regionGroup = document.getElementById('filter-region');
  const seenRegionChips = new Set();
  for (const r of sortedRegions) {
    let value = r, label = REGION_LABELS[r] || r;
    if (r === 'Remote' || r === 'Worldwide') {
      value = 'Remote,Worldwide';
      label = 'Remote/Worldwide';
      if (seenRegionChips.has(value)) continue;
    }
    if (r === 'LatAm') label = 'Latin America';
    seenRegionChips.add(value);
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.type = 'button';
    btn.dataset.value = value;
    btn.textContent = label;
    regionGroup.appendChild(btn);
  }

  const typeGroup = document.getElementById('filter-type');
  for (const t of sortedTypes) {
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.type = 'button';
    btn.dataset.value = t;
    btn.textContent = TYPE_LABELS[t] || t;
    typeGroup.appendChild(btn);
  }

  bindMultiSelectGroup(categoryGroup, 'category');
  bindMultiSelectGroup(regionGroup, 'region');
  bindMultiSelectGroup(typeGroup, 'type');

  const applicantGroup = document.getElementById('filter-applicant');
  bindMultiSelectGroup(applicantGroup, 'applicant');

  const amountGroup = document.getElementById('filter-amount');
  bindMultiSelectGroup(amountGroup, 'amount');

  const addedGroup = document.getElementById('filter-added');
  bindMultiSelectGroup(addedGroup, 'added');

  for (const k of ['fee', 'eligibility', 'attendance', 'career', 'duration']) {
    bindMultiSelectGroup(document.getElementById('filter-' + k), k);
  }

  const deadlineGroup = document.getElementById('filter-deadline');
  bindSingleSelectGroup(deadlineGroup, 'deadline');

  const searchInput = document.getElementById('filter-search');
  const searchClear = document.getElementById('filter-search-clear');
  if (searchInput && searchClear) {
    searchInput.addEventListener('input', () => {
      FILTER_STATE.search = searchInput.value.trim();
      searchClear.hidden = !FILTER_STATE.search;
      applyFilters();
    });
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      FILTER_STATE.search = '';
      searchClear.hidden = true;
      applyFilters();
      searchInput.focus();
    });
  }

  initFacetBar();
  addChipCounts();
  updateFacetSummaries();
  updateSectionCounts();
}

function applyFilters() {
  const folders = document.querySelectorAll('.folder');
  const searchTerms = FILTER_STATE.search
    ? FILTER_STATE.search.toLowerCase().split(/\s+/).filter(Boolean)
    : [];
  const now = new Date();
  folders.forEach(f => {
    let show = true;
    // Multi-label groups: a card matches if ANY of its labels is selected.
    const matchesAny = (state, attr) =>
      !state.size || (f.dataset[attr] || '').split(' ').some(v => v && state.has(v));

    if (!matchesAny(FILTER_STATE.category, 'categories')) show = false;
    if (!matchesAny(FILTER_STATE.region, 'regions')) show = false;
    if (!matchesAny(FILTER_STATE.type, 'types')) show = false;
    if (FILTER_STATE.applicant.size) {
      const ap = f.dataset.applicant;
      if (ap !== 'both' && !FILTER_STATE.applicant.has(ap)) show = false;
    }
    if (!matchesAny(FILTER_STATE.amount, 'amounts')) show = false;
    if (!matchesAny(FILTER_STATE.fee, 'fee')) show = false;
    if (!matchesAny(FILTER_STATE.eligibility, 'eligibility')) show = false;
    if (!matchesAny(FILTER_STATE.attendance, 'attendance')) show = false;
    if (!matchesAny(FILTER_STATE.career, 'careers')) show = false;
    if (!matchesAny(FILTER_STATE.duration, 'durations')) show = false;
    if (FILTER_STATE.added.size) {
      const addedDate = parseDate(f.dataset.addedDate);
      if (!addedDate) {
        show = false;
      } else {
        const daysSinceAdded = -daysUntil(addedDate, now);
        let matches = false;
        // A queued future addedDate is not "recently added" yet.
        if (daysSinceAdded < 0) show = false;
        else {
        if (FILTER_STATE.added.has('48h') && daysSinceAdded < 2) matches = true;
        if (FILTER_STATE.added.has('7d') && daysSinceAdded <= 7) matches = true;
        if (FILTER_STATE.added.has('30d') && daysSinceAdded <= 30) matches = true;
        if (!matches) show = false;
        }
      }
    }
    if (FILTER_STATE.deadline) {
      // Hide grants with fewer than N days left so short-fuse deadlines do not
      // clutter the view. Rolling/undated grants (empty daysLeft) are always
      // open, so they always pass.
      const threshold = parseInt(FILTER_STATE.deadline, 10);
      const dl = f.dataset.daysLeft;
      if (dl !== '') {
        const days = parseInt(dl, 10);
        if (isNaN(days) || days < threshold) show = false;
      }
    }
    if (searchTerms.length) {
      const hay = f.dataset.search || '';
      if (!searchTerms.every(term => hay.includes(term))) show = false;
    }
    f.classList.toggle('filtered-out', !show);
  });

  updateSectionCounts();
  updateFacetSummaries();
  renderActiveFilters();
  saveFilterState();
}

// Section header counts. A card can be hidden by the regular filters
// (.filtered-out) or by the "Show only new" toggle (.not-new); the headers
// must reflect both, so this runs after either changes.
function updateSectionCounts() {
  const sectionMap = {
    'section-hot': 'meta-hot',
    'section-new': 'meta-new',
    'section-long': 'meta-long',
    'section-rolling': 'meta-rolling',
    'section-archive': 'meta-archive',
  };
  for (const [secId, metaId] of Object.entries(sectionMap)) {
    const section = document.getElementById(secId);
    if (!section) continue;
    const total = section.querySelectorAll('.folder').length;
    const visible = section.querySelectorAll('.folder:not(.filtered-out):not(.not-new):not(.not-shortlisted)').length;
    const meta = document.getElementById(metaId);
    if (!meta) continue;
    if (total === visible) {
      meta.textContent = total === 1 ? '1 grant' : `${total} grants`;
    } else {
      meta.textContent = `${visible} of ${total} shown`;
    }
  }
  const countEl = document.getElementById('filter-result-count');
  if (countEl) {
    const live = Array.from(document.querySelectorAll('.folder')).filter(f => !f.closest('#section-archive'));
    const visible = live.filter(f =>
      !f.classList.contains('filtered-out') && !f.classList.contains('not-new') && !f.classList.contains('not-shortlisted')).length;
    countEl.textContent = visible === live.length
      ? `${live.length} open calls`
      : `${visible} of ${live.length} open calls`;
  }
  refreshExportCounts();
}

// --- "New since last visit" tracking ---
const VISIT_TS_KEY = 'grantdesk-last-visit-ts';
const ACK_KEY = 'grantdesk-ack-date';
// IDs acknowledged on the ack day itself. addedDate has day granularity, so a date
// alone cannot tell grants seen at click time from ones added later that same day.
const ACK_IDS_KEY = 'grantdesk-ack-ids';

// Acks written before this key existed have no list; they read as empty, so that
// day's grants show as new once more (deliberate: the old whole-day ack was what hid
// same-day additions). Parsed once per stored value, since isNewGrant runs per grant.
let ACK_IDS_CACHE = { raw: undefined, ids: new Set() };
function loadAckIds() {
  const raw = localStorage.getItem(ACK_IDS_KEY);
  if (raw !== ACK_IDS_CACHE.raw) {
    let ids = new Set();
    if (raw !== null) {
      try { ids = new Set(JSON.parse(raw)); } catch (e) { ids = new Set(); }
    }
    ACK_IDS_CACHE = { raw, ids };
  }
  return ACK_IDS_CACHE.ids;
}
let PREV_VISIT_DATE = null; // calendar date (YYYY-MM-DD) of the previous visit
let NEW_ONLY = false;

// Grant IDs this browser has already been shown, each with the time it was first
// shown while flagged NEW (0 = was already old when recorded). This is what decides
// newness once it exists: a grant is new only until a later visit has seen it, so
// yesterday's additions stop being NEW as soon as you've looked at them, while a
// late-evening addition you never saw stays NEW. null = nothing recorded yet (first
// visit, or a browser from before this key existed), which falls back to the
// date-based rules in isNewGrant for that one visit.
const SEEN_KEY = 'grantdesk-seen-ids';
// Return trips within this span keep the badges, so a refresh or coming back
// later the same day does not wipe what you were in the middle of reading.
const SEEN_GRACE_MS = 6 * 60 * 60 * 1000;
let PREV_SEEN = null;

function loadSeenIds() {
  PREV_SEEN = null;
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (raw) {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') PREV_SEEN = new Map(Object.entries(obj));
    }
  } catch (e) { PREV_SEEN = null; }
}

// Store every grant that has arrived (not future-queued) as seen. IDs already on
// record keep their first-seen time; newcomers get "now" if they are showing as
// NEW on this visit, else 0. IDs no longer in the data are dropped.
function recordSeenIds(grants) {
  const today = localDayStr();
  const now = Date.now();
  const out = {};
  for (const g of grants) {
    if (!g.id || (g.addedDate && g.addedDate > today)) continue;
    const first = PREV_SEEN ? PREV_SEEN.get(g.id) : undefined;
    out[g.id] = first !== undefined ? first : (isNewGrant(g) ? now : 0);
  }
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(out)); } catch (e) { /* storage full or blocked */ }
}

// Local calendar day (YYYY-MM-DD). toISOString() would give the UTC day, which
// misclassifies today's additions as "future queued" for visitors east of UTC
// (e.g. NL between midnight and 1-2am).
function localDayStr(d) {
  const dt = d || new Date();
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
}

function loadPrevVisit() {
  // The retired calendar-day "last seen" key; the previous-visit timestamp
  // below replaced it, so clear it from older browsers.
  localStorage.removeItem('grantdesk-last-seen');
  // Record the previous visit, then refresh the timestamp for the next load.
  const prevVisit = parseInt(localStorage.getItem(VISIT_TS_KEY) || '0', 10);
  const now = Date.now();
  // Calendar date of the previous visit, used to bound the "new since last visit"
  // window precisely instead of a fixed now-minus-24h span (which let yesterday's
  // additions linger as "new" for up to ~48h for same-day return visitors).
  PREV_VISIT_DATE = prevVisit > 0
    ? localDayStr(new Date(prevVisit))
    : null;
  localStorage.setItem(VISIT_TS_KEY, String(now));
}

// Minimum number of days an addition stays marked NEW. Without this floor, a
// grant added late in the evening stopped being "new" at midnight for anyone
// who had visited that evening, because newness rolled over per calendar day.
// 1 means: still flagged through the whole day after it was added, so at least
// 24 hours (addedDate has day granularity, so this is the finest floor possible).
const NEW_MIN_DAYS = 1;

function isNewGrant(grant) {
  if (!grant.addedDate) return false;
  const todayStr = localDayStr();
  // A future (queued) addedDate must not count as new until it actually arrives,
  // otherwise it would show as new forever.
  if (grant.addedDate > todayStr) return false;
  // "Mark as seen" clears everything added before the day it was clicked, plus the
  // same-day grants that were on the page at that moment.
  const ack = localStorage.getItem(ACK_KEY);
  if (ack && grant.addedDate < ack) return false;
  if (ack && grant.addedDate === ack) {
    if (loadAckIds().has(grant.id)) return false;
  }
  // Once this browser has a seen-ID record, it alone decides: new until a visit
  // after the grace period has shown it.
  if (PREV_SEEN) {
    const first = PREV_SEEN.get(grant.id);
    if (first === undefined) return true;
    return first > 0 && (Date.now() - first) < SEEN_GRACE_MS;
  }
  // Fallback for a browser with no seen-ID record yet (one visit only).
  // Anything added within the last NEW_MIN_DAYS days stays new until explicitly
  // acknowledged, so late additions survive the midnight rollover.
  const windowStart = localDayStr(new Date(Date.now() - NEW_MIN_DAYS * 86400000));
  if (grant.addedDate >= windowStart) return true;
  // Older than the window: new only if added strictly after the previous
  // visit's calendar day (covers visitors who were away longer than the window).
  // First-ever visit: only the recent window counts, not the whole backlog.
  return !!PREV_VISIT_DATE && grant.addedDate > PREV_VISIT_DATE;
}

function markFolderNewness(grants) {
  const idToNew = new Map();
  for (const g of grants) idToNew.set(g.id, isNewGrant(g));
  document.querySelectorAll('.folder').forEach(f => {
    f.classList.toggle('is-new', !!idToNew.get(f.dataset.grantId));
  });
}

function refreshNewBanner(grants) {
  const newCount = grants.filter(isNewGrant).length;
  const status = document.getElementById('new-status');
  const toggle = document.getElementById('new-toggle');
  const dismiss = document.getElementById('new-dismiss');
  if (!status || !toggle || !dismiss) return;
  toggle.disabled = false;
  dismiss.disabled = false;
  if (newCount === 0) {
    status.textContent = 'All caught up. Nothing new since your last visit.';
    toggle.title = 'Filter to grants added since your last visit (currently 0).';
    dismiss.title = 'Mark these as seen, clearing the NEW badges and banner.';
  } else {
    status.innerHTML = '<strong>' + newCount + '</strong> new since your last visit';
    toggle.title = 'Filter the page to grants added since your last visit.';
    dismiss.title = 'Mark these as seen, clearing the NEW badges and banner until something else lands.';
  }
}

function applyNewFilter() {
  document.querySelectorAll('.folder').forEach(f => {
    if (!NEW_ONLY) f.classList.remove('not-new');
    else f.classList.toggle('not-new', !f.classList.contains('is-new'));
  });
  updateSectionCounts();
}

function setupNewBanner(grants) {
  const toggle = document.getElementById('new-toggle');
  const dismiss = document.getElementById('new-dismiss');
  if (!toggle || !dismiss) return;
  toggle.addEventListener('click', () => {
    NEW_ONLY = !NEW_ONLY;
    toggle.classList.toggle('is-active', NEW_ONLY);
    toggle.setAttribute('aria-pressed', String(NEW_ONLY));
    toggle.textContent = NEW_ONLY ? 'Show all' : 'Show only new';
    applyNewFilter();
  });
  dismiss.addEventListener('click', () => {
    const today = localDayStr();
    // Record exactly which same-day grants were seen, so grants added later today
    // still show as new. Merge with an earlier click on the same day.
    const prevAck = localStorage.getItem(ACK_KEY);
    const ackIds = new Set(prevAck === today ? loadAckIds() : []);
    for (const g of grants) if (g.addedDate === today && g.id) ackIds.add(g.id);
    localStorage.setItem(ACK_KEY, today);
    localStorage.setItem(ACK_IDS_KEY, JSON.stringify([...ackIds]));
    NEW_ONLY = false;
    toggle.classList.remove('is-active');
    toggle.setAttribute('aria-pressed', 'false');
    toggle.textContent = 'Show only new';
    markFolderNewness(grants);
    applyNewFilter();
    refreshNewBanner(grants);
  });
}
