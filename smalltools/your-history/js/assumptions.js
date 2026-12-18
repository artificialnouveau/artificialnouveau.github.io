import { D, show, sleep } from './state.js';
import { hesitations, mouseSpeed } from './tracking.js';

// --- Assumptions ---
let tabLeftCount = 0, tabReturnCount = 0;
let hasResized = false, devToolsLikely = false;
let lastWindowWidth = window.innerWidth;
let scrollSpeedSamples = [], lastScrollY = 0, lastScrollTime = 0;
let liveAssumptionsAdded = new Set();

// Visibility API: track tab switches
document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'hidden') {
        tabLeftCount++;
    } else {
        tabReturnCount++;
        addLiveAssumption('tab-return', 'Welcome back. We noticed you left. We always notice.', 'document.visibilityState changed to "visible"');
    }
});

// Window resize: detect dev tools or hiding behind other windows
window.addEventListener('resize', function() {
    const widthDiff = Math.abs(window.innerWidth - lastWindowWidth);
    // Dev tools typically cause a >200px width change
    if (widthDiff > 200 && !devToolsLikely) {
        devToolsLikely = true;
        addLiveAssumption('devtools', 'Inspecting us? Fair. We\'re inspecting you too.', 'window width changed by ' + widthDiff + 'px — consistent with dev tools opening');
    } else if (!hasResized) {
        hasResized = true;
    }
    lastWindowWidth = window.innerWidth;
});

// Fast scroll detection
document.addEventListener('scroll', function() {
    const now = performance.now();
    const dy = Math.abs(window.scrollY - lastScrollY);
    const dt = now - lastScrollTime;
    if (dt > 0 && dt < 200) {
        scrollSpeedSamples.push(dy / (dt / 1000));
        if (scrollSpeedSamples.length > 20) scrollSpeedSamples.shift();
    }
    lastScrollY = window.scrollY;
    lastScrollTime = now;
});

// Copy detection
document.addEventListener('copy', function() {
    addLiveAssumption('copy', 'You just copied that. Planning to share it, or saving it for evidence?', 'document "copy" event fired');
});

// Paste detection
document.addEventListener('paste', function() {
    addLiveAssumption('paste', 'You just pasted something. We didn\'t see what — but we know you did it.', 'document "paste" event fired');
});

// Right-click detection
document.addEventListener('contextmenu', function() {
    addLiveAssumption('rightclick', 'You just right-clicked. Saving an image? Inspecting? We noticed.', 'contextmenu event fired');
});

// Text selection detection: updates each time
let selectionCount = 0;
document.addEventListener('selectionchange', function() {
    const sel = window.getSelection();
    if (sel && sel.toString().trim().length > 2) {
        selectionCount++;
        const text = sel.toString().trim();
        const words = text.split(/\s+/).length;
        const preview = text.length > 30 ? text.substring(0, 30) + '...' : text;
        // Update existing or create new
        const key = 'selection';
        const quote = selectionCount === 1
            ? `You just highlighted: "${preview}" — we know which words caught your eye.`
            : `You've highlighted text ${selectionCount} times now. Currently: "${preview}"`;
        const reason = `selectionchange event — ${words} word${words > 1 ? 's' : ''}, ${text.length} chars`;
        // Force update by removing old one
        liveAssumptionsAdded.delete(key);
        const existing = document.querySelector('.assumption.live[data-key="selection"]');
        if (existing) existing.remove();
        addLiveAssumption(key, quote, reason);
        // Tag it for future updates
        const latest = document.querySelector('.assumption.live:last-child');
        if (latest) latest.setAttribute('data-key', 'selection');
    }
});

// Rage click detection
let clickTimes = [], clickPositions = [];
document.addEventListener('click', function(e) {
    const now = performance.now();
    clickTimes.push(now);
    clickPositions.push({ x: e.clientX, y: e.clientY });
    // Keep last 6
    if (clickTimes.length > 6) { clickTimes.shift(); clickPositions.shift(); }
    // Check for 4+ clicks within 2s in ~same area
    if (clickTimes.length >= 4) {
        const recent = clickTimes.slice(-4);
        const recentPos = clickPositions.slice(-4);
        const timeSpan = recent[recent.length - 1] - recent[0];
        const maxDist = recentPos.reduce((max, p) => {
            return recentPos.reduce((m, q) => Math.max(m, Math.sqrt((p.x-q.x)**2 + (p.y-q.y)**2)), max);
        }, 0);
        if (timeSpan < 2000 && maxDist < 50) {
            addLiveAssumption('rageclick', 'You clicked that ' + recent.length + ' times. Frustrated? We empathize.', recent.length + ' clicks within ' + Math.round(timeSpan) + 'ms in a ' + Math.round(maxDist) + 'px area');
        }
    }
});

