// ============================================================
// CHANNEL AVATARS
// ============================================================
var avatarStates = {};
var avatarCounter = 0;

function extractChannelUrl(str) {
  str = str.trim();
  // Match YouTube channel URLs
  var match = str.match(/(https?:\/\/(?:www\.)?youtube\.com\/(?:@[\w.-]+|channel\/[\w-]+|c\/[\w.-]+|user\/[\w.-]+))/i);
  if (match) return match[1];
  // Match bare @handle
  if (str.match(/^@[\w.-]+$/)) return "https://www.youtube.com/" + str;
  return null;
}

function getHandleFromUrl(url) {
  var match = url.match(/youtube\.com\/(@[\w.-]+)/);
  if (match) return match[1];
  match = url.match(/youtube\.com\/channel\/([\w-]+)/);
  if (match) return match[1];
  match = url.match(/youtube\.com\/(?:c|user)\/([\w.-]+)/);
  if (match) return match[1];
  return url;
}

async function fetchAvatar(channelUrl) {
  var lastErr = null;
  for (var p = 0; p < corsProxies.length; p++) {
    try {
      var proxyUrl = corsProxies[p](channelUrl);
      var resp = await fetch(proxyUrl, { signal: AbortSignal.timeout(10000) });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      var html = await resp.text();

      // Extract channel name from og:title or <title>
      var nameMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
                   || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
      var name = nameMatch ? decodeHtmlEntities(nameMatch[1]) : "";

      // Extract avatar from og:image, or look for channel avatar in page data
      var imgMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
                  || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
      if (imgMatch) {
        var imgUrl = decodeHtmlEntities(imgMatch[1]);
        // YouTube og:image URLs often have size params, get the largest version
        imgUrl = imgUrl.replace(/=s\d+-/, "=s900-");
        return { imageUrl: imgUrl, name: name };
      }

      throw new Error("No avatar image found");
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("All proxies failed");
}

async function fetchAvatars() {
  var input = document.getElementById("avatar-urls").value;
  var lines = input.split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  var results = document.getElementById("avatar-results");
  var status = document.getElementById("avatar-status");
  results.innerHTML = "";
  avatarStates = {};
  avatarCounter = 0;

  if (lines.length === 0) {
    status.textContent = "Please enter at least one YouTube channel URL.";
    return;
  }

  var urls = [], errors = [];
  lines.forEach(function (line) {
    var url = extractChannelUrl(line);
    if (url) { urls.push({ original: line, url: url }); }
    else { errors.push(line); }
  });

  errors.forEach(function (e) {
    var div = document.createElement("div");
    div.className = "error-card";
    div.textContent = "Not a valid channel URL: " + e;
    results.appendChild(div);
  });

  if (urls.length === 0) {
    status.textContent = "No valid channel URLs found.";
    return;
  }

  status.textContent = "Fetching " + urls.length + " avatar" + (urls.length > 1 ? "s" : "") + "...";

  var loaded = 0, failed = 0;
  for (var i = 0; i < urls.length; i++) {
    var cardId = "avatar-" + (avatarCounter++);
    var handle = getHandleFromUrl(urls[i].url);
    try {
      var data = await fetchAvatar(urls[i].url);
      avatarStates[cardId] = { imageUrl: data.imageUrl, name: data.name, handle: handle };
      createAvatarCard(cardId, results);
      loaded++;
    } catch (err) {
      var div = document.createElement("div");
      div.className = "error-card";
      div.textContent = "Could not fetch avatar for " + handle + ": " + err.message;
      results.appendChild(div);
      failed++;
    }
  }

  status.textContent = loaded + " avatar" + (loaded !== 1 ? "s" : "") + " loaded." + (failed > 0 ? " " + failed + " failed." : "");
  document.getElementById("avatar-download-all-btn").disabled = loaded === 0;
}

function createAvatarCard(cardId, container) {
  var state = avatarStates[cardId];
  var card = document.createElement("div");
  card.className = "avatar-card";
  card.id = cardId;

  var img = document.createElement("img");
  img.className = "avatar-circle";
  img.alt = (state.name || state.handle) + " avatar";
  img.src = state.imageUrl;

  var nameEl = document.createElement("div");
  nameEl.className = "channel-name";
  nameEl.textContent = state.name || state.handle;

  var handleEl = document.createElement("div");
  handleEl.className = "channel-handle";
  handleEl.textContent = state.handle;

  var dlBtn = document.createElement("button");
  dlBtn.className = "download-btn";
  dlBtn.textContent = "Download Circle";
  dlBtn.onclick = function () { downloadCircularAvatar(cardId); };

  card.appendChild(img);
  card.appendChild(nameEl);
  card.appendChild(handleEl);
  card.appendChild(dlBtn);
  container.appendChild(card);
}

function downloadCircularAvatar(cardId) {
  var state = avatarStates[cardId];
  var img = new Image();
  img.crossOrigin = "anonymous";

  img.onload = function () {
    var size = Math.min(img.naturalWidth, img.naturalHeight);
    var canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext("2d");

    // Clip to circle
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, 2 * Math.PI);
    ctx.closePath();
    ctx.clip();

    // Draw image centered
    var sx = (img.naturalWidth - size) / 2;
    var sy = (img.naturalHeight - size) / 2;
    ctx.drawImage(img, sx, sy, size, size, 0, 0, size, size);

    try {
      var dataUrl = canvas.toDataURL("image/png");
      var a = document.createElement("a");
      a.href = dataUrl;
      a.download = (state.name || state.handle).replace(/[^a-zA-Z0-9]/g, "_") + "_avatar.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      // CORS issue: try via proxy
      downloadCircularAvatarProxy(cardId);
    }
  };

  img.onerror = function () {
    downloadCircularAvatarProxy(cardId);
  };

  img.src = state.imageUrl;
}

function downloadCircularAvatarProxy(cardId) {
  var state = avatarStates[cardId];
  var img = new Image();
  img.crossOrigin = "anonymous";

  img.onload = function () {
    var size = Math.min(img.naturalWidth, img.naturalHeight);
    var canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext("2d");

    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, 2 * Math.PI);
    ctx.closePath();
    ctx.clip();

    var sx = (img.naturalWidth - size) / 2;
    var sy = (img.naturalHeight - size) / 2;
    ctx.drawImage(img, sx, sy, size, size, 0, 0, size, size);

    try {
      var dataUrl = canvas.toDataURL("image/png");
      var a = document.createElement("a");
      a.href = dataUrl;
      a.download = (state.name || state.handle).replace(/[^a-zA-Z0-9]/g, "_") + "_avatar.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      alert("Could not download avatar due to CORS restrictions.");
    }
  };

  img.onerror = function () {
    alert("Could not load avatar image for download.");
  };

  img.src = imageProxyUrl(state.imageUrl);
}

