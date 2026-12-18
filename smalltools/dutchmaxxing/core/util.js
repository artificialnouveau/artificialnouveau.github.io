// Dutchmaxxing shared helpers (classic script; defines globals used by every tab).

// Wrap an init function so it only runs once; later calls get the first result
// (a promise for async inits), so concurrent callers never run it twice.
function once(fn) {
  let done = false, result;
  return function () {
    if (!done) { done = true; result = fn.apply(this, arguments); }
    return result;
  };
}

// Fisher-Yates shuffle. Returns a new array; the input is not modified.
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Visible error for failed data loads (instead of failing silently).
function showDataError(err) {
  console.error(err);
  let box = document.getElementById('dmDataError');
  if (!box) {
    box = document.createElement('div');
    box.id = 'dmDataError';
    box.className = 'dm-data-error';
    box.setAttribute('role', 'alert');
    document.body.prepend(box);
  }
  box.textContent = 'Kon niet alle gegevens laden' + (err && err.file ? ' (' + err.file + ')' : '') + '. Controleer je verbinding en vernieuw de pagina.';
}
