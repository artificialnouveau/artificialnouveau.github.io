import { D, hashCode } from './state.js';

// --- Data Collection ---
export function collectBrowser() {
    const ua = navigator.userAgent;
    let browser = 'Unknown', version = '';
    if (ua.includes('Firefox/')) { browser = 'Firefox'; version = ua.match(/Firefox\/([\d.]+)/)?.[1] || ''; }
    else if (ua.includes('Edg/')) { browser = 'Edge'; version = ua.match(/Edg\/([\d.]+)/)?.[1] || ''; }
    else if (ua.includes('OPR/') || ua.includes('Opera')) { browser = 'Opera'; version = ua.match(/(?:OPR|Opera)\/([\d.]+)/)?.[1] || ''; }
    else if (ua.includes('Chrome/') && ua.includes('Safari/')) { browser = 'Chrome'; version = ua.match(/Chrome\/([\d.]+)/)?.[1] || ''; }
    else if (ua.includes('Safari/') && !ua.includes('Chrome')) { browser = 'Safari'; version = ua.match(/Version\/([\d.]+)/)?.[1] || ''; }
    else if (ua.includes('MSIE') || ua.includes('Trident')) { browser = 'Internet Explorer'; }

    let os = 'Unknown';
    if (ua.includes('Mac OS X')) os = 'macOS';
    else if (ua.includes('Windows')) os = 'Windows';
    else if (ua.includes('Linux')) os = 'Linux';
    else if (ua.includes('Android')) os = 'Android';
    else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';
    else if (ua.includes('CrOS')) os = 'Chrome OS';

    D.browser = browser;
    D.browserVersion = version;
    D.os = os;
    D.vendor = navigator.vendor || 'N/A';
    D.platform = navigator.platform || 'N/A';
    return `${browser} ${version} on ${os}`;
}

// Latest stable versions and release dates, kept in data/browser-releases.json
// (update periodically). Fetched once at load; resolves to null if unavailable.
const browserReleases = fetch('/smalltools/your-history/data/browser-releases.json')
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null);

export function loadBrowserReleases() {
    return browserReleases;
}

export function collectBrowserAge(releaseData) {
    if (!releaseData) return null;
    // Each entry: [majorVersion, releaseDate, securityFixCount]
    const toRows = list => list.map(r => [r.version, r.date, r.securityFixes]);
    const chromeReleases = toRows(releaseData.chrome);
    const firefoxReleases = toRows(releaseData.firefox);
    const safariReleases = toRows(releaseData.safari);
    const edgeReleases = chromeReleases; // Edge tracks Chromium versions

    const browser = D.browser;
    const versionStr = D.browserVersion;
    const majorVersion = parseInt(versionStr);

    if (!majorVersion || isNaN(majorVersion)) return null;

    let releases;
    if (browser === 'Chrome') releases = chromeReleases;
    else if (browser === 'Firefox') releases = firefoxReleases;
    else if (browser === 'Safari') releases = safariReleases;
    else if (browser === 'Edge') releases = edgeReleases;
    else return null;

    const latestMajor = releases[0][0];
    const versionsBehind = latestMajor - majorVersion;

    if (versionsBehind < 0) return null; // newer than our data

    // Count security fixes in versions between user's and latest
    let totalCVEs = 0;
    const missedVersions = [];
    for (const [ver, date, fixes] of releases) {
        if (ver > majorVersion) {
            totalCVEs += fixes;
            missedVersions.push({ ver, date, fixes });
        }
    }

    // Find user's version release date
    const userRelease = releases.find(r => r[0] === majorVersion);
    let ageText = '';
    if (userRelease) {
        const releaseDate = new Date(userRelease[1]);
        const now = new Date();
        const daysBehind = Math.floor((now - releaseDate) / (1000 * 60 * 60 * 24));
        if (daysBehind > 365) ageText = Math.floor(daysBehind / 365) + ' year' + (daysBehind >= 730 ? 's' : '') + ' old';
        else if (daysBehind > 30) ageText = Math.floor(daysBehind / 30) + ' month' + (daysBehind >= 60 ? 's' : '') + ' old';
        else if (daysBehind > 0) ageText = daysBehind + ' day' + (daysBehind > 1 ? 's' : '') + ' old';
        else ageText = 'released today';
    }

    D.browserAge = {
        versionsBehind,
        totalCVEs,
        missedVersions: missedVersions.slice(0, 5), // show up to 5
        ageText,
        latestMajor,
        isLatest: versionsBehind === 0,
        isCritical: versionsBehind >= 3
    };

    return D.browserAge;
}

