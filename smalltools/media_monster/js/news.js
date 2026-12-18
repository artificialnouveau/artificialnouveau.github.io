// ============================================================
// NEWS CARDS
// ============================================================
var newsStates = {};
var newsCounter = 0;

function extractDomain(url) {
  try {
    var hostname = new URL(url).hostname;
    return hostname.replace(/^www\./, "");
  } catch (e) {
    return null;
  }
}

function prettySourceName(domain) {
  var names = {
    "foxnews.com": "Fox News",
    "bbc.com": "BBC News",
    "bbc.co.uk": "BBC News",
    "nytimes.com": "The New York Times",
    "washingtonpost.com": "The Washington Post",
    "cnn.com": "CNN",
    "reuters.com": "Reuters",
    "apnews.com": "AP News",
    "theguardian.com": "The Guardian",
    "aljazeera.com": "Al Jazeera",
    "nbcnews.com": "NBC News",
    "abcnews.go.com": "ABC News",
    "cbsnews.com": "CBS News",
    "usatoday.com": "USA Today",
    "wsj.com": "The Wall Street Journal",
    "politico.com": "Politico",
    "bloomberg.com": "Bloomberg",
    "forbes.com": "Forbes",
    "time.com": "TIME",
    "npr.org": "NPR",
    "vice.com": "VICE",
    "thehill.com": "The Hill",
    "axios.com": "Axios",
    "vox.com": "Vox",
    "buzzfeednews.com": "BuzzFeed News",
    "dailymail.co.uk": "Daily Mail",
    "independent.co.uk": "The Independent",
    "telegraph.co.uk": "The Telegraph",
    "sky.com": "Sky News",
    "news.sky.com": "Sky News"
  };
  return names[domain] || domain.charAt(0).toUpperCase() + domain.slice(1).replace(/\.\w+$/, "");
}

function logoUrl(domain) {
  // unavatar.io serves site logos with CORS headers, so the same image
  // can be drawn on the download canvas without a proxy
  return "https://unavatar.io/" + domain;
}
function logoUrlFallback(domain) {
  return "https://www.google.com/s2/favicons?domain=" + domain + "&sz=128";
}
function logoUrlFallback2(domain) {
  return "https://icons.duckduckgo.com/ip3/" + domain + ".ico";
}

// Headline fetchers, tried in order. Each must be reachable from the
// browser with CORS headers. Jina Reader returns a "Title:" line;
// the others return the raw HTML of the page.
var headlineFetchers = [
  { url: function (u) { return "https://r.jina.ai/" + u; }, kind: "jina" },
  { url: function (u) { return "https://allorigins.hexlet.app/raw?url=" + encodeURIComponent(u); }, kind: "html" },
  { url: function (u) { return "https://api.allorigins.win/raw?url=" + encodeURIComponent(u); }, kind: "html" }
];

// General-purpose CORS proxies (used by the Brand Logos tab and for
// drawing cross-origin images on a canvas)
var corsProxies = [
  function (u) { return "https://allorigins.hexlet.app/raw?url=" + encodeURIComponent(u); },
  function (u) { return "https://api.allorigins.win/raw?url=" + encodeURIComponent(u); }
];
function imageProxyUrl(u) { return corsProxies[0](u); }

function headlineFromHtml(html) {
  var ogMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
             || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  if (ogMatch) return decodeHtmlEntities(ogMatch[1]);
  var titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (titleMatch) return decodeHtmlEntities(titleMatch[1]);
  return null;
}