function avatarDownloadAll() {
  var ids = Object.keys(avatarStates);
  if (ids.length === 0) return;
  var status = document.getElementById("avatar-status");
  status.textContent = "Downloading " + ids.length + " avatar" + (ids.length > 1 ? "s" : "") + "...";
  var delay = 0;
  ids.forEach(function (id) {
    setTimeout(function () { downloadCircularAvatar(id); }, delay);
    delay += 600;
  });
  setTimeout(function () { status.textContent = "Downloads started."; }, delay);
}

function avatarClear() {
  document.getElementById("avatar-urls").value = "";
  document.getElementById("avatar-results").innerHTML = "";
  document.getElementById("avatar-status").textContent = "";
  document.getElementById("avatar-download-all-btn").disabled = true;
  document.getElementById("avatar-file-info").textContent = "";
  avatarStates = {};
}

// ============================================================
// BRAND LOGOS
// ============================================================
var brandStates = {};
var brandCounter = 0;

function extractDomainInput(str) {
  str = str.trim().toLowerCase();
  if (!str) return null;
  // Extract domain from URL
  try {
    if (str.match(/^https?:\/\//)) {
      str = new URL(str).hostname;
    }
  } catch (e) {}
  str = str.replace(/^www\./, "");
  // Must look like a domain
  if (str.match(/^[\w.-]+\.\w{2,}$/)) return str;
  return null;
}

function brandLogoUrl(domain) {
  return "https://unavatar.io/" + domain;
}

async function fetchBrandLogoImage(domain) {
  // Strategy 1: unavatar.io logo (CORS enabled)
  var logoWorks = await testImageLoads(brandLogoUrl(domain));
  if (logoWorks) return { imageUrl: brandLogoUrl(domain), source: "unavatar" };

  // Strategy 2: Fetch the website via CORS proxy, extract og:image
  for (var p = 0; p < corsProxies.length; p++) {
    try {
      var siteUrl = "https://" + domain;
      var proxyUrl = corsProxies[p](siteUrl);
      var resp = await fetch(proxyUrl, { signal: AbortSignal.timeout(8000) });
      if (!resp.ok) continue;
      var html = await resp.text();

      var imgMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
                  || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
      if (imgMatch) {
        var imgUrl = decodeHtmlEntities(imgMatch[1]);
        // Make relative URLs absolute
        if (imgUrl.startsWith("/")) imgUrl = "https://" + domain + imgUrl;
        return { imageUrl: imgUrl, source: "og:image" };
      }
    } catch (err) {}
  }

  // Strategy 3: Google Favicon (small but reliable)
  return { imageUrl: "https://www.google.com/s2/favicons?domain=" + domain + "&sz=128", source: "favicon" };
}

function testImageLoads(url) {
  return new Promise(function (resolve) {
    var img = new Image();
    img.onload = function () { resolve(true); };
    img.onerror = function () { resolve(false); };
    setTimeout(function () { resolve(false); }, 5000);
    img.src = url;
  });
}

async function fetchBrandLogos() {
  var input = document.getElementById("brand-urls").value;
  var lines = input.split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  var results = document.getElementById("brand-results");
  var status = document.getElementById("brand-status");
  results.innerHTML = "";
  brandStates = {};
  brandCounter = 0;

  if (lines.length === 0) {
    status.textContent = "Please enter at least one company domain.";
    return;
  }

  var domains = [], errors = [];
  lines.forEach(function (line) {
    var d = extractDomainInput(line);
    if (d) { if (domains.indexOf(d) === -1) domains.push(d); }
    else { errors.push(line); }
  });

  errors.forEach(function (e) {
    var div = document.createElement("div");
    div.className = "error-card";
    div.textContent = "Not a valid domain: " + e;
    results.appendChild(div);
  });

  if (domains.length === 0) {
    status.textContent = "No valid domains found.";
    return;
  }

  status.textContent = "Loading " + domains.length + " logo" + (domains.length > 1 ? "s" : "") + "...";
  var loaded = 0, failed = 0;

  for (var i = 0; i < domains.length; i++) {
    var domain = domains[i];
    var cardId = "brand-" + (brandCounter++);
    var prettyName = domain.replace(/\.\w+$/, "").replace(/^./, function (c) { return c.toUpperCase(); });

    try {
      var logoData = await fetchBrandLogoImage(domain);
      brandStates[cardId] = { domain: domain, name: prettyName, bg: "white", imageUrl: logoData.imageUrl, source: logoData.source };
      createBrandCard(cardId, results);
      loaded++;
    } catch (err) {
      var div = document.createElement("div");
      div.className = "error-card";
      div.textContent = "No logo found for " + domain;
      results.appendChild(div);
      failed++;
    }
  }

  status.textContent = loaded + " logo" + (loaded !== 1 ? "s" : "") + " loaded." + (failed > 0 ? " " + failed + " not found." : "");
  document.getElementById("brand-download-all-btn").disabled = loaded === 0;
}

// Remove white/light background from image data
function removeWhiteBg(canvas, ctx, threshold) {
  threshold = threshold || 235;
  var imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  var data = imageData.data;
  for (var i = 0; i < data.length; i += 4) {
    var r = data[i], g = data[i + 1], b = data[i + 2];
    if (r > threshold && g > threshold && b > threshold) {
      // Fully transparent for very white pixels
      data[i + 3] = 0;
    } else if (r > threshold - 20 && g > threshold - 20 && b > threshold - 20) {
      // Fade out near-white pixels for smooth edges
      var avg = (r + g + b) / 3;
      var alpha = Math.round(255 * (1 - (avg - (threshold - 20)) / 20));
      data[i + 3] = Math.max(0, Math.min(data[i + 3], alpha));
    }
  }
  ctx.putImageData(imageData, 0, 0);
}

function applyBgRemovalToPreview(cardId) {
  var state = brandStates[cardId];
  var card = document.getElementById(cardId);
  var preview = card.querySelector(".logo-preview");
  var origImg = card.querySelector(".logo-preview img");

  if (state.bgRemoved) {
    // Replace img with canvas for transparent preview
    var tempImg = new Image();
    tempImg.crossOrigin = "anonymous";
    tempImg.onload = function () {
      var c = document.createElement("canvas");
      c.width = tempImg.naturalWidth;
      c.height = tempImg.naturalHeight;
      c.style.maxWidth = "100%";
      c.style.maxHeight = "100%";
      c.style.objectFit = "contain";
      c.className = "brand-preview-canvas";
      var cx = c.getContext("2d");
      cx.drawImage(tempImg, 0, 0);
      removeWhiteBg(c, cx);
      preview.innerHTML = "";
      preview.appendChild(c);
      // Switch to checker bg so transparency is visible
      preview.className = "logo-preview bg-checker";
      state.bg = "checker";
      // Update bg toggle buttons
      card.querySelectorAll(".bg-toggle button").forEach(function (b) {
        b.classList.remove("active-bg");
        if (b.classList.contains("bg-opt-checker")) b.classList.add("active-bg");
      });
    };
    tempImg.onerror = function () {
      // Try via proxy
      var tempImg2 = new Image();
      tempImg2.crossOrigin = "anonymous";
      tempImg2.onload = function () { tempImg.onload.call({ naturalWidth: tempImg2.naturalWidth, naturalHeight: tempImg2.naturalHeight }); };
      tempImg2.src = imageProxyUrl(state.imageUrl);
    };
    tempImg.src = state.imageUrl;
  } else {
    // Restore original img
    preview.innerHTML = "";
    var newImg = document.createElement("img");
    newImg.src = state.imageUrl;
    newImg.alt = state.name + " logo";
    preview.appendChild(newImg);
    preview.className = "logo-preview bg-white";
    state.bg = "white";
    card.querySelectorAll(".bg-toggle button").forEach(function (b) {
      b.classList.remove("active-bg");
      if (b.classList.contains("bg-opt-white")) b.classList.add("active-bg");
    });
  }
}

function createBrandCard(cardId, container) {
  var state = brandStates[cardId];
  state.bgRemoved = false;
  var card = document.createElement("div");
  card.className = "brand-card";
  card.id = cardId;

  var preview = document.createElement("div");
  preview.className = "logo-preview bg-white";

  var img = document.createElement("img");
  img.src = state.imageUrl;
  img.alt = state.name + " logo";
  preview.appendChild(img);

  var body = document.createElement("div");
  body.className = "card-body";

  var nameEl = document.createElement("div");
  nameEl.className = "brand-name";
  nameEl.textContent = state.name;

  var domainEl = document.createElement("div");
  domainEl.className = "brand-domain";
  domainEl.textContent = state.domain;

  // Remove BG toggle
  var removeBgBtn = document.createElement("button");
  removeBgBtn.className = "download-btn";
  removeBgBtn.style.fontSize = "0.75rem";
  removeBgBtn.textContent = "Remove White BG";
  removeBgBtn.onclick = function () {
    state.bgRemoved = !state.bgRemoved;
    removeBgBtn.textContent = state.bgRemoved ? "Restore Original BG" : "Remove White BG";
    removeBgBtn.style.background = state.bgRemoved ? "#00cc88" : "";
    removeBgBtn.style.borderColor = state.bgRemoved ? "#00cc88" : "";
    applyBgRemovalToPreview(cardId);
  };

  // Background toggle
  var bgToggle = document.createElement("div");
  bgToggle.className = "bg-toggle";

  var bgs = [
    { cls: "bg-opt-white", key: "white", label: "White" },
    { cls: "bg-opt-dark", key: "dark", label: "Dark" },
    { cls: "bg-opt-checker", key: "checker", label: "Transparent" }
  ];
  bgs.forEach(function (bg) {
    var btn = document.createElement("button");
    btn.className = bg.cls + (bg.key === "white" ? " active-bg" : "");
    btn.title = bg.label + " background";
    btn.textContent = " ";
    btn.onclick = function () {
      state.bg = bg.key;
      preview.className = "logo-preview bg-" + bg.key;
      bgToggle.querySelectorAll("button").forEach(function (b) { b.classList.remove("active-bg"); });
      btn.classList.add("active-bg");
    };
    bgToggle.appendChild(btn);
  });

  var dlBtn = document.createElement("button");
  dlBtn.className = "download-btn";
  dlBtn.textContent = "Download Logo";
  dlBtn.onclick = function () { downloadBrandLogo(cardId); };

  body.appendChild(nameEl);
  body.appendChild(domainEl);
  body.appendChild(removeBgBtn);
  body.appendChild(bgToggle);
  body.appendChild(dlBtn);
  card.appendChild(preview);
  card.appendChild(body);
  container.appendChild(card);
}

function renderBrandCanvas(imgEl, state) {
  var canvas = document.createElement("canvas");
  canvas.width = imgEl.naturalWidth;
  canvas.height = imgEl.naturalHeight;
  var ctx = canvas.getContext("2d");

  // If bgRemoved, draw image first then strip white, then optionally add bg behind
  if (state.bgRemoved) {
    // First pass: draw image and remove white bg
    ctx.drawImage(imgEl, 0, 0);
    removeWhiteBg(canvas, ctx);

    // If user selected a non-transparent bg, composite onto that bg
    if (state.bg === "white" || state.bg === "dark") {
      var bgCanvas = document.createElement("canvas");
      bgCanvas.width = canvas.width;
      bgCanvas.height = canvas.height;
      var bgCtx = bgCanvas.getContext("2d");
      bgCtx.fillStyle = state.bg === "white" ? "#ffffff" : "#1a1a1a";
      bgCtx.fillRect(0, 0, bgCanvas.width, bgCanvas.height);
      bgCtx.drawImage(canvas, 0, 0);
      return bgCanvas;
    }
    return canvas;
  } else {
    // Original image with chosen background
    if (state.bg === "white") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (state.bg === "dark") {
      ctx.fillStyle = "#1a1a1a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(imgEl, 0, 0);
    return canvas;
  }
}

function downloadBrandLogo(cardId) {
  var state = brandStates[cardId];
  var img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = function () {
    var canvas = renderBrandCanvas(img, state);
    try {
      var dataUrl = canvas.toDataURL("image/png");
      var a = document.createElement("a");
      a.href = dataUrl;
      a.download = state.domain.replace(/\./g, "_") + "_logo.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      downloadBrandLogoProxy(cardId);
    }
  };
  img.onerror = function () { downloadBrandLogoProxy(cardId); };
  img.src = state.imageUrl;
}

function downloadBrandLogoProxy(cardId) {
  var state = brandStates[cardId];
  var img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = function () {
    var canvas = renderBrandCanvas(img, state);
    try {
      var dataUrl = canvas.toDataURL("image/png");
      var a = document.createElement("a");
      a.href = dataUrl;
      a.download = state.domain.replace(/\./g, "_") + "_logo.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      window.open(state.imageUrl, "_blank");
    }
  };
  img.onerror = function () { window.open(state.imageUrl, "_blank"); };
  img.src = imageProxyUrl(state.imageUrl);
}

function brandDownloadAll() {
  var ids = Object.keys(brandStates);
  if (ids.length === 0) return;
  var status = document.getElementById("brand-status");
  status.textContent = "Downloading " + ids.length + " logo" + (ids.length > 1 ? "s" : "") + "...";
  var delay = 0;
  ids.forEach(function (id) {
    setTimeout(function () { downloadBrandLogo(id); }, delay);
    delay += 500;
  });
  setTimeout(function () { status.textContent = "Downloads started."; }, delay);
}

function brandClear() {
  document.getElementById("brand-urls").value = "";
  document.getElementById("brand-results").innerHTML = "";
  document.getElementById("brand-status").textContent = "";
  document.getElementById("brand-download-all-btn").disabled = true;
  document.getElementById("brand-file-info").textContent = "";
  brandStates = {};
}

// ============================================================
// ARTIST PHOTOS
// ============================================================
var artistStates = {};
var artistCounter = 0;

function detectMusicPlatform(url) {
  if (/open\.spotify\.com/i.test(url)) return "Spotify";
  if (/music\.apple\.com/i.test(url)) return "Apple Music";
  if (/music\.youtube\.com/i.test(url)) return "YouTube Music";
  if (/music\.amazon/i.test(url)) return "Amazon Music";
  if (/deezer\.com/i.test(url)) return "Deezer";
  if (/tidal\.com/i.test(url)) return "Tidal";
  if (/soundcloud\.com/i.test(url)) return "SoundCloud";
  return "Music";
}

function extractArtistUrl(str) {
  str = str.trim();
  var match = str.match(/(https?:\/\/[^\s"',]+(?:artist|channel|artists)[^\s"',]*)/i);
  return match ? match[1] : null;
}

async function fetchArtistImage(url) {
  var lastErr = null;
  for (var p = 0; p < corsProxies.length; p++) {
    try {
      var proxyUrl = corsProxies[p](url);
      var resp = await fetch(proxyUrl, { signal: AbortSignal.timeout(10000) });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      var html = await resp.text();

      // Extract name from og:title
      var nameMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
                   || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
      var name = nameMatch ? decodeHtmlEntities(nameMatch[1]) : "";
      // Clean up common suffixes
      name = name.replace(/\s*[-–|·].*$/, "").replace(/\s*on\s+(Spotify|Apple Music|Amazon Music).*$/i, "").trim();

      // Extract image from og:image
      var imgMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
                  || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
      if (imgMatch) {
        var imgUrl = decodeHtmlEntities(imgMatch[1]);
        return { imageUrl: imgUrl, name: name };
      }

      // Try twitter:image as fallback
      var twMatch = html.match(/<meta[^>]+(?:name|property)=["']twitter:image["'][^>]+content=["']([^"']+)["']/i)
                 || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']twitter:image["']/i);
      if (twMatch) {
        return { imageUrl: decodeHtmlEntities(twMatch[1]), name: name };
      }

      throw new Error("No artist image found");
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("All proxies failed");
}

async function fetchArtistPhotos() {
  var input = document.getElementById("artist-urls").value;
  var lines = input.split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  var results = document.getElementById("artist-results");
  var status = document.getElementById("artist-status");
  results.innerHTML = "";
  artistStates = {};
  artistCounter = 0;

  if (lines.length === 0) {
    status.textContent = "Please enter at least one artist page URL.";
    return;
  }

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

  status.textContent = "Fetching " + urls.length + " artist photo" + (urls.length > 1 ? "s" : "") + "...";

  var loaded = 0, failed = 0;
  for (var i = 0; i < urls.length; i++) {
    var url = urls[i];
    var cardId = "artist-" + (artistCounter++);
    var platform = detectMusicPlatform(url);

    try {
      var data = await fetchArtistImage(url);
      artistStates[cardId] = { imageUrl: data.imageUrl, name: data.name, platform: platform, url: url };
      createArtistCard(cardId, results);
      loaded++;
    } catch (err) {
      var div = document.createElement("div");
      div.className = "error-card";
      div.textContent = "Could not fetch from " + platform + ": " + err.message;
      results.appendChild(div);
      failed++;
    }
  }

  status.textContent = loaded + " photo" + (loaded !== 1 ? "s" : "") + " loaded." + (failed > 0 ? " " + failed + " failed." : "");
  document.getElementById("artist-download-all-btn").disabled = loaded === 0;
}

function createArtistCard(cardId, container) {
  var state = artistStates[cardId];
  var card = document.createElement("div");
  card.className = "artist-card";
  card.id = cardId;

  var img = document.createElement("img");
  img.className = "artist-circle";
  img.alt = (state.name || "Artist") + " photo";
  img.src = state.imageUrl;

  var nameEl = document.createElement("div");
  nameEl.className = "artist-name";
  nameEl.textContent = state.name || "Unknown Artist";

  var sourceEl = document.createElement("div");
  sourceEl.className = "artist-source";
  sourceEl.textContent = state.platform;

  var dlBtn = document.createElement("button");
  dlBtn.className = "download-btn";
  dlBtn.textContent = "Download Circle";
  dlBtn.onclick = function () { downloadCircularArtist(cardId); };

  card.appendChild(img);
  card.appendChild(nameEl);
  card.appendChild(sourceEl);
  card.appendChild(dlBtn);
  container.appendChild(card);
}

function downloadCircularArtist(cardId) {
  var state = artistStates[cardId];
  // Try direct first, then proxy
  var img = new Image();
  img.crossOrigin = "anonymous";

  img.onload = function () { renderCircle(img, state); };
  img.onerror = function () {
    // Try via CORS proxy
    var img2 = new Image();
    img2.crossOrigin = "anonymous";
    img2.onload = function () { renderCircle(img2, state); };
    img2.onerror = function () {
      alert("Could not download image due to CORS restrictions. Try right-clicking the image above and saving manually.");
    };
    img2.src = imageProxyUrl(state.imageUrl);
  };
  img.src = state.imageUrl;

  function renderCircle(imgEl, st) {
    var size = Math.min(imgEl.naturalWidth, imgEl.naturalHeight);
    if (size < 10) { alert("Image too small to crop."); return; }
    var canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext("2d");

    // Clip to circle
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, 2 * Math.PI);
    ctx.closePath();
    ctx.clip();

    // Draw centered crop
    var sx = (imgEl.naturalWidth - size) / 2;
    var sy = (imgEl.naturalHeight - size) / 2;
    ctx.drawImage(imgEl, sx, sy, size, size, 0, 0, size, size);

    try {
      var dataUrl = canvas.toDataURL("image/png");
      var a = document.createElement("a");
      a.href = dataUrl;
      a.download = (st.name || "artist").replace(/[^a-zA-Z0-9]/g, "_") + "_circle.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      alert("Could not generate circular image.");
    }
  }
}

function artistDownloadAll() {
  var ids = Object.keys(artistStates);
  if (ids.length === 0) return;
  var status = document.getElementById("artist-status");
  status.textContent = "Downloading " + ids.length + " photo" + (ids.length > 1 ? "s" : "") + "...";
  var delay = 0;
  ids.forEach(function (id) {
    setTimeout(function () { downloadCircularArtist(id); }, delay);
    delay += 600;
  });
  setTimeout(function () { status.textContent = "Downloads started."; }, delay);
}

function artistClear() {
  document.getElementById("artist-urls").value = "";
  document.getElementById("artist-results").innerHTML = "";
  document.getElementById("artist-status").textContent = "";
  document.getElementById("artist-download-all-btn").disabled = true;
  document.getElementById("artist-file-info").textContent = "";
  artistStates = {};
}
