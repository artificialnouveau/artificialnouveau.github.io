// The Grant Desk: The Watch for next round drawer and the page chrome that works without
// grants.json (archive drawer, collapsible sections). Starts load().
// Loaded in order by _index.src.html; top-level names are shared between the
// desk scripts as globals.

function setupWatchlist() {
  const section = document.getElementById('section-watchlist');
  if (!section) return;
  const btn = document.getElementById('watchlist-toggle');
  const meta = document.getElementById('meta-watchlist');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const items = section.querySelectorAll('.watchlist-list li');
  let visible = 0;
  items.forEach(li => {
    const until = li.getAttribute('data-watchlist-until');
    if (until) {
      const d = new Date(until + 'T23:59:59');
      if (!isNaN(d) && d < today) {
        li.remove();
        return;
      }
    }
    visible++;
  });
  if (visible === 0) {
    section.setAttribute('data-empty', 'true');
    return;
  }
  if (meta) meta.textContent = visible === 1 ? '1 candidate' : visible + ' candidates';
  if (btn) {
    btn.addEventListener('click', () => {
      const open = section.getAttribute('data-open') === 'true';
      section.setAttribute('data-open', open ? 'false' : 'true');
      btn.textContent = open ? 'Open drawer' : 'Close drawer';
    });
  }
}

// Page chrome that does not depend on grants.json, wired before load() so a
// failed fetch still leaves the sections, archive and watchlist usable.
(function setupPageChrome() {
  const archiveSection = document.getElementById('section-archive');
  const archiveBtn = document.getElementById('archive-toggle');
  archiveBtn.addEventListener('click', () => {
    const open = archiveSection.getAttribute('data-open') === 'true';
    archiveSection.setAttribute('data-open', open ? 'false' : 'true');
    archiveBtn.textContent = open ? 'Open drawer' : 'Close drawer';
  });

  setupWatchlist();

  document.querySelectorAll('.section-collapse').forEach(btn => {
    const section = btn.closest('.section');
    if (!section) return;
    // Clicking anywhere on the header row (label, title, meta, or the arrow)
    // toggles the section. The arrow's own click bubbles here, so it is not
    // bound separately (that would double-toggle and cancel out).
    const header = section.querySelector('.section-title') || btn;
    header.addEventListener('click', () => {
      const collapsed = section.getAttribute('data-collapsed') === 'true';
      section.setAttribute('data-collapsed', collapsed ? 'false' : 'true');
      btn.setAttribute('aria-expanded', collapsed ? 'true' : 'false');
      const heading = section.querySelector('.section-title h2')?.textContent?.trim() || 'section';
      btn.setAttribute('aria-label', (collapsed ? 'Collapse ' : 'Expand ') + heading);
    });
  });
})();

// The desk scripts are classic scripts at the end of <body>, run in order;
// DOMContentLoaded fires once all of them have, so load() can use them all.
document.addEventListener('DOMContentLoaded', load);
