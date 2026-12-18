// The Grant Desk: Grant cards: rendering, deadline moments, Google Calendar and copy text,
// sorting, load() (fetches grants.json and fills the sections) and the card
// action buttons (copy, add to calendar, show description).
// Loaded in order by _index.src.html; top-level names are shared between the
// desk scripts as globals.

// Outbound links carry our UTM attribution via withUtm() from
// /assets/js/with-utm.js, the same algorithm as with_utm() in the feeds.
const UTM_SOURCE = 'artificialnouveaugrantdesk';

function renderFolder(grant, category, today) {
  const a = document.createElement('a');
  a.className = 'folder';
  if (category === 'hot') a.classList.add('is-hot');
  if (category === 'long') a.classList.add('is-long');
  if (category === 'rolling') a.classList.add('is-rolling');
  if (category === 'archive') a.classList.add('is-archive');
  a.href = /^https?:\/\//i.test(grant.url || '') ? withUtm(grant.url, UTM_SOURCE) : '#';
  a.target = '_blank';
  a.rel = 'noopener noreferrer';

  const grantTypes = detectTypes(grant);
  const grantType = grantTypes[0];
  a.dataset.categories = grantCategories(grant).join(' ');
  a.dataset.regions = grantRegions(grant).join(' ');
  a.dataset.types = grantTypes.join(' ');
  a.dataset.amounts = detectAmountTiers(grant).join(' ');
  a.dataset.applicant = detectApplicant(grant);
  a.dataset.addedDate = grant.addedDate || '';
  a.dataset.fee = grant.fee === false ? 'false' : (grant.fee === true ? 'true' : 'unknown');
  a.dataset.eligibility = grant.eligibility || 'unknown';
  a.dataset.attendance = grant.attendance || 'unknown';
  a.dataset.careers = detectCareerLabels(grant).join(' ');
  a.dataset.durations = detectDurationBuckets(grant).join(' ');
  a.dataset.grantId = grant.id || '';
  a.dataset.grantTitle = grant.title || '';
  const _deadline = parseDate(grant.deadline);
  a.dataset.daysLeft = _deadline ? String(daysUntil(_deadline, today)) : '';
  a.dataset.search = [
    grant.title, grant.organization, grant.location, grant.region,
    grant.description, grant.amount,
    (grant.tags || []).join(' '),
    searchAliases(grant)
  ].filter(Boolean).join(' ').toLowerCase();

  // Tab always shows the opportunity type - first tags vary too much (region,
  // topic, medium) to be a stable label. Region has its own span below.
  const tabLabel = TAB_TYPE_LABELS[grantType] || 'OPEN CALL';
  const region = REGION_LABELS[grant.region] || grant.region || 'Open';
  const dl = deadlinePill(grant, today);

  const copyText = buildCopyText(grant, dl);
  a.dataset.copyText = copyText;

  const gcalUrl = buildGcalUrl(grant);
  if (gcalUrl) a.dataset.gcal = gcalUrl;

  const parts = [];
  parts.push(`<div class="card-actions">
    <span class="pick-btn" role="button" tabindex="0" data-pick-id="${escapeHtml(grant.id || '')}" aria-label="Save to shortlist" title="Save to shortlist">&#9733;</span>
    ${gcalUrl ? `<span class="cal-btn" role="button" tabindex="0" aria-label="Add deadline to Google Calendar" title="Add deadline to Google Calendar">+ Cal</span>` : ''}
    <span class="copy-btn" role="button" tabindex="0" aria-label="Copy grant info to clipboard">Copy info</span>
  </div>`);
  parts.push(`<span class="new-badge" aria-hidden="true">NEW</span>`);
  parts.push(`<span class="folder-tab">${escapeHtml(tabLabel)}</span>`);
  parts.push(`<span class="folder-region">${escapeHtml(region)}</span>`);
  parts.push(`<h3>${escapeHtml(grant.title)}</h3>`);
  if (grant.organization) parts.push(`<div class="org">${escapeHtml(grant.organization)}</div>`);
  if (grant.location) parts.push(`<div class="location">${escapeHtml(grant.location)}</div>`);
  if (grant.description) {
    parts.push(`<span class="desc-toggle" role="button" tabindex="0" aria-expanded="false">Show description &#9662;</span>`);
    parts.push(`<p class="desc" hidden>${escapeHtml(grant.description)}</p>`);
  }

  const meta = [];
  if (grant.amount) meta.push(`<span class="pill amount">${escapeHtml(grant.amount)}</span>`);
  meta.push(`<span class="pill deadline ${dl.cls}">${escapeHtml(dl.text)}</span>`);
  if (grant.duration) meta.push(`<span class="pill">${escapeHtml(grant.duration)}</span>`);
  if (grant.fee === false) meta.push(`<span class="pill">No application fee</span>`);
  parts.push(`<div class="meta-row">${meta.join('')}</div>`);

  if (grant.suggestedBy) {
    parts.push(`<div class="suggested-by">Suggested by ${escapeHtml(grant.suggestedBy)}</div>`);
  }

  a.innerHTML = parts.join('');
  return a;
}