export function collectScreen() {
    D.screenW = screen.width;
    D.screenH = screen.height;
    D.dpr = window.devicePixelRatio || 1;
    D.colorDepth = screen.colorDepth;
    return `${screen.width}\u00d7${screen.height} @${D.dpr}x (${D.colorDepth}-bit color)`;
}

export function collectGPU() {
    try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
        if (gl) {
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            if (ext) {
                D.gpuVendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL);
                D.gpuRenderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
                return D.gpuRenderer;
            }
        }
    } catch(e) {}
    D.gpuRenderer = null;
    return null;
}

export function collectHardware() {
    D.cores = navigator.hardwareConcurrency || null;
    D.memory = navigator.deviceMemory || null;
    return { cores: D.cores, memory: D.memory };
}

export function collectLocale() {
    D.language = navigator.language;
    D.languages = navigator.languages ? Array.from(navigator.languages) : [navigator.language];
    D.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    D.tzOffset = new Date().getTimezoneOffset();
    return { lang: D.languages.join(', '), tz: D.timezone };
}

export function collectPreferences() {
    D.darkMode = window.matchMedia('(prefers-color-scheme: dark)').matches;
    D.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    D.highContrast = window.matchMedia('(prefers-contrast: high)').matches;
}

export function collectCapabilities() {
    D.touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    D.maxTouch = navigator.maxTouchPoints || 0;
    D.cookiesEnabled = navigator.cookieEnabled;
    D.doNotTrack = navigator.doNotTrack;
    D.pdfViewer = navigator.pdfViewerEnabled !== undefined ? navigator.pdfViewerEnabled : null;
}

export async function collectBattery() {
    try {
        if (navigator.getBattery) {
            const b = await navigator.getBattery();
            D.batteryLevel = Math.round(b.level * 100);
            D.batteryCharging = b.charging;
            return { level: D.batteryLevel, charging: D.batteryCharging };
        }
    } catch(e) {}
    return null;
}

export function collectNetwork() {
    const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (c) {
        D.netType = c.effectiveType || c.type || null;
        D.netDownlink = c.downlink || null;
        D.netRtt = c.rtt || null;
        return { type: D.netType, downlink: D.netDownlink, rtt: D.netRtt };
    }
    return null;
}


// --- Additional trackers ---

export function collectAudioFingerprint() {
    return new Promise(resolve => {
        try {
            const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 44100, 44100);
            const osc = ctx.createOscillator();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(10000, ctx.currentTime);
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.setValueAtTime(-50, ctx.currentTime);
            comp.knee.setValueAtTime(40, ctx.currentTime);
            comp.ratio.setValueAtTime(12, ctx.currentTime);
            comp.attack.setValueAtTime(0, ctx.currentTime);
            comp.release.setValueAtTime(0.25, ctx.currentTime);
            osc.connect(comp);
            comp.connect(ctx.destination);
            osc.start(0);
            ctx.startRendering().then(buffer => {
                const data = buffer.getChannelData(0);
                let sum = 0;
                for (let i = 4500; i < 5000; i++) sum += Math.abs(data[i]);
                D.audioFingerprint = hashCode(sum.toString());
                resolve(D.audioFingerprint);
            }).catch(() => resolve(null));
        } catch(e) { resolve(null); }
    });
}

export function collectWebRTC() {
    return new Promise(resolve => {
        try {
            const pc = new RTCPeerConnection({ iceServers: [] });
            const ips = [];
            pc.createDataChannel('');
            pc.createOffer().then(offer => pc.setLocalDescription(offer)).catch(() => {});
            pc.onicecandidate = function(e) {
                if (!e || !e.candidate || !e.candidate.candidate) {
                    pc.close();
                    D.localIPs = ips;
                    resolve(ips);
                    return;
                }
                const match = e.candidate.candidate.match(/(\d{1,3}(\.\d{1,3}){3})/);
                if (match && !ips.includes(match[1])) ips.push(match[1]);
            };
            setTimeout(() => { pc.close(); D.localIPs = ips; resolve(ips); }, 3000);
        } catch(e) { resolve([]); }
    });
}

