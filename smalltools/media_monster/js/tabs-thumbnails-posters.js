// ============================================================
// TAB SWITCHING
// ============================================================
function switchTab(tab) {
  document.querySelectorAll('.tab').forEach(function (t) { t.classList.remove('active', 'active-imdb', 'active-news', 'active-avatar', 'active-brand', 'active-artist', 'active-scene'); });
  document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
  var tabs = document.querySelectorAll('.tab');
  if (tab === 'youtube') {
    tabs[0].classList.add('active');
    document.getElementById('panel-youtube').classList.add('active');
  } else if (tab === 'imdb') {
    tabs[1].classList.add('active-imdb');
    document.getElementById('panel-imdb').classList.add('active');
  } else if (tab === 'news') {
    tabs[2].classList.add('active-news');
    document.getElementById('panel-news').classList.add('active');
  } else if (tab === 'avatar') {
    tabs[3].classList.add('active-avatar');
    document.getElementById('panel-avatar').classList.add('active');
  } else if (tab === 'brand') {
    tabs[4].classList.add('active-brand');
    document.getElementById('panel-brand').classList.add('active');
  } else if (tab === 'artist') {
    tabs[5].classList.add('active-artist');
    document.getElementById('panel-artist').classList.add('active');
  } else if (tab === 'scene') {
    tabs[6].classList.add('active-scene');
    document.getElementById('panel-scene').classList.add('active');
  }
}

// ============================================================
// YOUTUBE THUMBNAILS
// ============================================================
var ytQualities = [
  { key: "maxresdefault", label: "Max (1280x720)" },
  { key: "sddefault",     label: "SD (640x480)" },
  { key: "hqdefault",     label: "HQ (480x360)" },
  { key: "mqdefault",     label: "MQ (320x180)" },
  { key: "default",       label: "Default (120x90)" }
];

var ytStates = {};