// The stated closing moment of a grant with deadlineTime + deadlineTz, as
// { close: Date (an instant), label: '17:00 CET' }, else null. Mirrors
// deadline_moment() in generate_feed.py, so the shortlist export and the
// "Add to Google Calendar" link match the subscribed calendars.
function deadlineMoment(grant) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(grant.deadline || '');
  // Strict HH:MM, 00:00-23:59, exactly what deadline_moment() accepts.
  const t = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(grant.deadlineTime || '');
  const tz = grant.deadlineTz;
  if (!m || !t || !tz) return null;
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric',
      day: 'numeric', hour: 'numeric', minute: 'numeric'
    });
    // Wall-clock time in `tz` -> instant: start from the time read as UTC and
    // correct by the zone's offset twice (the second pass settles DST edges).
    const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +t[1], +t[2]);
    const wallAt = ts => {
      const p = {};
      for (const part of fmt.formatToParts(new Date(ts))) p[part.type] = +part.value;
      return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    };
    let ts = wall;
    for (let i = 0; i < 2; i++) ts = wall - (wallAt(ts) - ts);
    // A wall time skipped or repeated by a DST change names no single instant:
    // treat it as unreadable, like deadline_moment() (an all-day event).
    if (wallAt(ts) !== wall || wallAt(ts - 3600000) === wall || wallAt(ts + 3600000) === wall) return null;
    const close = new Date(ts);
    // Same labelling rule as deadline_moment(): letter abbreviations only for
    // European, American and Australian zones (en-GB knows CET, en-US EST,
    // en-AU AEDT), "<City> time" elsewhere.
    const city = tz.split('/').pop().replace(/_/g, ' ') + ' time';
    const locale = tz.startsWith('Australia/') ? 'en-AU' : tz.startsWith('America/') ? 'en-US' : 'en-GB';
    let abbr = new Intl.DateTimeFormat(locale, { timeZone: tz, timeZoneName: 'short' })
      .formatToParts(close).find(part => part.type === 'timeZoneName')?.value || tz;
    if (tz === 'Etc/GMT+12') abbr = 'AoE';
    else if (tz.startsWith('Etc/') || tz === 'UTC') abbr = abbr === 'GMT' ? 'UTC' : abbr.replace('GMT', 'UTC');
    else if (/^GMT[+-]/.test(abbr) || !/^(Europe|America|Australia)\//.test(tz)) abbr = city;
    return { close, label: t[1].padStart(2, '0') + ':' + t[2] + ' ' + abbr };
  } catch (e) {
    return null; // unknown zone
  }
}

// Build a Google Calendar "add event" URL for a grant's deadline: an all-day
// event on the deadline date (a stated closing time goes in the details only).
// Returns null for rolling/undated grants.
function buildGcalUrl(grant) {
  const d = parseDate(grant.deadline);
  if (!d) return null;
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  const moment = deadlineMoment(grant);
  const details = [
    moment ? 'Closes ' + grant.deadline + ' at ' + moment.label + '.' : '',
    grant.organization,
    grant.amount ? 'Award: ' + grant.amount : '',
    grant.url ? 'Apply: ' + withUtm(grant.url, UTM_SOURCE) : ''
  ].filter(Boolean).join('\n\n');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: 'Deadline: ' + (grant.title || 'Grant'),
    dates: icsDate(d) + '/' + icsDate(end),
    details: details
  });
  if (grant.location) params.set('location', grant.location);
  return 'https://calendar.google.com/calendar/render?' + params.toString();
}

// For the "Copy info" snippet, trim the full description down to its intro summary:
// cut at the first ALL-CAPS section label (e.g. "SUPPORT:", "ELIGIBILITY:", "APPLY:")
// and drop any trailing "Deadline: ..." restatement (the copy already lists the deadline once).
function shortenForCopy(desc) {
  if (!desc) return '';
  let text = String(desc).trim();
  const label = text.match(/[A-Z][A-Z\/ ]{2,}:/);
  if (label && label.index >= 60) text = text.slice(0, label.index).trim();
  text = text.replace(/(^|[.;!?])\s*(Deadlines?|DEADLINES?)\b[^.;!?]*[.;!?]?\s*$/, '$1').trim();
  return text;
}