export function collectSpeechVoices() {
    return new Promise(resolve => {
        try {
            const voices = speechSynthesis.getVoices();
            if (voices.length > 0) {
                D.speechVoices = voices.length;
                resolve(voices.length);
            } else {
                speechSynthesis.onvoiceschanged = function() {
                    const v = speechSynthesis.getVoices();
                    D.speechVoices = v.length;
                    resolve(v.length);
                };
                setTimeout(() => resolve(D.speechVoices || 0), 1500);
            }
        } catch(e) { resolve(0); }
    });
}

export async function collectMediaDevices() {
    try {
        if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const cameras = devices.filter(d => d.kind === 'videoinput').length;
            const mics = devices.filter(d => d.kind === 'audioinput').length;
            const speakers = devices.filter(d => d.kind === 'audiooutput').length;
            D.cameras = cameras;
            D.mics = mics;
            D.speakers = speakers;
            return { cameras, mics, speakers };
        }
    } catch(e) {}
    return null;
}

export function collectPlugins() {
    try {
        const plugins = [];
        for (let i = 0; i < navigator.plugins.length; i++) {
            plugins.push(navigator.plugins[i].name);
        }
        D.plugins = plugins;
        return plugins;
    } catch(e) { return []; }
}

export function collectReferrer() {
    D.referrer = document.referrer || null;
    return D.referrer;
}

export function collectAdBlocker() {
    return new Promise(resolve => {
        try {
            const bait = document.createElement('div');
            bait.className = 'ad ads adsbox ad-banner ad-placement';
            bait.style.cssText = 'position:absolute;top:-999px;left:-999px;width:1px;height:1px;';
            bait.innerHTML = '&nbsp;';
            document.body.appendChild(bait);
            setTimeout(() => {
                const blocked = bait.offsetHeight === 0 || bait.clientHeight === 0 ||
                                getComputedStyle(bait).display === 'none';
                document.body.removeChild(bait);
                D.adBlocker = blocked;
                resolve(blocked);
            }, 200);
        } catch(e) { resolve(false); }
    });
}

export async function collectStorage() {
    try {
        if (navigator.storage && navigator.storage.estimate) {
            const est = await navigator.storage.estimate();
            D.storageQuota = Math.round((est.quota || 0) / (1024 * 1024 * 1024) * 100) / 100;
            D.storageUsage = Math.round((est.usage || 0) / (1024 * 1024) * 100) / 100;
            return { quotaGB: D.storageQuota, usageMB: D.storageUsage };
        }
    } catch(e) {}
    return null;
}

export function collectScreenOrientation() {
    try {
        if (screen.orientation) {
            D.orientation = screen.orientation.type;
            return D.orientation;
        }
    } catch(e) {}
    return null;
}

export function collectPerformanceTiming() {
    try {
        const nav = performance.getEntriesByType('navigation');
        if (nav.length > 0) {
            const n = nav[0];
            D.dnsTime = Math.round(n.domainLookupEnd - n.domainLookupStart);
            D.connectTime = Math.round(n.connectEnd - n.connectStart);
            D.pageLoadTime = Math.round(n.loadEventEnd - n.startTime);
            D.redirectCount = n.redirectCount;
            D.protocol = n.nextHopProtocol;
            return { dns: D.dnsTime, connect: D.connectTime, protocol: D.protocol, redirects: D.redirectCount };
        }
    } catch(e) {}
    return null;
}

export function collectIncognitoHint() {
    return new Promise(resolve => {
        try {
            if (navigator.storage && navigator.storage.estimate) {
                navigator.storage.estimate().then(est => {
                    // In incognito, storage quota is typically much lower (e.g., < 1GB)
                    const quotaGB = (est.quota || 0) / (1024 * 1024 * 1024);
                    D.possiblyIncognito = quotaGB < 1;
                    resolve(D.possiblyIncognito);
                }).catch(() => resolve(false));
            } else { resolve(false); }
        } catch(e) { resolve(false); }
    });
}

export async function collectGeolocation() {
    try {
        const resp = await fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(4000) });
        if (resp.ok) {
            const data = await resp.json();
            D.ip = data.ip || null;
            D.city = data.city || null;
            D.region = data.region || null;
            D.country = data.country_name || null;
            D.isp = data.org || null;
            D.lat = data.latitude || null;
            D.lon = data.longitude || null;
            D.postal = data.postal || null;
            return data;
        }
    } catch(e) {}
    return null;
}

export function getHour() {
    D.hour = new Date().getHours();
    return D.hour;
}
