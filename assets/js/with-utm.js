// UTM attribution for outbound links on The Grant Desk and The Gig Desk.
//
// withUtm(url, source) returns an http(s) URL tagged with utm_source=<source>
// and utm_medium=referral, after dropping any utm_* params already on it.
// Every other byte is kept: the query is edited as raw &-separated pieces,
// never decoded and re-encoded (no new URL(): it would rewrite %20, a bare
// ?flag, the host or the path), and the #fragment is left as it is. Falsy and
// non-http values are returned unchanged; the scheme check ignores case.
// This is the same algorithm as with_utm() in smalltools/_desk_common.py, so
// the pages and the generated feeds emit byte-identical links.
function withUtm(url, source) {
  if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url)) return url;
  const hash = url.indexOf('#');
  const base = hash < 0 ? url : url.slice(0, hash);
  const fragment = hash < 0 ? '' : url.slice(hash);
  const q = base.indexOf('?');
  const path = q < 0 ? base : base.slice(0, q);
  const query = q < 0 ? '' : base.slice(q + 1);
  const kept = query.split('&').filter(p => {
    if (!p) return false;
    let k = p.split('=')[0];
    try { k = decodeURIComponent(k.replace(/\+/g, ' ')); } catch (_) {}
    return !k.toLowerCase().startsWith('utm_');
  });
  kept.push('utm_source=' + source, 'utm_medium=referral');
  return path + '?' + kept.join('&') + fragment;
}
