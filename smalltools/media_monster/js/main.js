// ============================================================
// FILE UPLOAD (shared logic)
// ============================================================
function setupDropZone(dropZoneId, fileInputId, fileInfoId, extractFn, textareaId) {
  var dz = document.getElementById(dropZoneId);
  var fi = document.getElementById(fileInputId);
  var info = document.getElementById(fileInfoId);

  dz.addEventListener("dragover", function (e) { e.preventDefault(); dz.classList.add("drag-over"); });
  dz.addEventListener("dragleave", function () { dz.classList.remove("drag-over"); });
  dz.addEventListener("drop", function (e) {
    e.preventDefault();
    dz.classList.remove("drag-over");
    if (e.dataTransfer.files.length > 0) processFile(e.dataTransfer.files[0], extractFn, textareaId, info);
  });
  fi.addEventListener("change", function () {
    if (fi.files.length > 0) processFile(fi.files[0], extractFn, textareaId, info);
  });
}

function processFile(file, extractFn, textareaId, infoEl) {
  var name = file.name.toLowerCase();
  infoEl.textContent = "Reading " + file.name + "...";

  if (name.endsWith(".csv") || name.endsWith(".tsv") || name.endsWith(".txt")) {
    var reader = new FileReader();
    reader.onload = function (e) {
      var ids = extractFromText(e.target.result, extractFn);
      appendToTextarea(ids, file.name, textareaId, infoEl);
    };
    reader.onerror = function () { infoEl.textContent = "Error reading file."; };
    reader.readAsText(file);
  } else if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    if (typeof XLSX === "undefined") { infoEl.textContent = "XLSX library not loaded."; return; }
    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var data = new Uint8Array(e.target.result);
        var wb = XLSX.read(data, { type: "array" });
        var allText = "";
        wb.SheetNames.forEach(function (s) { allText += XLSX.utils.sheet_to_csv(wb.Sheets[s]) + "\n"; });
        var ids = extractFromText(allText, extractFn);
        appendToTextarea(ids, file.name, textareaId, infoEl);
      } catch (err) { infoEl.textContent = "Error parsing file: " + err.message; }
    };
    reader.onerror = function () { infoEl.textContent = "Error reading file."; };
    reader.readAsArrayBuffer(file);
  } else {
    infoEl.textContent = "Unsupported file type.";
  }
}

function extractFromText(text, extractFn) {
  var tokens = text.split(/[\n\r,;\t]+/);
  var ids = [];
  tokens.forEach(function (t) {
    t = t.replace(/^["'\s]+|["'\s]+$/g, "");
    var id = extractFn(t);
    if (id && ids.indexOf(id) === -1) ids.push(id);
  });
  return ids;
}

function appendToTextarea(ids, filename, textareaId, infoEl) {
  if (ids.length === 0) { infoEl.textContent = "No IDs found in " + filename + "."; return; }
  infoEl.textContent = "Found " + ids.length + " ID" + (ids.length > 1 ? "s" : "") + " in " + filename + ".";
  var ta = document.getElementById(textareaId);
  var existing = ta.value.trim();
  ta.value = existing ? existing + "\n" + ids.join("\n") : ids.join("\n");
}

// Initialize both drop zones
function extractNewsUrl(str) {
  str = str.trim();
  var match = str.match(/(https?:\/\/[^\s"',]+)/i);
  return match ? match[1] : null;
}

setupDropZone("drop-zone", "file-input", "file-info", extractVideoId, "urls");
setupDropZone("imdb-drop-zone", "imdb-file-input", "imdb-file-info", extractImdbId, "imdb-urls");
setupDropZone("news-drop-zone", "news-file-input", "news-file-info", extractNewsUrl, "news-urls");
setupDropZone("avatar-drop-zone", "avatar-file-input", "avatar-file-info", extractChannelUrl, "avatar-urls");
setupDropZone("brand-drop-zone", "brand-file-input", "brand-file-info", extractDomainInput, "brand-urls");
setupDropZone("artist-drop-zone", "artist-file-input", "artist-file-info", extractArtistUrl, "artist-urls");

// Ctrl+Enter shortcuts
document.getElementById("urls").addEventListener("keydown", function (e) {
  if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); fetchThumbnails(); }
});
document.getElementById("imdb-urls").addEventListener("keydown", function (e) {
  if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); fetchPosters(); }
});
document.getElementById("news-urls").addEventListener("keydown", function (e) {
  if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); fetchNewsCards(); }
});
document.getElementById("avatar-urls").addEventListener("keydown", function (e) {
  if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); fetchAvatars(); }
});
document.getElementById("brand-urls").addEventListener("keydown", function (e) {
  if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); fetchBrandLogos(); }
});
document.getElementById("artist-urls").addEventListener("keydown", function (e) {
  if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); fetchArtistPhotos(); }
});