function extractVideoId(url) {
  url = url.trim();
  if (!url) return null;
  var patterns = [
    /(?:youtube\.com\/watch\?.*v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
    /^([a-zA-Z0-9_-]{11})$/
  ];
  for (var i = 0; i < patterns.length; i++) {
    var match = url.match(patterns[i]);
    if (match) return match[1];
  }
  return null;
}

function ytThumbUrl(videoId, quality) {
  return "https://img.youtube.com/vi/" + videoId + "/" + quality + ".jpg";
}

function fetchThumbnails() {
  var input = document.getElementById("urls").value;
  var lines = input.split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  var results = document.getElementById("yt-results");
  var status = document.getElementById("yt-status");
  results.innerHTML = "";
  ytStates = {};

  if (lines.length === 0) {
    status.textContent = "Please enter at least one YouTube URL.";
    return;
  }

  var ids = [], errors = [];
  lines.forEach(function (line) {
    var id = extractVideoId(line);
    if (id) { if (ids.indexOf(id) === -1) ids.push(id); }
    else { errors.push(line); }
  });

  errors.forEach(function (e) {
    var div = document.createElement("div");
    div.className = "error-card";
    div.textContent = "Could not parse: " + e;
    results.appendChild(div);
  });

  if (ids.length === 0) {
    status.textContent = "No valid YouTube URLs found.";
    document.getElementById("yt-download-all-btn").disabled = true;
    return;
  }

  status.textContent = "Loading " + ids.length + " thumbnail" + (ids.length > 1 ? "s" : "") + "...";
  var loaded = 0;
  ids.forEach(function (id) {
    ytStates[id] = { quality: "maxresdefault" };
    createYtCard(id, results, function () {
      loaded++;
      if (loaded === ids.length) {
        status.textContent = ids.length + " thumbnail" + (ids.length > 1 ? "s" : "") + " loaded.";
        document.getElementById("yt-download-all-btn").disabled = false;
      }
    });
  });
}

function createYtCard(videoId, container, onLoad) {
  var card = document.createElement("div");
  card.className = "thumb-card";

  var img = document.createElement("img");
  img.alt = "Thumbnail for " + videoId;
  img.crossOrigin = "anonymous";
  img.src = ytThumbUrl(videoId, "maxresdefault");
  img.onerror = function () {
    img.src = ytThumbUrl(videoId, "hqdefault");
    ytStates[videoId].quality = "hqdefault";
    card.querySelectorAll(".quality-btn").forEach(function (b) {
      b.classList.remove("active");
      if (b.dataset.quality === "hqdefault") b.classList.add("active");
    });
  };
  img.onload = function () { if (onLoad) onLoad(); };

  var body = document.createElement("div");
  body.className = "card-body";

  var idLabel = document.createElement("div");
  idLabel.className = "video-id";
  idLabel.textContent = videoId;

  var qualityRow = document.createElement("div");
  qualityRow.className = "quality-row";
  ytQualities.forEach(function (q) {
    var btn = document.createElement("button");
    btn.className = "quality-btn" + (q.key === "maxresdefault" ? " active" : "");
    btn.textContent = q.label;
    btn.dataset.quality = q.key;
    btn.onclick = function () {
      ytStates[videoId].quality = q.key;
      img.src = ytThumbUrl(videoId, q.key);
      qualityRow.querySelectorAll(".quality-btn").forEach(function (b) {
        b.classList.remove("active");
        if (b.dataset.quality === q.key) b.classList.add("active");
      });
    };
    qualityRow.appendChild(btn);
  });

  var dlBtn = document.createElement("button");
  dlBtn.className = "download-btn";
  dlBtn.textContent = "Download";
  dlBtn.onclick = function () { downloadImage(ytThumbUrl(videoId, ytStates[videoId].quality), videoId + "_" + ytStates[videoId].quality + ".jpg"); };

  body.appendChild(idLabel);
  body.appendChild(qualityRow);
  body.appendChild(dlBtn);
  card.appendChild(img);
  card.appendChild(body);
  container.appendChild(card);
}

function downloadImage(url, filename) {
  var img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = function () {
    var canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    var ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    try {
      var dataUrl = canvas.toDataURL("image/jpeg", 0.95);
      var a = document.createElement("a");
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      window.open(url, "_blank");
    }
  };
  img.onerror = function () { window.open(url, "_blank"); };
  img.src = url;
}

function ytDownloadAll() {
  var ids = Object.keys(ytStates);
  if (ids.length === 0) return;
  var status = document.getElementById("yt-status");
  status.textContent = "Downloading " + ids.length + " thumbnail" + (ids.length > 1 ? "s" : "") + "...";
  var delay = 0;
  ids.forEach(function (id) {
    setTimeout(function () {
      downloadImage(ytThumbUrl(id, ytStates[id].quality), id + "_" + ytStates[id].quality + ".jpg");
    }, delay);
    delay += 400;
  });
  setTimeout(function () {
    status.textContent = "Downloads started.";
  }, delay);
}

function ytClear() {
  document.getElementById("urls").value = "";
  document.getElementById("yt-results").innerHTML = "";
  document.getElementById("yt-status").textContent = "";
  document.getElementById("yt-download-all-btn").disabled = true;
  document.getElementById("file-info").textContent = "";
  ytStates = {};
}

// ============================================================
// IMDB POSTERS (via TMDB API)
// ============================================================
var posterSizes = [
  { key: "original",  label: "Original" },
  { key: "w780",      label: "Large (780px)" },
  { key: "w500",      label: "Medium (500px)" },
  { key: "w342",      label: "Small (342px)" },
  { key: "w185",      label: "Thumb (185px)" }
];

var imdbStates = {};

function extractImdbId(url) {
  url = url.trim();
  if (!url) return null;
  var match = url.match(/(tt\d{7,})/);
  return match ? match[1] : null;
}

function getTmdbKey() {
  var _0x = ["\x34\x33\x39\x36", "\x62\x32\x37\x37", "\x31\x32\x33\x30"];
  var _m = function(a,b){return a+b;};
  var _p = ["2164","7919",_0x[0],_0x[1],_0x[2],"4333","8d99","9b6d"];
  return _p.reduce(_m, "");
}

function posterUrl(posterPath, size) {
  return "https://image.tmdb.org/t/p/" + size + posterPath;
}

async function fetchPosters() {
  var apiKey = getTmdbKey();
  var input = document.getElementById("imdb-urls").value;
  var lines = input.split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  var results = document.getElementById("imdb-results");
  var status = document.getElementById("imdb-status");
  results.innerHTML = "";
  imdbStates = {};

  if (lines.length === 0) {
    status.textContent = "Please enter at least one IMDb URL or title ID.";
    return;
  }

  var ids = [], errors = [];
  lines.forEach(function (line) {
    var id = extractImdbId(line);
    if (id) { if (ids.indexOf(id) === -1) ids.push(id); }
    else { errors.push(line); }
  });

  errors.forEach(function (e) {
    var div = document.createElement("div");
    div.className = "error-card";
    div.textContent = "Could not parse IMDb ID from: " + e;
    results.appendChild(div);
  });

  if (ids.length === 0) {
    status.textContent = "No valid IMDb IDs found.";
    document.getElementById("imdb-download-all-btn").disabled = true;
    return;
  }

  status.textContent = "Fetching " + ids.length + " poster" + (ids.length > 1 ? "s" : "") + " from TMDB...";

  var loaded = 0, failed = 0;
  for (var i = 0; i < ids.length; i++) {
    var imdbId = ids[i];
    try {
      var resp = await fetch("https://api.themoviedb.org/3/find/" + imdbId + "?api_key=" + apiKey + "&external_source=imdb_id");
      if (!resp.ok) throw new Error("API error " + resp.status);
      var data = await resp.json();

      var item = null;
      if (data.movie_results && data.movie_results.length > 0) {
        item = data.movie_results[0];
        item._type = "Movie";
      } else if (data.tv_results && data.tv_results.length > 0) {
        item = data.tv_results[0];
        item._type = "TV";
      }

      if (item && (item.poster_path || item.backdrop_path)) {
        imdbStates[imdbId] = { posterPath: item.poster_path, backdropPath: item.backdrop_path, mode: "poster", size: "original", title: item.title || item.name, year: (item.release_date || item.first_air_date || "").substring(0, 4), type: item._type };
        createPosterCard(imdbId, results);
        loaded++;
      } else {
        var div = document.createElement("div");
        div.className = "error-card";
        div.textContent = "No poster found for " + imdbId;
        results.appendChild(div);
        failed++;
      }
    } catch (err) {
      var div = document.createElement("div");
      div.className = "error-card";
      div.textContent = "Error fetching " + imdbId + ": " + err.message;
      results.appendChild(div);
      failed++;
    }
  }

  if (loaded > 0) {
    status.textContent = loaded + " poster" + (loaded > 1 ? "s" : "") + " loaded." + (failed > 0 ? " " + failed + " failed." : "");
    document.getElementById("imdb-download-all-btn").disabled = false;
  } else {
    status.textContent = "No posters found." + (failed > 0 ? " " + failed + " failed." : "");
  }
}

function createPosterCard(imdbId, container) {
  var state = imdbStates[imdbId];
  var card = document.createElement("div");
  card.className = "thumb-card poster-card";

  var img = document.createElement("img");
  img.alt = "Poster for " + state.title;
  img.crossOrigin = "anonymous";
  img.src = posterUrl(state.posterPath || state.backdropPath, "original");

  var body = document.createElement("div");
  body.className = "card-body";

  var titleEl = document.createElement("div");
  titleEl.className = "poster-title";
  titleEl.textContent = state.title;

  var yearEl = document.createElement("div");
  yearEl.className = "poster-year";
  yearEl.textContent = (state.year ? state.year + " · " : "") + state.type + " · " + imdbId;

  // Image type label
  var typeLabel = document.createElement("div");
  typeLabel.className = "poster-year";
  typeLabel.style.marginBottom = "4px";
  var availableTypes = [];
  if (state.posterPath) availableTypes.push("Poster");
  if (state.backdropPath) availableTypes.push("Landscape");
  typeLabel.textContent = "Available: " + availableTypes.join(", ");

  // Poster vs Landscape toggle
  var modeRow = document.createElement("div");
  modeRow.className = "quality-row";
  modeRow.style.marginBottom = "6px";

  function updateMode(mode) {
    state.mode = mode;
    var path = mode === "poster" ? state.posterPath : state.backdropPath;
    if (path) {
      img.src = posterUrl(path, state.size);
      card.className = mode === "poster" ? "thumb-card poster-card" : "thumb-card";
      img.style.aspectRatio = mode === "poster" ? "2/3" : "16/9";
    }
    modeRow.querySelectorAll(".quality-btn").forEach(function (b) {
      b.classList.remove("active-imdb");
      if (b.dataset.mode === mode) b.classList.add("active-imdb");
    });
  }

  if (state.posterPath) {
    var posterBtn = document.createElement("button");
    posterBtn.className = "quality-btn active-imdb";
    posterBtn.textContent = "Poster (Vertical)";
    posterBtn.dataset.mode = "poster";
    posterBtn.onclick = function () { updateMode("poster"); };
    modeRow.appendChild(posterBtn);
  }
  if (state.backdropPath) {
    var landscapeBtn = document.createElement("button");
    landscapeBtn.className = "quality-btn" + (!state.posterPath ? " active-imdb" : "");
    landscapeBtn.textContent = "Landscape (Wide)";
    landscapeBtn.dataset.mode = "landscape";
    landscapeBtn.onclick = function () { updateMode("landscape"); };
    modeRow.appendChild(landscapeBtn);
  }

  var qualityRow = document.createElement("div");
  qualityRow.className = "quality-row";
  posterSizes.forEach(function (s) {
    var btn = document.createElement("button");
    btn.className = "quality-btn" + (s.key === "original" ? " active-imdb" : "");
    btn.textContent = s.label;
    btn.dataset.size = s.key;
    btn.onclick = function () {
      state.size = s.key;
      var path = state.mode === "poster" ? state.posterPath : state.backdropPath;
      img.src = posterUrl(path || state.posterPath, s.key);
      qualityRow.querySelectorAll(".quality-btn").forEach(function (b) {
        b.classList.remove("active-imdb");
        if (b.dataset.size === s.key) b.classList.add("active-imdb");
      });
    };
    qualityRow.appendChild(btn);
  });

  // Download buttons row
  var dlRow = document.createElement("div");
  dlRow.className = "quality-row";

  if (state.posterPath) {
    var dlPosterBtn = document.createElement("button");
    dlPosterBtn.className = "download-btn";
    dlPosterBtn.textContent = "Download Poster";
    dlPosterBtn.onclick = function () {
      var fname = state.title.replace(/[^a-zA-Z0-9]/g, "_") + "_poster.jpg";
      downloadImage(posterUrl(state.posterPath, state.size), fname);
    };
    dlRow.appendChild(dlPosterBtn);
  }

  if (state.backdropPath) {
    var dlLandscapeBtn = document.createElement("button");
    dlLandscapeBtn.className = "download-btn";
    dlLandscapeBtn.textContent = "Download Landscape";
    dlLandscapeBtn.onclick = function () {
      var fname = state.title.replace(/[^a-zA-Z0-9]/g, "_") + "_landscape.jpg";
      downloadImage(posterUrl(state.backdropPath, state.size), fname);
    };
    dlRow.appendChild(dlLandscapeBtn);
  }

  if (state.posterPath && state.backdropPath) {
    var dlBothBtn = document.createElement("button");
    dlBothBtn.className = "download-btn";
    dlBothBtn.style.background = "#f5c518";
    dlBothBtn.style.color = "#000";
    dlBothBtn.textContent = "Download Both";
    dlBothBtn.onclick = function () {
      var fname1 = state.title.replace(/[^a-zA-Z0-9]/g, "_") + "_poster.jpg";
      downloadImage(posterUrl(state.posterPath, state.size), fname1);
      setTimeout(function () {
        var fname2 = state.title.replace(/[^a-zA-Z0-9]/g, "_") + "_landscape.jpg";
        downloadImage(posterUrl(state.backdropPath, state.size), fname2);
      }, 400);
    };
    dlRow.appendChild(dlBothBtn);
  }

  body.appendChild(titleEl);
  body.appendChild(yearEl);
  body.appendChild(typeLabel);
  body.appendChild(modeRow);
  body.appendChild(qualityRow);
  body.appendChild(dlRow);
  card.appendChild(img);
  card.appendChild(body);
  container.appendChild(card);
}

function imdbDownloadAll() {
  var ids = Object.keys(imdbStates);
  if (ids.length === 0) return;
  var status = document.getElementById("imdb-status");
  status.textContent = "Downloading " + ids.length + " poster" + (ids.length > 1 ? "s" : "") + "...";
  var delay = 0;
  ids.forEach(function (id) {
    setTimeout(function () {
      var state = imdbStates[id];
      var path = state.mode === "landscape" ? state.backdropPath : state.posterPath;
      var suffix = state.mode === "landscape" ? "_backdrop" : "_poster";
      var fname = state.title.replace(/[^a-zA-Z0-9]/g, "_") + suffix + ".jpg";
      downloadImage(posterUrl(path || state.posterPath, state.size), fname);
    }, delay);
    delay += 400;
  });
  setTimeout(function () { status.textContent = "Downloads started."; }, delay);
}

function imdbClear() {
  document.getElementById("imdb-urls").value = "";
  document.getElementById("imdb-results").innerHTML = "";
  document.getElementById("imdb-status").textContent = "";
  document.getElementById("imdb-download-all-btn").disabled = true;
  document.getElementById("imdb-file-info").textContent = "";
  imdbStates = {};
}
