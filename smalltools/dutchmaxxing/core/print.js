// Printing helpers shared by every tab.
//
// openCheatsheet(name)  opens a static page from cheatsheets/ (content that does
//                       not depend on user data lives there as plain HTML).
// openPrintDoc(title, bodyHtml, opts)  opens a generated print document for
//                       content built from data or user choices. It writes the
//                       doctype/head, links css/print.css (+ opts.sheet), and loads
//                       core/print-page.js, which adds the floating print button.
//   opts.css          page-specific CSS string
//   opts.sheet        name (or array of names) of shared stylesheets in css/ (e.g. 'print-doc')
//   opts.head         extra HTML for <head> (e.g. a font stylesheet link)
//   opts.accent       print button colour (default --mondrian-blue, see css/print.css)
//   opts.buttonLabel  print button text
//   opts.button       false = no floating button (page has its own)

function openCheatsheet(name) {
  return window.open('cheatsheets/' + name + '.html', '_blank');
}

function printAssetUrl(path) { return new URL(path, location.href).href; }

function printAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;'); }

function openPrintDoc(title, bodyHtml, opts) {
  opts = opts || {};
  const w = window.open('', '_blank');
  if (!w) { alert('Sta pop-ups toe om te printen.'); return null; }
  const html = '<!DOCTYPE html><html lang="nl"><head><meta charset="UTF-8"><meta name="color-scheme" content="light">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">'
    + '<title>' + title + '</title>'
    + '<link rel="stylesheet" href="' + printAssetUrl('css/tokens.css') + '">'
    + '<link rel="stylesheet" href="' + printAssetUrl('css/print.css') + '">'
    + [].concat(opts.sheet || []).map(n => '<link rel="stylesheet" href="' + printAssetUrl('css/' + n + '.css') + '">').join('')
    + (opts.css ? '<style>' + opts.css + '</style>' : '')
    + (opts.head || '')
    + '</head><body' + (opts.accent ? ' data-accent="' + printAttr(opts.accent) + '"' : '')
    + (opts.buttonLabel ? ' data-button-label="' + printAttr(opts.buttonLabel) + '"' : '')
    + (opts.button === false ? ' data-no-button="1"' : '') + '>'
    + bodyHtml
    + '<script src="' + printAssetUrl('core/print-page.js') + '"><\/script></body></html>';
  w.document.open();
  w.document.write(html);
  w.document.close();
  return w;
}
