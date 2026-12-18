/**
 * Site-wide passive tracker for artificialnouveau.com
 * Silently collects browsing data, stores in localStorage.
 * Shows a unified surveillance bar at the bottom.
 * Data is surfaced on /smalltools/your-history/
 */
(function() {
    'use strict';

    // Don't run on the tracking page itself
    if (window.location.pathname.includes('/your-history')) return;

    // --- Data collection ---
    const visit = {
        page: window.location.pathname,
        title: document.title,
        referrer: document.referrer || null,
        timestamp: Date.now(),
        hour: new Date().getHours(),
        scrollDepthMax: 0,
        timeOnPage: 0,
        linksHovered: [],
        linksClicked: [],
        deviceType: ('ontouchstart' in window) ? 'mobile' : 'desktop',
        screenW: screen.width,
        darkMode: window.matchMedia('(prefers-color-scheme: dark)').matches
    };

    // Quick browser detect
    const ua = navigator.userAgent;
    // On iOS every browser is WebKit and reports "Safari/" in the UA, so the
    // iOS-specific tokens (FxiOS, CriOS, EdgiOS, OPiOS) must be checked before
    // the generic Safari test or Firefox on iPhone is reported as Safari.
    if (ua.includes('Firefox/') || ua.includes('FxiOS/')) visit.browser = 'Firefox';
    else if (ua.includes('Edg/') || ua.includes('EdgiOS/') || ua.includes('EdgA/')) visit.browser = 'Edge';
    else if (ua.includes('OPR/') || ua.includes('OPiOS/') || ua.includes('Opera')) visit.browser = 'Opera';
    else if (ua.includes('SamsungBrowser/')) visit.browser = 'Samsung Internet';
    else if (ua.includes('DuckDuckGo/')) visit.browser = 'DuckDuckGo';
    else if (ua.includes('CriOS/') || (ua.includes('Chrome/') && ua.includes('Safari/'))) visit.browser = 'Chrome';
    else if (ua.includes('Safari/') && !ua.includes('Chrome')) visit.browser = 'Safari';
    else visit.browser = 'Other';

    // Scroll depth tracking
    let maxScroll = 0;
    document.addEventListener('scroll', function() {
        const docH = document.documentElement.scrollHeight - window.innerHeight;
        if (docH > 0) {
            const pct = Math.round((window.scrollY / docH) * 100);
            if (pct > maxScroll) maxScroll = pct;
            visit.scrollDepthMax = maxScroll;
        }
    });

    // Link hover prediction
    const hoverData = {};
    document.addEventListener('mouseover', function(e) {
        const link = e.target.closest('a');
        if (!link || !link.href) return;
        const href = link.getAttribute('href') || link.href;
        hoverData[href] = { start: performance.now(), text: (link.textContent || '').trim().substring(0, 50) };
    });

    document.addEventListener('mouseout', function(e) {
        const link = e.target.closest('a');
        if (!link || !link.href) return;
        const href = link.getAttribute('href') || link.href;
        if (hoverData[href]) {
            const duration = Math.round(performance.now() - hoverData[href].start);
            if (duration > 200) {
                visit.linksHovered.push({ href, text: hoverData[href].text, duration });
                if (visit.linksHovered.length > 20) visit.linksHovered.shift();
            }
            delete hoverData[href];
        }
    });

    // Link click tracking
    document.addEventListener('click', function(e) {
        const link = e.target.closest('a');
        if (!link || !link.href) return;
        visit.linksClicked.push({
            href: link.getAttribute('href') || link.href,
            text: (link.textContent || '').trim().substring(0, 50),
            timestamp: Date.now()
        });
        if (visit.linksClicked.length > 20) visit.linksClicked.shift();
    });

    // Time on page
    const pageStart = Date.now();
    function updateTime() { visit.timeOnPage = Math.round((Date.now() - pageStart) / 1000); }
    setInterval(updateTime, 1000);

    // Save to localStorage
    function saveVisit() {
        updateTime();
        try {
            const history = JSON.parse(localStorage.getItem('_an_visits') || '[]');
            const existingIdx = history.findIndex(v => v.page === visit.page && v.timestamp === visit.timestamp);
            if (existingIdx >= 0) history[existingIdx] = visit;
            else history.push(visit);
            while (history.length > 50) history.shift();
            localStorage.setItem('_an_visits', JSON.stringify(history));
        } catch(e) {}
    }
    setInterval(saveVisit, 5000);
    window.addEventListener('beforeunload', saveVisit);
    document.addEventListener('visibilitychange', function() {
        if (document.visibilityState === 'hidden') saveVisit();
    });

    // --- Unified surveillance bar ---
    function createBar() {
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const browserStr = visit.browser;
        const deviceStr = visit.deviceType === 'mobile' ? 'phone' : 'desktop';

        const bar = document.createElement('div');
        bar.id = 'sv-bar';
        bar.innerHTML = `
            <div class="sv-summary">
                <span class="sv-eye">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                </span>
                <span class="sv-info">You're still browsing artificialnouveau.com — this page knows you're on ${browserStr} (${deviceStr}) at ${timeStr}.</span>
                <button class="sv-toggle" aria-label="Expand details">Mini tracking report</button>
                <a href="/smalltools/your-history/" class="sv-link" id="sv-full-link">Full report &rarr;</a>
                <button class="sv-close" aria-label="Dismiss">&times;</button>
            </div>
            <div class="sv-details">
                <div class="sv-details-inner" id="sv-details-inner"></div>
                <div class="sv-local">All data stored locally in your browser. Nothing sent to any server.</div>
            </div>
        `;

        const style = document.createElement('style');
        style.textContent = `
            #sv-bar {
                position: fixed;
                bottom: 0;
                left: 0;
                right: 0;
                background: var(--po-paper, #efe9dc);
                border-top: 2px solid var(--po-ink, #14100c);
                font-family: 'JetBrains Mono', 'SF Mono', 'Fira Code', monospace;
                font-size: 11px;
                color: rgb(74, 66, 56);
                z-index: 10000;
                transform: translateY(100%);
                transition: transform 0.5s ease;
            }
            #sv-bar.visible { transform: translateY(0); }

            .sv-summary {
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 8px 14px;
            }
            .sv-eye {
                color: rgb(74, 66, 56);
                display: flex;
                align-items: center;
                flex-shrink: 0;
            }
            .sv-info { flex: 1; min-width: 0; }
            .sv-link {
                color: var(--po-spot, #c0330f);
                border: 1px solid rgba(192, 51, 15, 0.5);
                font-size: 9px;
                text-decoration: none;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                padding: 3px 8px;
                line-height: 1;
                white-space: nowrap;
                flex-shrink: 0;
            }
            .sv-link:hover { color: var(--po-ink, #14100c); border-color: var(--po-ink, #14100c); text-decoration: none; }
            .sv-toggle {
                background: transparent;
                border: 2px solid var(--po-ink, #14100c);
                border-radius: 0;
                box-shadow: none;
                color: var(--po-ink, #14100c);
                font-family: var(--po-grotesk, "Helvetica Neue", Helvetica, Arial, sans-serif);
                font-weight: 700;
                font-size: 9px;
                cursor: pointer;
                padding: 3px 8px;
                line-height: 1;
                flex-shrink: 0;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                white-space: nowrap;
            }
            .sv-toggle:hover, .sv-close:hover { background: var(--po-ink, #14100c); color: var(--po-paper, #efe9dc); }
            .sv-close {
                background: transparent;
                border: 2px solid var(--po-ink, #14100c);
                border-radius: 0;
                box-shadow: none;
                color: var(--po-ink, #14100c);
                font-size: 14px;
                cursor: pointer;
                padding: 2px 4px 2px 10px;
                margin-left: 6px;
                line-height: 1;
                flex-shrink: 0;
            }

            .sv-details {
                background: var(--po-paper, #efe9dc);
                border-top: 1px solid var(--po-ink, #14100c);
                color: rgb(74, 66, 56);
                max-height: 0;
                overflow: hidden;
                transition: max-height 0.4s ease, padding 0.4s ease;
                padding: 0 14px;
            }
            .sv-details.open {
                max-height: 400px;
                padding: 0 14px 10px;
                overflow-y: auto;
            }
            .sv-details-inner {
                background: var(--po-paper, #efe9dc);
                border-top: 1px solid var(--po-ink, #14100c);
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 3px 16px;
                font-size: 10px;
                line-height: 1.7;
            }
            .sv-details .sv-dl { color: rgb(74, 66, 56); }
            .sv-details .sv-dv { color: var(--po-ink, #14100c); }
            .sv-details .sv-dw { color: rgb(74, 66, 56); }
            .sv-details .sv-section {
                grid-column: 1 / -1;
                color: rgb(74, 66, 56);
                font-size: 9px;
                text-transform: uppercase;
                letter-spacing: 0.1em;
                margin-top: 6px;
                padding-top: 6px;
                border-top: 1px solid rgba(20, 16, 12, 0.15);
            }
            .sv-details .sv-full { grid-column: 1 / -1; }
            #sv-bar a { color: var(--po-spot, #c0330f); }
            #sv-bar a:hover { color: var(--po-ink, #14100c); }
            .sv-local {
                font-size: 8px;
                opacity: 0.3;
                text-align: center;
                margin-top: 6px;
            }

            @media (max-width: 600px) {
                #sv-bar { font-size: 10px; }
                .sv-summary { padding: 6px 10px; gap: 6px; }
                .sv-details-inner { grid-template-columns: 1fr; }
                .sv-link { display: none; }
            }
        `;

        document.head.appendChild(style);
        document.body.appendChild(bar);

        // Show after 5s unless dismissed
        if (!sessionStorage.getItem('_an_bar_dismissed')) {
            setTimeout(() => bar.classList.add('visible'), 5000);
        }

        // Full report loading state
        const fullLink = document.getElementById('sv-full-link');
        if (fullLink) {
            fullLink.addEventListener('click', function() {
                saveVisit(); // save latest data before navigating
                fullLink.textContent = 'Loading full scan...';
                fullLink.style.opacity = '0.5';
            });
        }

        // Close
        bar.querySelector('.sv-close').addEventListener('click', function() {
            bar.classList.remove('visible');
            sessionStorage.setItem('_an_bar_dismissed', '1');
        });

        // Toggle details
        const toggleBtn = bar.querySelector('.sv-toggle');
        const details = bar.querySelector('.sv-details');
        let expanded = false;

        toggleBtn.addEventListener('click', function() {
            expanded = !expanded;
            if (expanded) {
                // Show loading state
                toggleBtn.textContent = 'Scanning...';
                toggleBtn.classList.add('open');
                const inner = document.getElementById('sv-details-inner');
                if (inner) inner.innerHTML = '<div class="sv-full" style="text-align:center; padding:8px 0; opacity:0.5;">Collecting data...</div>';
                details.classList.add('open');
                // Simulate brief scan delay then reveal
                setTimeout(function() {
                    updateDetails();
                    toggleBtn.textContent = 'Hide report';
                }, 800);
            } else {
                details.classList.remove('open');
                toggleBtn.classList.remove('open');
                toggleBtn.textContent = 'Mini tracking report';
            }
        });

        // Update details periodically when open
        setInterval(function() {
            if (expanded) updateDetails();
        }, 2000);
    }

    function updateDetails() {
        const inner = document.getElementById('sv-details-inner');
        if (!inner) return;

        const history = JSON.parse(localStorage.getItem('_an_visits') || '[]');
        const totalVisits = history.length;
        const uniquePages = [...new Set(history.map(v => v.page))];
        const totalTime = history.reduce((sum, v) => sum + (v.timeOnPage || 0), 0);

        let html = '';

        // Current page stats
        html += `<span class="sv-dl">Browser</span><span class="sv-dv">${visit.browser}</span>`;
        html += `<span class="sv-dl">Device</span><span class="sv-dv">${visit.deviceType}</span>`;
        html += `<span class="sv-dl">Screen</span><span class="sv-dv">${screen.width}&times;${screen.height}</span>`;
        html += `<span class="sv-dl">Dark mode</span><span class="sv-dv">${visit.darkMode ? 'yes' : 'no'}</span>`;
        html += `<span class="sv-dl">Time on page</span><span class="sv-dv">${visit.timeOnPage}s</span>`;
        html += `<span class="sv-dl">Scroll depth</span><span class="sv-dv">${visit.scrollDepthMax}%</span>`;

        // Link hovers
        if (visit.linksHovered.length > 0) {
            html += '<div class="sv-section">Link hover prediction</div>';
            const sorted = [...visit.linksHovered].sort((a, b) => b.duration - a.duration).slice(0, 3);
            sorted.forEach(h => {
                const text = (h.text || h.href).substring(0, 25);
                html += `<span class="sv-dw">${text}</span><span class="sv-dl">${h.duration}ms</span>`;
            });
            html += '<div class="sv-full" style="font-size:9px; opacity:0.5; margin-top:2px;">Longest hover = most likely click. Chrome would preload it.</div>';
        }

        // Cross-site history
        if (totalVisits > 1) {
            html += '<div class="sv-section">Your history on this site</div>';
            html += `<span class="sv-dl">Total visits</span><span class="sv-dw">${totalVisits}</span>`;
            html += `<span class="sv-dl">Pages seen</span><span class="sv-dw">${uniquePages.length}</span>`;
            html += `<span class="sv-dl">Total time</span><span class="sv-dw">${totalTime}s</span>`;

            const recent = history.filter(v => v.page !== visit.page).slice(-3).reverse();
            if (recent.length > 0) {
                html += '<div class="sv-full" style="margin-top:4px;"><span class="sv-dl">Recent:</span></div>';
                recent.forEach(v => {
                    const time = new Date(v.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    const title = (v.title || v.page).substring(0, 25);
                    html += `<span class="sv-dv">${title}</span><span class="sv-dl">${time}</span>`;
                });
            }
        }

        // Full report link at bottom of details
        html += `<div class="sv-full" style="text-align:center; margin-top:8px; padding-top:6px; border-top:1px solid rgba(20,16,12,0.15);"><a href="/smalltools/your-history/" style="text-decoration:none; font-size:10px;">See the full report &rarr;</a></div>`;

        inner.innerHTML = html;
    }

    // --- Initialize ---
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', createBar);
    } else {
        createBar();
    }
})();