// Print detection
window.matchMedia('print').addEventListener('change', function(e) {
    if (e.matches) {
        addLiveAssumption('print', 'You tried to print this. In ' + new Date().getFullYear() + '.', 'matchMedia("print") triggered');
    }
});

// Zoom detection
let lastZoomCheck = window.outerWidth / window.innerWidth;
setInterval(function() {
    const zoom = window.outerWidth / window.innerWidth;
    if (Math.abs(zoom - lastZoomCheck) > 0.15 && zoom > 1.15) {
        addLiveAssumption('zoom', 'You\'re zoomed in. Either you need glasses or something caught your attention.', 'window.outerWidth / window.innerWidth = ' + zoom.toFixed(2));
    }
    lastZoomCheck = zoom;
}, 2000);

// Connection drop detection
window.addEventListener('offline', function() {
    addLiveAssumption('offline', 'Your internet just dropped. We noticed before you did.', 'window "offline" event fired');
});
window.addEventListener('online', function() {
    addLiveAssumption('online', 'Connection restored. We were watching the whole time. (Locally.)', 'window "online" event fired');
});

// Idle detection
let idleTimer = null, idleSeconds = 0;
function resetIdle() {
    clearTimeout(idleTimer);
    idleSeconds = 0;
    idleTimer = setTimeout(function() {
        idleSeconds = 12;
        addLiveAssumption('idle', 'You\'ve been staring at this for 12 seconds without moving. Reading? Thinking? Dissociating?', 'no mouse, scroll, or keyboard activity for 12 seconds');
    }, 12000);
}
document.addEventListener('mousemove', resetIdle);
document.addEventListener('scroll', resetIdle);
document.addEventListener('keydown', resetIdle);
document.addEventListener('touchstart', resetIdle);
resetIdle();

// Emoji detection (in typing input)
const emojiRegex = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}\u{200D}\u{20E3}\u{231A}-\u{231B}\u{23E9}-\u{23F3}]/u;
document.addEventListener('input', function(e) {
    if (e.target && e.target.id === 'typing-input') {
        const val = e.target.value;
        if (emojiRegex.test(val.slice(-4))) {
            addLiveAssumption('emoji', 'You typed an emoji. We judge you fondly.', 'emoji character detected in input event');
        }
    }
});

// Link hover prediction
const linkHoverTimers = {};
document.addEventListener('mouseover', function(e) {
    const link = e.target.closest('a');
    if (!link || !link.href) return;
    const href = link.getAttribute('href') || link.href;
    const text = (link.textContent || '').trim().substring(0, 40);
    linkHoverTimers[href] = { start: performance.now(), text: text };
});
document.addEventListener('mouseout', function(e) {
    const link = e.target.closest('a');
    if (!link || !link.href) return;
    const href = link.getAttribute('href') || link.href;
    if (linkHoverTimers[href]) {
        const dur = Math.round(performance.now() - linkHoverTimers[href].start);
        const text = linkHoverTimers[href].text;
        delete linkHoverTimers[href];
        if (dur > 800) {
            addLiveAssumption('hover-' + href.substring(0, 20),
                `You hovered over "${text}" for ${(dur/1000).toFixed(1)}s. Chrome would have already started loading that page for you.`,
                `mouseover duration: ${dur}ms on <a href="${href}">`);
        }
    }
});

// Tab count estimate (Chrome only)
try {
    if (performance.memory) {
        const heapMB = Math.round(performance.memory.usedJSHeapSize / (1024 * 1024));
        const totalMB = Math.round(performance.memory.totalJSHeapSize / (1024 * 1024));
        if (totalMB > 100) {
            // This page alone uses ~10-30MB. High total = many tabs.
            const estTabs = Math.max(1, Math.round(totalMB / 25));
            D.estimatedTabs = estTabs;
        }
    }
} catch(e) {}