// Sub-regions with no Region filter of their own. A grant whose title, organisation,
// location or tags name one of these places gets the alias words added to its search
// text, so "eastern europe", "baltic" or "balkans" finds it. Descriptions are left out
// because many of them list every eligible EU country.
const SEARCH_REGION_ALIASES = [
  {
    words: 'baltic baltics eastern europe',
    places: /lithuania|vilnius|kaunas|nida|latvia|riga|liepaja|estonia|tallinn|tartu|\bbaltic/
  },
  {
    words: 'balkans balkan south-eastern southeastern eastern europe',
    places: /serbia|belgrade|novi sad|croatia|zagreb|rijeka|slovenia|ljubljana|bosnia|sarajevo|montenegro|macedonia|skopje|albania|tirana|kosovo|pristina|balkan/
  },
  {
    words: 'central eastern europe',
    places: /poland|polish|warsaw|krakow|lublin|poznan|wroclaw|gdansk|czech|prague|brno|ceske|slovakia|bratislava|kosice|hungary|budapest|romania|bucharest|cluj|timisoara|bulgaria|sofia|plovdiv|ukrain|kyiv|lviv|kharkiv|odesa|moldova|chisinau|belarus|georgia\b|tbilisi|armenia|yerevan|eastern europe/
  }
];
function searchAliases(grant) {
  const text = [grant.title, grant.organization, grant.location, (grant.tags || []).join(' ')]
    .filter(Boolean).join(' ').toLowerCase();
  return SEARCH_REGION_ALIASES
    .filter(function (g) { return g.places.test(text); })
    .map(function (g) { return g.words; })
    .join(' ');
}

