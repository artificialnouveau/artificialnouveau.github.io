// Dutchmaxxing storage: one namespaced, guarded wrapper around localStorage,
// shared by index.html, studieplan.html and the other pages in this folder.
//
//   store.get(key, fallback)   parsed JSON value, or fallback if missing/broken
//   store.set(key, value)      JSON-encodes; never throws (private mode, quota)
//   store.remove(key)
//
// All keys live under the "dm." prefix. Older builds used four prefix families
// (dutchquest_*, dutchmaxxing_*, nt2*_v1 and the studieplan nt2quiz_v1 /
// nt2round_v1). On first load the values are COPIED to the new names; the old
// keys are left in place (read as a fallback) so nothing is lost if an older
// cached page is still open. Daily keys (Dagelijkse 10) older than 30 days are
// pruned, since only the current day is ever read.
(function (global) {
  'use strict';
  const NS = 'dm.';
  const VERSION_KEY = NS + '_schema';
  const SCHEMA = 1;
  const DAILY_KEEP_DAYS = 30;

  // new key -> old key. "raw" marks values that were stored as plain strings.
  const LEGACY = {
    examLevel: { old: 'dutchmaxxing_exam_level', raw: true },
    srs: { old: 'dutchmaxxing_srs' },
    vocabThemesDone: { old: 'nt2vocabthemas_v1' },
    vocabLevel: { old: 'nt2vocablevel_v1', raw: true },
    studieplanQuiz: { old: 'nt2quiz_v1' },
    studieplanRound: { old: 'nt2round_v1' },
  };
  // Daily families: old prefix -> new prefix (suffix is the YYYY-MM-DD day key).
  const DAILY = [
    { old: 'dutchmaxxing_d10_progress_', now: 'd10Progress.' },
    { old: 'dutchmaxxing_d10_', now: 'd10Words.' },
  ];

  let ls = null;
  try { ls = global.localStorage; ls.getItem(VERSION_KEY); } catch (e) { ls = null; }

  function rawGet(k) { try { return ls ? ls.getItem(k) : null; } catch (e) { return null; } }
  function rawSet(k, v) { if (!ls) return false; try { ls.setItem(k, v); return true; } catch (e) { return false; } }
  function rawRemove(k) { try { if (ls) ls.removeItem(k); } catch (e) { /* ignore */ } }
  function allKeys() { const out = []; try { if (ls) for (let i = 0; i < ls.length; i++) out.push(ls.key(i)); } catch (e) { /* ignore */ } return out; }

  function parseLegacy(str, raw) {
    if (str === null) return undefined;
    if (raw) return str;
    try { return JSON.parse(str); } catch (e) { return undefined; }
  }

  function get(key, fallback) {
    const v = rawGet(NS + key);
    if (v !== null) {
      try { const p = JSON.parse(v); return p === null || p === undefined ? fallback : p; } catch (e) { return fallback; }
    }
    // Fallback to a legacy key that was written after migration (old cached page).
    const leg = LEGACY[key];
    if (leg) { const p = parseLegacy(rawGet(leg.old), leg.raw); if (p !== undefined && p !== null) return p; }
    for (const d of DAILY) {
      if (key.indexOf(d.now) === 0) { const p = parseLegacy(rawGet(d.old + key.slice(d.now.length))); if (p !== undefined && p !== null) return p; }
    }
    return fallback;
  }
  function set(key, value) { return rawSet(NS + key, JSON.stringify(value)); }
  function remove(key) { rawRemove(NS + key); }

  function dayCutoff() {
    const d = new Date(Date.now() - DAILY_KEEP_DAYS * 86400000);
    return d.toISOString().slice(0, 10);
  }

  // One-time copy of legacy keys, then pruning of old daily keys (every load).
  function migrate() {
    if (!ls) return;
    if (Number(rawGet(VERSION_KEY)) < SCHEMA) {
      for (const k in LEGACY) {
        if (rawGet(NS + k) !== null) continue;
        const p = parseLegacy(rawGet(LEGACY[k].old), LEGACY[k].raw);
        if (p !== undefined && p !== null) set(k, p);
      }
      for (const key of allKeys()) {
        for (const d of DAILY) {
          if (key.indexOf(d.old) !== 0) continue;
          const day = key.slice(d.old.length);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue; // d10_progress_ also starts with d10_
          if (rawGet(NS + d.now + day) === null) {
            const p = parseLegacy(rawGet(key));
            if (p !== undefined && p !== null) set(d.now + day, p);
          }
          break;
        }
      }
      rawSet(VERSION_KEY, String(SCHEMA));
    }
    const cutoff = dayCutoff();
    for (const key of allKeys()) {
      for (const d of DAILY) {
        for (const prefix of [d.old, NS + d.now]) {
          if (key.indexOf(prefix) !== 0) continue;
          const day = key.slice(prefix.length);
          if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day < cutoff) rawRemove(key);
        }
      }
    }
  }
  migrate();

  global.store = { get, set, remove, migrate, NS };
})(typeof window !== 'undefined' ? window : globalThis);
