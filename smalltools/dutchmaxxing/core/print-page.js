// Runs inside printable pages (static cheatsheets/*.html and openPrintDoc windows):
// fills today's date and adds the floating "Print / Opslaan als PDF" button.
// The button colour comes from <body data-accent="#hex">, its text from
// data-button-label; data-no-button skips it.
(function (doc, win) {
  const today = new Date().toLocaleDateString('nl-NL');
  doc.querySelectorAll('.js-today').forEach(el => { el.textContent = today; });
  if (doc.body.dataset.noButton) return;
  const btn = doc.createElement('button');
  btn.className = 'print-btn';
  btn.textContent = doc.body.dataset.buttonLabel || 'Print / Opslaan als PDF';
  if (doc.body.dataset.accent) btn.style.setProperty('--print-accent', doc.body.dataset.accent);
  btn.onclick = () => { btn.style.display = 'none'; win.print(); btn.style.display = ''; };
  doc.body.prepend(btn);
})(document, window);