// Region codes map to the country/place words a free-text location might already use,
// so the copy can drop a redundant "US · United States ..." style prefix.
const REGION_SYNONYMS = {
  US: ['united states', 'usa', 'america', 'u.s.a', 'us', 'u.s'],
  UK: ['united kingdom', 'britain', 'england', 'scotland', 'wales', 'northern ireland', 'uk', 'u.k'],
  EU: ['european union', 'europe', 'european', 'eu'],
  NL: ['netherlands', 'nederland', 'holland', 'nl'],
  Canada: ['canada', 'canadian'],
  Australia: ['australia', 'australian', 'new zealand', 'aotearoa', 'nz'],
  Asia: ['asia', 'asian'],
  LatAm: ['latin america', 'south america', 'central america', 'caribbean', 'mexico', 'brazil', 'argentina', 'chile', 'colombia', 'peru'],
  Remote: ['remote', 'online', 'virtual'],
  Worldwide: ['worldwide', 'global', 'globally', 'international', 'anywhere']
};
function locationImpliesRegion(region, location) {
  const syns = REGION_SYNONYMS[region] || [region.toLowerCase()];
  const loc = location.toLowerCase();
  return syns.some(function (s) {
    if (s.length <= 3) {
      return new RegExp('\\b' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(loc);
    }
    return loc.indexOf(s) !== -1;
  });
}

function buildCopyText(grant, dl) {
  const lines = [];
  lines.push(grant.title);
  // Skip the organization line when the title already contains the org name (avoids "Lux Capital Fellowship 2026" / "Lux Capital").
  if (grant.organization && !String(grant.title || '').toLowerCase().includes(String(grant.organization).toLowerCase())) {
    lines.push(grant.organization);
  }
  const region = grant.region ? String(grant.region).trim() : '';
  const location = grant.location ? String(grant.location).trim() : '';
  let loc;
  if (region && location) {
    // Drop the region prefix when the location text already implies it (e.g. "US · United States ...").
    loc = locationImpliesRegion(region, location) ? location : (region + ' · ' + location);
  } else {
    loc = region || location;
  }
  if (loc) lines.push(loc);
  const moneyLine = [];
  if (grant.amount) moneyLine.push(grant.amount);
  if (grant.duration) moneyLine.push(grant.duration);
  if (moneyLine.length) lines.push(moneyLine.join(' · '));
  const deadlineDate = parseDate(grant.deadline);
  if (deadlineDate) {
    lines.push('Deadline: ' + formatDate(deadlineDate));
  } else {
    lines.push('Deadline: Rolling / undated');
  }
  lines.push('');
  const shortDesc = shortenForCopy(grant.description);
  if (shortDesc) {
    lines.push(shortDesc);
    lines.push('');
  }
  if (grant.url) lines.push('Apply: ' + withUtm(grant.url, UTM_SOURCE));
  const pageUrl = new URL('.', window.location.href).toString();
  lines.push('More grants: ' + pageUrl);
  return lines.join('\n');
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function sortByDeadline(a, b) {
  const da = parseDate(a.deadline);
  const db = parseDate(b.deadline);
  if (da && db) return da - db;
  if (da && !db) return -1;
  if (!da && db) return 1;
  return (a.title || '').localeCompare(b.title || '');
}

function sortArchive(a, b) {
  const da = parseDate(a.deadline);
  const db = parseDate(b.deadline);
  if (da && db) return db - da;
  return 0;
}

// Full grant records keyed by id, so the export can rebuild rich text from the
// source data instead of scraping it back out of the rendered cards.
const GRANT_INDEX = new Map();

async function load() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const todayEl = document.getElementById('today-date');
  todayEl.textContent = 'Today: ' + today.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  let data;
  try {
    const res = await fetch('grants.json', { cache: 'no-cache' });
    data = await res.json();
  } catch (err) {
    console.error('Failed to load grants.json', err);
    document.getElementById('grid-hot').innerHTML = '<div class="empty-state">Could not load grants.json. Check the file exists at /smalltools/grants/grants.json.</div>';
    return;
  }

  const buckets = { hot: [], new: [], long: [], rolling: [], archive: [] };
  for (const grant of (data.grants || [])) {
    const cat = categorise(grant, today);
    if (!cat) continue; // closed > 365 days ago, hide from page
    if (grant.id) GRANT_INDEX.set(grant.id, grant);
    buckets[cat].push(grant);
  }

  buckets.hot.sort(sortByDeadline);
  buckets.new.sort(sortByDeadline);
  buckets.long.sort(sortByDeadline);
  buckets.rolling.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  buckets.archive.sort(sortArchive);

  const renderInto = (id, list, cat) => {
    const grid = document.getElementById(id);
    grid.innerHTML = '';
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = cat === 'archive' ? 'Drawer empty. Nothing has expired yet.' : 'Empty pile. No grants in this category.';
      grid.appendChild(empty);
      return;
    }
    for (const g of list) grid.appendChild(renderFolder(g, cat, today));
  };

  renderInto('grid-hot', buckets.hot, 'hot');
  renderInto('grid-new', buckets.new, 'new');
  renderInto('grid-long', buckets.long, 'long');
  renderInto('grid-rolling', buckets.rolling, 'rolling');
  renderInto('grid-archive', buckets.archive, 'archive');

  buildFilterChips();
  restoreFilterState();
  refreshPickStates();
  refreshExportCounts();
  loadPrevVisit();
  loadSeenIds();
  setupNewBanner(data.grants || []);
  markFolderNewness(data.grants || []);
  refreshNewBanner(data.grants || []);
  recordSeenIds(data.grants || []);

  document.getElementById('meta-hot').textContent = buckets.hot.length === 1 ? '1 grant' : `${buckets.hot.length} grants`;
  document.getElementById('meta-new').textContent = buckets.new.length === 1 ? '1 grant' : `${buckets.new.length} grants`;
  document.getElementById('meta-long').textContent = buckets.long.length === 1 ? '1 grant' : `${buckets.long.length} grants`;
  document.getElementById('meta-rolling').textContent = buckets.rolling.length === 1 ? '1 grant' : `${buckets.rolling.length} grants`;
  document.getElementById('meta-archive').textContent = buckets.archive.length === 1 ? '1 grant' : `${buckets.archive.length} grants`;

  const activeCount = buckets.hot.length + buckets.new.length + buckets.long.length + buckets.rolling.length;
  const activeEl = document.getElementById('active-count');
  if (activeEl) activeEl.textContent = activeCount;
}


document.addEventListener('click', async (e) => {
  const btn = e.target.closest('.copy-btn');
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  const folder = btn.closest('.folder');
  if (!folder) return;
  const text = folder.dataset.copyText || '';
  const original = btn.textContent;
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = 'Copied';
    btn.classList.add('copied');
  } catch (err) {
    window.prompt('Copy this:', text);
  }
  setTimeout(() => {
    btn.textContent = original;
    btn.classList.remove('copied');
  }, 1600);
});

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.cal-btn');
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  const folder = btn.closest('.folder');
  const url = folder && folder.dataset.gcal;
  if (url) window.open(url, '_blank', 'noopener');
});

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.desc-toggle');
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  const folder = btn.closest('.folder');
  if (!folder) return;
  const desc = folder.querySelector('.desc');
  if (!desc) return;
  const isHidden = desc.hasAttribute('hidden');
  if (isHidden) {
    desc.removeAttribute('hidden');
    btn.setAttribute('aria-expanded', 'true');
    btn.innerHTML = 'Hide description &#9652;';
  } else {
    desc.setAttribute('hidden', '');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = 'Show description &#9662;';
  }
});

document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && (e.target.classList.contains('copy-btn') || e.target.classList.contains('cal-btn') || e.target.classList.contains('pick-btn') || e.target.classList.contains('desc-toggle'))) {
    e.preventDefault();
    e.target.click();
  }
});