function addLiveAssumption(key, quote, reason) {
    if (liveAssumptionsAdded.has(key)) return;
    liveAssumptionsAdded.add(key);
    const container = document.getElementById('assumptions-output');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'assumption live';
    div.innerHTML = `<span class="assumption-quote">${quote}</span><span class="assumption-reason">${reason}</span>`;
    container.appendChild(div);
    div.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

export async function generateAssumptions() {
    show('phase-assumptions');
    const container = document.getElementById('assumptions-output');
    const assumptions = [];

    const hour = D.hour;
    const isPhone = D.screenW <= 430;
    const isDesktop = !D.touch && D.screenW > 1024;
    const isLateNight = hour >= 0 && hour < 5;
    const isWeekendMorning = [0, 6].includes(new Date().getDay()) && hour >= 7 && hour < 12;
    const isLunchHour = hour >= 12 && hour < 14;
    const lowBattery = D.batteryLevel !== undefined && D.batteryLevel < 15 && !D.batteryCharging;
    const isCharging = D.batteryCharging === true;
    const isCorporateISP = D.isp && (/university|college|school|edu|corp|inc|ltd|gmbh|gov/i.test(D.isp));
    const isFullscreen = Math.abs(screen.width - window.innerWidth) < 20 && Math.abs(screen.height - window.innerHeight) < 100;
    const smallWindow = D.screenW > 1200 && window.innerWidth < D.screenW * 0.6;

    // --- Time + Device + Battery combos ---
    if (isLateNight && isPhone && lowBattery && D.darkMode) {
        assumptions.push({
            quote: 'Doomscrolling in bed. You\'ve been at this for hours.',
            reason: `${hour}:00 + phone + ${D.batteryLevel}% battery + dark mode`
        });
    } else if (isLateNight && isPhone && isCharging) {
        assumptions.push({
            quote: 'Phone on the nightstand. Can\'t sleep?',
            reason: `${hour}:00 + phone + charging`
        });
    } else if (isLateNight && isPhone) {
        assumptions.push({
            quote: 'Up late on your phone. We\'ve all been there.',
            reason: `${hour}:00 + mobile device`
        });
    }

    if (isLunchHour && isDesktop && isCorporateISP) {
        assumptions.push({
            quote: 'This is definitely not what you\'re being paid to do.',
            reason: `lunch hour + desktop + ISP looks corporate (${D.isp})`
        });
    } else if (isLunchHour && isDesktop) {
        assumptions.push({
            quote: 'Lunch break browsing. Your boss doesn\'t need to know.',
            reason: `${hour}:00 + desktop`
        });
    }

    if (isWeekendMorning && isPhone) {
        assumptions.push({
            quote: 'Toilet browsing. We both know it.',
            reason: `weekend morning + phone`
        });
    }

    // --- Screen + Window combos ---
    if (smallWindow) {
        assumptions.push({
            quote: 'You\'re hiding this behind Slack, aren\'t you?',
            reason: `screen is ${D.screenW}px wide but your window is only ${window.innerWidth}px`
        });
    }

    if (isFullscreen) {
        assumptions.push({
            quote: 'You gave us your full attention. We\'re flattered and concerned.',
            reason: `window matches screen size — fullscreen detected`
        });
    }

    // --- Repeat visit / refresh ---
    const visitCount = parseInt(localStorage.getItem('_track_visits') || '0') + 1;
    localStorage.setItem('_track_visits', visitCount.toString());

    if (visitCount > 1) {
        assumptions.push({
            quote: 'You\'ve been here before. I remember.',
            reason: `localStorage says this is visit #${visitCount}`
        });
    }

    // Navigation type: reload detection
    try {
        const navEntries = performance.getEntriesByType('navigation');
        if (navEntries.length > 0 && navEntries[0].type === 'reload') {
            assumptions.push({
                quote: 'Refreshed. Hoping for different results? That\'s not how fingerprinting works.',
                reason: `performance.navigation.type = "reload"`
            });
        }
    } catch(e) {}

    // --- Scroll behavior (needs a moment of data) ---
    if (scrollSpeedSamples.length > 5) {
        const avgScrollSpeed = scrollSpeedSamples.reduce((a,b) => a+b, 0) / scrollSpeedSamples.length;
        if (avgScrollSpeed > 4000) {
            assumptions.push({
                quote: 'You\'re not here to read. You\'re here to be impressed.',
                reason: `average scroll speed: ${Math.round(avgScrollSpeed)}px/s — that's skimming`
            });
        }
    }

    // --- Mouse behavior ---
    if (hesitations > 8 && mouseSpeed < 300 && mouseSpeed > 0) {
        assumptions.push({
            quote: 'You\'re actually reading everything. Rare. Respect.',
            reason: `${hesitations} hesitations + slow avg cursor speed (${mouseSpeed}px/s)`
        });
    }

    // --- Render assumptions one by one ---
    for (let i = 0; i < assumptions.length; i++) {
        await sleep(600);
        const div = document.createElement('div');
        div.className = 'assumption';
        div.innerHTML = `<span class="assumption-quote">${assumptions[i].quote}</span><span class="assumption-reason">${assumptions[i].reason}</span>`;
        container.appendChild(div);
    }

    // If no assumptions matched, acknowledge it
    if (assumptions.length === 0) {
        await sleep(400);
        const div = document.createElement('div');
        div.className = 'assumption';
        div.innerHTML = '<span class="assumption-quote">You\'re hard to read. Respect.</span><span class="assumption-reason">no strong behavioral signals detected (yet)</span>';
        container.appendChild(div);
    }
}
