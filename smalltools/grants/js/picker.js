// The Grant Desk: The calendar and RSS subscribe pickers (slot order mirrors
// calendar_filename() and feed_filename() in feeds.py and ics.py).
// Loaded in order by _index.src.html; top-level names are shared between the
// desk scripts as globals.

(function setupCalendarSelector() {
  const regionSel = document.getElementById('cal-region');
  const catFieldset = document.getElementById('cal-categories');
  const typeFieldset = document.getElementById('cal-types');
  const urlList = document.getElementById('cal-url-list');
  const openBtn = document.getElementById('cal-open-btn');
  const copyBtn = document.getElementById('copy-cal');
  const noteEl = document.getElementById('cal-note');
  if (!regionSel || !urlList || !copyBtn) return;

  // Type-sliced calendars are pruned when the slice holds no dated, unexpired
  // call, so check the manifest before offering one. On fetch failure we stop
  // checking rather than blocking every choice.
  let typedCalendars = null;
  let emptyCalendars = new Set();
  fetch('feeds-manifest.json')
    .then(r => r.ok ? r.json() : null)
    .then(j => {
      if (!j) return;
      if (j.emptyCalendars) emptyCalendars = new Set(j.emptyCalendars);
      if (j.typedCalendars) typedCalendars = new Set(j.typedCalendars);
      update();
    })
    .catch(() => {});

  const ticked = (fs) => fs
    ? Array.from(fs.querySelectorAll('input[type=checkbox]:checked')).map(c => c.value).filter(Boolean)
    : [];

  // "All categories" and "All types" are on by default and mutually exclusive
  // with the specific options, matching the RSS picker: an empty value is what
  // "all" means to the filename.
  const allCatBox = catFieldset ? catFieldset.querySelector('input[data-all]') : null;
  const allTypeBox = typeFieldset ? typeFieldset.querySelector('input[data-all]') : null;
  const normaliseAll = (fs, allBox, clicked) => {
    if (!fs || !allBox) return;
    const specific = Array.from(fs.querySelectorAll('input[type=checkbox]'))
      .filter(c => c !== allBox);
    if (clicked === allBox) {
      if (allBox.checked) specific.forEach(c => { c.checked = false; });
      else if (!specific.some(c => c.checked)) allBox.checked = true;
      return;
    }
    allBox.checked = !specific.some(c => c.checked);
  };

  // Same slot order as calendar_filename() in generate_feed.py.
  const buildName = (cat, region, type) => {
    const parts = ['calendar'];
    if (cat) { parts.push('cat'); parts.push(cat); }
    if (region) parts.push(region);
    if (type) parts.push(type);
    if (parts.length === 1) return 'calendar.ics';
    return parts.join('-') + '.ics';
  };

  const setNote = (msg) => {
    if (!noteEl) return;
    noteEl.innerHTML = msg || '';
    noteEl.hidden = !msg;
  };

  const update = () => {
    if (allCatBox) allCatBox.checked = !ticked(catFieldset).length;
    if (allTypeBox) allTypeBox.checked = !ticked(typeFieldset).length;
    const cats = ticked(catFieldset);
    const types = ticked(typeFieldset);
    const region = regionSel.value;
    const axis = (arr) => arr.length ? arr : [null];

    const names = [];
    let pruned = 0;
    axis(cats).forEach(c => axis(types).forEach(t => {
      const filename = buildName(c, region, t);
      if (t && typedCalendars && !typedCalendars.has(filename)) { pruned++; return; }
      names.push(filename);
    }));

    urlList.innerHTML = '';
    const absUrls = [];
    names.forEach((filename) => {
      const absUrl = new URL(filename, window.location.href).toString();
      absUrls.push(absUrl);
      const a = document.createElement('a');
      a.className = 'feed-url';
      a.href = filename;
      a.textContent = absUrl;
      urlList.appendChild(a);
    });

    const notes = [];
    if (!names.length) notes.push('No upcoming deadlines match that combination, so there is no calendar for it. Untick something to widen it.');
    else if (names.length > 1) notes.push(`<strong>${names.length} calendars.</strong> Ticking several options gives one each; subscribe to them all to see every deadline in one view.`);
    if (pruned) notes.push(`${pruned} combination${pruned > 1 ? 's have' : ' has'} no upcoming deadlines and ${pruned > 1 ? 'were' : 'was'} left out.`);
    const empty = names.filter(n => emptyCalendars.has(n)).length;
    if (empty) notes.push(empty === names.length
      ? `${empty > 1 ? 'These calendars have' : 'This calendar has'} no upcoming deadlines right now. You can still subscribe; entries appear as matching calls land.`
      : `${empty} of these calendars ${empty > 1 ? 'have' : 'has'} no upcoming deadlines right now.`);
    setNote(notes.join(' '));

    if (openBtn) {
      openBtn.setAttribute('href', names[0] || '#');
      openBtn.textContent = names.length > 1 ? 'Download first' : 'Download once';
      openBtn.classList.toggle('is-disabled', !names.length);
    }
    copyBtn.disabled = !names.length;
    copyBtn.dataset.url = absUrls.join('\n');
    copyBtn.textContent = absUrls.length > 1 ? `Copy ${absUrls.length} URLs` : 'Copy URL';
  };

  regionSel.addEventListener('change', update);
  if (catFieldset) catFieldset.addEventListener('change', (e) => { normaliseAll(catFieldset, allCatBox, e.target); update(); });
  if (typeFieldset) typeFieldset.addEventListener('change', (e) => { normaliseAll(typeFieldset, allTypeBox, e.target); update(); });
  copyBtn.addEventListener('click', async () => {
    const url = copyBtn.dataset.url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      const original = copyBtn.textContent;
      copyBtn.textContent = 'Copied';
      copyBtn.classList.add('copied');
      setTimeout(() => { copyBtn.textContent = original; copyBtn.classList.remove('copied'); }, 1600);
    } catch (_) {
      window.prompt('Copy this URL:', url);
    }
  });
  update();
})();