async function fetchHeadline(url) {
  var lastErr = null;
  for (var p = 0; p < headlineFetchers.length; p++) {
    var f = headlineFetchers[p];
    try {
      var opts = { signal: AbortSignal.timeout(12000) };
      if (f.kind === "jina") opts.headers = { "Accept": "text/plain", "X-Return-Format": "markdown" };
      var resp = await fetch(f.url(url), opts);
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      var text = await resp.text();
      var headline = null;
      if (f.kind === "jina") {
        var m = text.match(/^Title:\s*(.+)$/m);
        if (m) headline = m[1].trim();
      } else {
        headline = headlineFromHtml(text);
      }
      if (headline) return headline;
      throw new Error("No headline found");
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("All headline fetchers failed");
}

function decodeHtmlEntities(str) {
  var textarea = document.createElement("textarea");
  textarea.innerHTML = str;
  return textarea.value;
}

async function fetchNewsCards() {
  var input = document.getElementById("news-urls").value;
  var lines = input.split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  var results = document.getElementById("news-results");
  var status = document.getElementById("news-status");
  results.innerHTML = "";
  newsStates = {};
  newsCounter = 0;

  if (lines.length === 0) {
    status.textContent = "Please enter at least one news article URL.";
    return;
  }

  // Filter valid URLs
  var urls = [], errors = [];
  lines.forEach(function (line) {
    if (line.match(/^https?:\/\//i)) {
      urls.push(line);
    } else {
      errors.push(line);
    }
  });

  errors.forEach(function (e) {
    var div = document.createElement("div");
    div.className = "error-card";
    div.textContent = "Not a valid URL: " + e;
    results.appendChild(div);
  });

  if (urls.length === 0) {
    status.textContent = "No valid URLs found.";
    return;
  }

  status.textContent = "Fetching " + urls.length + " headline" + (urls.length > 1 ? "s" : "") + "...";

  var loaded = 0, failed = 0;
  for (var i = 0; i < urls.length; i++) {
    var url = urls[i];
    var domain = extractDomain(url);
    var cardId = "news-" + (newsCounter++);

    try {
      var headline = await fetchHeadline(url);
      newsStates[cardId] = { headline: headline, domain: domain, url: url };
      createNewsCard(cardId, results);
      loaded++;
    } catch (err) {
      // Show card with manual edit option
      newsStates[cardId] = { headline: "(Could not fetch headline, click to edit)", domain: domain, url: url };
      createNewsCard(cardId, results);
      failed++;
    }
  }

  status.textContent = loaded + " card" + (loaded !== 1 ? "s" : "") + " generated." + (failed > 0 ? " " + failed + " headline" + (failed > 1 ? "s" : "") + " could not be fetched (click to edit)." : "");
  document.getElementById("news-download-all-btn").disabled = Object.keys(newsStates).length === 0;
}

function createNewsCard(cardId, container) {
  var state = newsStates[cardId];
  var wrapper = document.createElement("div");
  wrapper.className = "news-card-wrapper";
  wrapper.id = cardId;

  // Preview div
  var preview = document.createElement("div");
  preview.className = "news-card-preview";

  var logoSide = document.createElement("div");
  logoSide.className = "logo-side";
  var logoImg = document.createElement("img");
  logoImg.alt = state.domain + " logo";
  logoImg.onerror = function () {
    if (logoImg.src.indexOf("unavatar") !== -1) {
      logoImg.src = logoUrlFallback(state.domain);
    } else if (logoImg.src.indexOf("google.com") !== -1) {
      logoImg.src = logoUrlFallback2(state.domain);
    }
    // If all fail, browser shows broken image: acceptable
  };
  logoImg.src = logoUrl(state.domain);
  logoSide.appendChild(logoImg);

  var headlineSide = document.createElement("div");
  headlineSide.className = "headline-side";
  var headlineWrap = document.createElement("div");
  var headlineText = document.createElement("div");
  headlineText.className = "headline-text";
  headlineText.textContent = state.headline;
  headlineText.contentEditable = "true";
  headlineText.style.cursor = "text";
  headlineText.style.outline = "none";
  headlineText.addEventListener("blur", function () {
    state.headline = headlineText.textContent.trim();
  });
  var sourceName = document.createElement("div");
  sourceName.className = "source-name";
  sourceName.textContent = prettySourceName(state.domain);
  headlineWrap.appendChild(headlineText);
  headlineWrap.appendChild(sourceName);
  headlineSide.appendChild(headlineWrap);

  preview.appendChild(logoSide);
  preview.appendChild(headlineSide);

  // Card body with download button
  var body = document.createElement("div");
  body.className = "card-body";

  var urlLabel = document.createElement("div");
  urlLabel.className = "video-id";
  urlLabel.textContent = state.domain;

  var dlBtn = document.createElement("button");
  dlBtn.className = "download-btn";
  dlBtn.textContent = "Download Card";
  dlBtn.onclick = function () { downloadNewsCard(cardId); };

  body.appendChild(urlLabel);
  body.appendChild(dlBtn);
  wrapper.appendChild(preview);
  wrapper.appendChild(body);
  container.appendChild(wrapper);
}

function downloadNewsCard(cardId) {
  var state = newsStates[cardId];
  var canvas = document.createElement("canvas");
  var scale = 2; // Retina
  var cardW = 800;
  var cardH = 200;
  canvas.width = cardW * scale;
  canvas.height = cardH * scale;
  var ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  // Background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, cardW, cardH);

  // Logo side background
  ctx.fillStyle = "#f0f0f0";
  ctx.fillRect(0, 0, 80, cardH);

  // unavatar.io sends CORS headers, so the logo can be drawn directly.
  // If it fails, fall back to text initials.
  var logoSources = [logoUrl(state.domain)];
  var logoAttempt = 0;
  var logoImg = new Image();
  logoImg.crossOrigin = "anonymous";
  logoImg.onload = function () {
    ctx.drawImage(logoImg, 16, cardH / 2 - 24, 48, 48);
    drawHeadlineText();
  };
  logoImg.onerror = function () {
    logoAttempt++;
    if (logoAttempt < logoSources.length) {
      logoImg.src = logoSources[logoAttempt];
    } else {
      // Draw text-based logo (first 2 letters of source name)
      var initials = prettySourceName(state.domain).substring(0, 2).toUpperCase();
      ctx.fillStyle = "#555";
      ctx.font = "bold 22px -apple-system, sans-serif";
      var tw = ctx.measureText(initials).width;
      ctx.fillText(initials, 40 - tw / 2, cardH / 2 + 8);
      drawHeadlineText();
    }
  };
  logoImg.src = logoSources[0];

  function drawHeadlineText() {
    // Headline text with word wrap
    ctx.fillStyle = "#111111";
    ctx.font = "bold 20px Georgia, 'Times New Roman', serif";
    var maxWidth = cardW - 80 - 40; // 80 logo side + 20px padding each side
    var x = 100;
    var lineHeight = 28;
    var words = state.headline.split(" ");
    var line = "";
    var y = 40;
    var lines = [];

    for (var i = 0; i < words.length; i++) {
      var testLine = line + (line ? " " : "") + words[i];
      var metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && line) {
        lines.push(line);
        line = words[i];
      } else {
        line = testLine;
      }
    }
    lines.push(line);

    // Vertically center the text block
    var totalTextH = lines.length * lineHeight + 24; // +24 for source name
    y = Math.max(30, (cardH - totalTextH) / 2 + 16);

    for (var j = 0; j < lines.length; j++) {
      ctx.fillText(lines[j], x, y + j * lineHeight);
    }

    // Source name
    ctx.fillStyle = "#888888";
    ctx.font = "600 11px -apple-system, sans-serif";
    ctx.fillText(prettySourceName(state.domain).toUpperCase(), x, y + lines.length * lineHeight + 16);

    // Download
    try {
      var dataUrl = canvas.toDataURL("image/png");
      var a = document.createElement("a");
      a.href = dataUrl;
      a.download = state.domain + "_headline.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      alert("Could not generate image. The publication logo may be blocked by CORS.");
    }
  }
}

function newsDownloadAll() {
  var ids = Object.keys(newsStates);
  if (ids.length === 0) return;
  var status = document.getElementById("news-status");
  status.textContent = "Downloading " + ids.length + " card" + (ids.length > 1 ? "s" : "") + "...";
  var delay = 0;
  ids.forEach(function (id) {
    setTimeout(function () { downloadNewsCard(id); }, delay);
    delay += 600;
  });
  setTimeout(function () { status.textContent = "Downloads started."; }, delay);
}

function newsClear() {
  document.getElementById("news-urls").value = "";
  document.getElementById("news-results").innerHTML = "";
  document.getElementById("news-status").textContent = "";
  document.getElementById("news-download-all-btn").disabled = true;
  document.getElementById("news-file-info").textContent = "";
  newsStates = {};
}