(function setupRssFeedSelector() {
  const catFieldset = document.getElementById('feed-categories');
  const regionFieldset = document.getElementById('feed-regions');
  const typeFieldset = document.getElementById('feed-types');
  const noteEl = document.getElementById('feed-note');
  const urlList = document.getElementById('feed-url-list');
  const openBtn = document.getElementById('feed-open-btn');
  const copyBtn = document.getElementById('copy-feed');
  const opmlBtn = document.getElementById('feed-opml-btn');
  const nextDropEl = document.getElementById('feed-next-drop');
  if (!urlList || !copyBtn) return;

  // Next Sunday drop: generate_feed.py stamps and releases drops at 06:00 UTC
  // (DROP_HOUR_UTC); each carries grants added Sunday to Saturday before it.
  if (nextDropEl) {
    const now = new Date();
    const drop = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 6));
    drop.setUTCDate(drop.getUTCDate() + ((7 - drop.getUTCDay()) % 7));
    if (drop <= now) drop.setUTCDate(drop.getUTCDate() + 7);
    const day = drop.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    nextDropEl.textContent = `Next drop: ${day}. It brings every grant added in the week before.`;
  }

  // Human label for a combo, from the checkbox labels, for OPML outline titles.
  const labelFor = (fs, value) => {
    const input = fs && value ? fs.querySelector(`input[value="${value}"]`) : null;
    return input && input.parentElement ? input.parentElement.textContent.replace('*', '').trim() : '';
  };
  const xmlEsc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let opmlUrl = null;

  // Type-filtered feeds are pruned to combinations that actually contain grants,
  // so the picker checks this manifest before offering one. If the fetch fails we
  // stop checking rather than blocking every choice.
  let typedFeeds = null;
  fetch('feeds-manifest.json')
    .then(r => r.ok ? r.json() : null)
    .then(j => { if (j && j.typedFeeds) { typedFeeds = new Set(j.typedFeeds); update(); } })
    .catch(() => {});

  // Star the individual checkboxes that largely duplicate another one, and add a
  // short footnote per group naming the pairs. Driven by the generator's inline
  // #overlap-data payload so the markers track the live data.
  const AXIS_FIELDSETS = {
    categories: catFieldset,
    regions: regionFieldset,
    types: typeFieldset,
  };
  function markHeavyOverlaps(pairs) {
    const byAxis = {};
    pairs.forEach((p) => { (byAxis[p.axis] = byAxis[p.axis] || []).push(p); });
    Object.keys(byAxis).forEach((axis) => {
      const fs = AXIS_FIELDSETS[axis];
      if (!fs) return;
      const rows = byAxis[axis];
      const partners = {};
      rows.forEach((p) => {
        (partners[p.a] = partners[p.a] || []).push(p.bLabel);
        (partners[p.b] = partners[p.b] || []).push(p.aLabel);
      });
      Object.keys(partners).forEach((value) => {
        const input = fs.querySelector(`input[value="${value}"]`);
        if (!input || !input.parentElement) return;
        if (input.parentElement.querySelector('.overlap-star')) return;
        const star = document.createElement('span');
        star.className = 'overlap-star';
        star.textContent = '*';
        star.title = 'Overlaps heavily with ' + partners[value].join(' and ');
        input.parentElement.appendChild(star);
      });
      const list = fs.querySelector('.check-list');
      if (!list || fs.querySelector('.check-foot')) return;
      const foot = document.createElement('p');
      foot.className = 'check-foot';
      foot.innerHTML = '* ' + rows
        .map(p => `${p.aLabel} and ${p.bLabel} share ${p.shared} grants`)
        .join('; ') + '. Ticking both shows those twice.';
      list.insertAdjacentElement('afterend', foot);
    });
  }

  // Read the star data from the inline payload injected next to the note, NOT
  // from a fetch: a separate request caches independently of this page, which
  // let the note and the asterisks it explains fall out of step. Runs here, after
  // AXIS_FIELDSETS is initialised, since the const would otherwise be in its TDZ.
  try {
    const overlapEl = document.getElementById('overlap-data');
    if (overlapEl && overlapEl.textContent.trim()) {
      markHeavyOverlaps(JSON.parse(overlapEl.textContent));
    }
  } catch (_) {}

  const ticked = (fs) => fs
    ? Array.from(fs.querySelectorAll('input[type=checkbox]:checked')).map(c => c.value).filter(Boolean)
    : [];

  // Categories and Types each carry an explicit "All" box that is on by default
  // and is mutually exclusive with the specific options: an empty value is what
  // "all" means to the filename builder, so the two states must never both be set.
  const allCatBox = catFieldset ? catFieldset.querySelector('input[data-all]') : null;
  const allTypeBox = typeFieldset ? typeFieldset.querySelector('input[data-all]') : null;
  const normaliseAll = (fs, allBox, clicked) => {
    if (!fs || !allBox) return;
    const specific = Array.from(fs.querySelectorAll('input[type=checkbox]'))
      .filter(c => c !== allBox);
    if (clicked === allBox) {
      if (allBox.checked) specific.forEach(c => { c.checked = false; });
      else if (!specific.some(c => c.checked)) allBox.checked = true;  // never leave nothing on
      return;
    }
    allBox.checked = !specific.some(c => c.checked);
  };
  // Slot order mirrors feed_filename() in generate_feed.py exactly:
  // feed [cat-<category>] [region] [type] weekly. Weekly is the only cadence
  // generated, so it is always appended.
  const buildName = (cat, region, type) => {
    const parts = ['feed'];
    if (cat) { parts.push('cat'); parts.push(cat); }
    if (region) parts.push(region);
    if (type) parts.push(type);
    parts.push('weekly');
    return parts.join('-') + '.xml';
  };

  const setNote = (msg) => {
    if (!noteEl) return;
    noteEl.innerHTML = msg || '';
    noteEl.hidden = !msg;
  };

  const update = () => {
    if (allCatBox) allCatBox.checked = !ticked(catFieldset).length;
    if (allTypeBox) allTypeBox.checked = !ticked(typeFieldset).length;
    const cats = ticked(catFieldset);
    const regions = ticked(regionFieldset);
    const types = ticked(typeFieldset);

    // A union across ticked values is the CROSS-PRODUCT of the axes: ticking
    // Design + Game Design yields one feed each, and both together are the union
    // once the reader merges them. Empty axis => a single null so the axis is
    // simply not constrained.
    const axis = (arr) => arr.length ? arr : [null];
    const combos = [];
    axis(cats).forEach(c => axis(regions).forEach(r => axis(types).forEach(t => {
      combos.push({ cat: c, region: r, type: t });
    })));

    const feeds = [];
    let pruned = 0;
    combos.forEach(({ cat, region, type }) => {
      const filename = buildName(cat, region, type);
      const base = filename.replace(/-weekly\.xml$/, '.xml');
      if (type && typedFeeds && !typedFeeds.has(base)) { pruned++; return; }
      const bits = [labelFor(catFieldset, cat), labelFor(regionFieldset, region), labelFor(typeFieldset, type)].filter(Boolean);
      feeds.push({
        filename,
        url: new URL(filename, window.location.href).toString(),
        title: 'The Grant Desk' + (bits.length ? ': ' + bits.join(', ') : ''),
      });
    });

    urlList.innerHTML = '';
    const SHOWN = 12;
    feeds.slice(0, SHOWN).forEach(({ filename, url }) => {
      const a = document.createElement('a');
      a.className = 'feed-url';
      a.href = filename;
      a.textContent = url;
      urlList.appendChild(a);
    });
    if (feeds.length > SHOWN) {
      const more = document.createElement('p');
      more.className = 'feed-url';
      more.textContent = `+ ${feeds.length - SHOWN} more (Copy URL takes all ${feeds.length})`;
      urlList.appendChild(more);
    }

    const notes = [];
    if (!feeds.length) {
      notes.push('No grants match that combination yet, so there is no feed for it. Untick something to widen it.');
    } else if (feeds.length > 1) {
      notes.push(`<strong>${feeds.length} feeds.</strong> Ticking several options gives one feed each; Copy URL takes all of them. Put them in one folder in your reader to read them as a single stream.`);
    }
    if (pruned) notes.push(`${pruned} combination${pruned > 1 ? 's have' : ' has'} no grants yet and ${pruned > 1 ? 'were' : 'was'} left out.`);
    setNote(notes.join(' '));

    if (openBtn) {
      openBtn.setAttribute('href', feeds.length ? feeds[0].filename : '#');
      openBtn.textContent = feeds.length > 1 ? 'Open first' : 'Open feed';
      openBtn.classList.toggle('is-disabled', !feeds.length);
    }
    // OPML: one file a reader imports to subscribe to every ticked feed at once.
    if (opmlBtn) {
      if (opmlUrl) { URL.revokeObjectURL(opmlUrl); opmlUrl = null; }
      opmlBtn.hidden = feeds.length < 2;
      if (feeds.length >= 2) {
        const outlines = feeds.map(f =>
          `      <outline type="rss" text="${xmlEsc(f.title)}" title="${xmlEsc(f.title)}" xmlUrl="${xmlEsc(f.url)}" htmlUrl="${xmlEsc(new URL('./', window.location.href).toString())}"/>`
        ).join('\n');
        const opml = `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>The Grant Desk feeds</title></head>\n  <body>\n    <outline text="The Grant Desk" title="The Grant Desk">\n${outlines}\n    </outline>\n  </body>\n</opml>\n`;
        opmlUrl = URL.createObjectURL(new Blob([opml], { type: 'text/x-opml' }));
        opmlBtn.href = opmlUrl;
      }
    }
    copyBtn.disabled = !feeds.length;
    copyBtn.dataset.url = feeds.map(f => f.url).join('\n');
    copyBtn.textContent = feeds.length > 1 ? `Copy ${feeds.length} URLs` : 'Copy URL';
  };

  [catFieldset, regionFieldset, typeFieldset].forEach((fs) => {
    if (fs) fs.addEventListener('change', (e) => {
      if (fs === catFieldset) normaliseAll(catFieldset, allCatBox, e.target);
      if (fs === typeFieldset) normaliseAll(typeFieldset, allTypeBox, e.target);
      update();
    });
  });

  copyBtn.addEventListener('click', async () => {
    const url = copyBtn.dataset.url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      const original = copyBtn.textContent;
      copyBtn.textContent = 'Copied';
      copyBtn.classList.add('copied');
      setTimeout(() => { copyBtn.textContent = original; copyBtn.classList.remove('copied'); }, 1600);
    } catch (_) {
      window.prompt('Copy this URL:', url);
    }
  });

  update();
})();
