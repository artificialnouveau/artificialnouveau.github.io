import { D, scanStart, sleep } from './state.js';
import { collectAdBlocker, collectAudioFingerprint, collectBattery, collectBrowser, collectBrowserAge, collectCapabilities, collectGPU, collectGeolocation, collectHardware, collectIncognitoHint, collectLocale, collectMediaDevices, collectNetwork, collectPerformanceTiming, collectPlugins, collectPreferences, collectReferrer, collectScreen, collectScreenOrientation, collectSpeechVoices, collectStorage, collectWebRTC, getHour, loadBrowserReleases } from './collectors.js';
import { collectCanvasFingerprint, collectFonts, collectWebGPUFingerprint } from './fingerprint.js';
import { startShaderAnimation } from './shader.js';

// --- Phase 1: Scan output ---
const output = document.getElementById('scan-output');

async function addLine(text, delay) {
    await sleep(delay || 80);
    const div = document.createElement('div');
    div.className = 'scan-line';
    div.innerHTML = text;
    output.appendChild(div);
    output.scrollTop = output.scrollHeight;
}

async function addCategory(name) {
    await sleep(120);
    const div = document.createElement('div');
    div.className = 'scan-category';
    div.textContent = '— ' + name + ' —';
    output.appendChild(div);
    output.scrollTop = output.scrollHeight;
}

// Screen, GPU, CPU, battery, touch, media devices and sensors.
async function scanHardware() {
    await addCategory('Hardware');

    const screenStr = collectScreen();
    await addLine(`<span class="prompt">&gt;</span> <span class="label">Screen:</span> <span class="value">${screenStr}</span>`, 100);

    const gpu = collectGPU();
    if (gpu) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">GPU:</span> <span class="value">${gpu}</span>`, 100);
    } else {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">GPU:</span> <span class="warn">hidden by browser</span>`, 100);
    }

    const hw = collectHardware();
    if (hw.cores) await addLine(`<span class="prompt">&gt;</span> <span class="label">CPU cores:</span> <span class="value">${hw.cores}</span>`, 80);
    if (hw.memory) await addLine(`<span class="prompt">&gt;</span> <span class="label">RAM:</span> <span class="value">${hw.memory}GB</span>`, 80);

    const battery = await collectBattery();
    if (battery) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Battery:</span> <span class="value">${battery.level}% (${battery.charging ? 'charging' : 'discharging'})</span>`, 90);
    }

    collectCapabilities();
    await addLine(`<span class="prompt">&gt;</span> <span class="label">Touch:</span> <span class="value">${D.touch ? 'supported (' + D.maxTouch + ' points)' : 'not supported'}</span>`, 70);

    const media = await collectMediaDevices();
    if (media) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Media devices:</span> <span class="value">${media.cameras} camera(s), ${media.mics} mic(s), ${media.speakers} speaker(s)</span>`, 90);
    }

    const orient = collectScreenOrientation();
    if (orient) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Orientation:</span> <span class="value">${orient}</span>`, 60);
    }

    // Device-specific hardware
    if (D.touch) {
        if (D.maxTouch > 1) {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Multi-touch:</span> <span class="value">${D.maxTouch} simultaneous touch points</span>`, 60);
        }
        D.canVibrate = 'vibrate' in navigator;
        if (D.canVibrate) {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Vibration API:</span> <span class="warn">available (websites can make your phone vibrate)</span>`, 80);
        }
        D.hasGyroscope = 'DeviceOrientationEvent' in window;
        D.hasAccelerometer = 'DeviceMotionEvent' in window;
        if (D.hasGyroscope) {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Gyroscope:</span> <span class="warn">available (we can tell how you hold your phone)</span>`, 90);
        }
        if (D.hasAccelerometer) {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Accelerometer:</span> <span class="warn">available (we can detect walking, shaking, dropping)</span>`, 90);
        }
    }
}

// Browser, version age, platform, preferences, plugins, storage.
async function scanBrowser() {
    await addCategory('Browser & Software');

    const browserStr = collectBrowser();
    await addLine(`<span class="prompt">&gt;</span> <span class="label">Browser:</span> <span class="value">${browserStr}</span>`, 100);

    // Browser age & vulnerability check
    const browserAge = collectBrowserAge(await loadBrowserReleases());
    if (browserAge) {
        if (browserAge.isLatest) {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Version status:</span> <span class="value">UP TO DATE (${D.browser} ${D.browserVersion})</span>`, 80);
        } else {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Version status:</span> <span class="warn">${browserAge.versionsBehind} version${browserAge.versionsBehind > 1 ? 's' : ''} behind (latest: ${browserAge.latestMajor})</span>`, 90);
            if (browserAge.ageText) {
                await addLine(`<span class="prompt">&gt;</span> <span class="label">Browser age:</span> <span class="warn">${browserAge.ageText}</span>`, 70);
            }
            if (browserAge.totalCVEs > 0) {
                await addLine(`<span class="prompt">&gt;</span> <span class="label">Security fixes missed:</span> <span class="warn">${browserAge.totalCVEs} patches you don't have</span>`, 90);
            }
            // Show missed versions
            for (const v of browserAge.missedVersions) {
                await addLine(`<span class="prompt">&gt;</span> <span class="label">&nbsp;&nbsp;v${v.ver} (${v.date}):</span> <span class="warn">${v.fixes} security fixes</span>`, 50);
            }
            if (browserAge.isCritical) {
                await addLine(`<span class="prompt">&gt;</span> <span class="warn">Your browser is critically out of date. Some of these patches fix actively exploited vulnerabilities.</span>`, 100);
            }
        }
    }

    await addLine(`<span class="prompt">&gt;</span> <span class="label">Platform:</span> <span class="value">${D.platform}</span>`, 70);

    if (D.touch) {
        if (D.screenW <= 430) {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Device type:</span> <span class="value">PHONE (${D.screenW}px wide)</span>`, 70);
        } else if (D.screenW <= 834) {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Device type:</span> <span class="value">TABLET (${D.screenW}px wide)</span>`, 70);
        } else {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Device type:</span> <span class="value">MOBILE</span>`, 70);
        }
    } else {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Device type:</span> <span class="value">DESKTOP</span>`, 70);
        D.hasKeyboard = true;
        if (screen.width > 2560) {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Display:</span> <span class="value">${screen.width}px — ultrawide or multi-monitor</span>`, 80);
        }
        const winW = window.innerWidth;
        if (winW < screen.width * 0.7) {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Window:</span> <span class="value">${winW}px of ${screen.width}px — not fullscreen</span>`, 70);
        }
    }

    const windowW = window.innerWidth, windowH = window.innerHeight;
    await addLine(`<span class="prompt">&gt;</span> <span class="label">Window size:</span> <span class="value">${windowW}\u00d7${windowH}</span>`, 60);

    collectPreferences();
    await addLine(`<span class="prompt">&gt;</span> <span class="label">Dark mode:</span> <span class="value">${D.darkMode ? 'ENABLED' : 'DISABLED'}</span>`, 70);
    if (D.reducedMotion) await addLine(`<span class="prompt">&gt;</span> <span class="label">Reduced motion:</span> <span class="value">REQUESTED</span>`, 60);
    if (D.highContrast) await addLine(`<span class="prompt">&gt;</span> <span class="label">High contrast:</span> <span class="value">ENABLED</span>`, 60);

    await addLine(`<span class="prompt">&gt;</span> <span class="label">Cookies:</span> <span class="value">${D.cookiesEnabled ? 'enabled' : 'disabled'}</span>`, 60);
    if (D.doNotTrack === '1') {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Do Not Track:</span> <span class="warn">enabled (most sites ignore this)</span>`, 80);
    }
    if (D.pdfViewer !== null) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">PDF viewer:</span> <span class="value">${D.pdfViewer ? 'built-in' : 'none'}</span>`, 60);
    }

    const plugins = collectPlugins();
    if (plugins.length > 0) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Plugins:</span> <span class="value">${plugins.length} (${plugins.slice(0,3).join(', ')}${plugins.length > 3 ? '...' : ''})</span>`, 80);
    }

    const adBlock = await collectAdBlocker();
    await addLine(`<span class="prompt">&gt;</span> <span class="label">Ad blocker:</span> <span class="${adBlock ? 'warn' : 'value'}">${adBlock ? 'DETECTED' : 'not detected'}</span>`, 80);

    // Tab count estimate (Chrome)
    if (D.estimatedTabs && D.estimatedTabs > 3) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Estimated tabs:</span> <span class="value">~${D.estimatedTabs} (JS heap: ${Math.round(performance.memory.totalJSHeapSize / (1024*1024))}MB)</span>`, 80);
    }

    const storage = await collectStorage();
    if (storage) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Disk quota:</span> <span class="value">${storage.quotaGB}GB available</span>`, 70);
    }

    const incognito = await collectIncognitoHint();
    if (incognito) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Private browsing:</span> <span class="warn">POSSIBLY DETECTED (reduced storage quota)</span>`, 100);
    }
}

// Connection, protocol, WebRTC local IPs and IP geolocation.
async function scanNetwork() {
    await addCategory('Network & Location');

    const net = collectNetwork();
    if (net) {
        let netStr = net.type || 'unknown';
        if (net.downlink) netStr += ` (est. ${net.downlink}Mbps)`;
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Network:</span> <span class="value">${netStr}</span>`, 80);
    }

    const perf = collectPerformanceTiming();
    if (perf && perf.protocol) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Protocol:</span> <span class="value">${perf.protocol} (DNS: ${perf.dns}ms, connect: ${perf.connect}ms)</span>`, 80);
    }

    await addLine(`<span class="prompt">&gt;</span> <span class="label">WebRTC probe:</span> <span class="value">scanning local network...</span>`, 90);
    const localIPs = await collectWebRTC();
    if (localIPs.length > 0) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Local IP:</span> <span class="warn">${localIPs.join(', ')} (leaked via WebRTC)</span>`, 100);
    } else {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Local IP:</span> <span class="value">blocked or unavailable</span>`, 70);
    }

    await addLine(`<span class="prompt">&gt;</span> <span class="label">IP geolocation:</span> <span class="value">querying...</span>`, 70);
    const geo = await collectGeolocation();
    if (geo && D.city) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Your IP:</span> <span class="warn">${D.ip}</span>`, 90);
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Location:</span> <span class="warn">${D.city}, ${D.region}, ${D.country}</span>`, 90);
        if (D.postal) await addLine(`<span class="prompt">&gt;</span> <span class="label">Postal code:</span> <span class="warn">${D.postal}</span>`, 70);
        if (D.lat && D.lon) await addLine(`<span class="prompt">&gt;</span> <span class="label">Coordinates:</span> <span class="warn">${D.lat}, ${D.lon}</span>`, 80);
        if (D.isp) await addLine(`<span class="prompt">&gt;</span> <span class="label">ISP:</span> <span class="value">${D.isp}</span>`, 70);
    } else {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">IP geolocation:</span> <span class="value">blocked or unavailable</span>`, 70);
    }
}

// Timezone, languages, local time and referrer.
async function scanIdentity() {
    await addCategory('Identity & Locale');

    const locale = collectLocale();
    await addLine(`<span class="prompt">&gt;</span> <span class="label">Timezone:</span> <span class="value">${locale.tz}</span>`, 80);
    await addLine(`<span class="prompt">&gt;</span> <span class="label">Languages:</span> <span class="value">${locale.lang}</span>`, 70);

    getHour();
    const period = D.hour < 5 ? 'late night' : D.hour < 12 ? 'morning' : D.hour < 17 ? 'afternoon' : D.hour < 21 ? 'evening' : 'night';
    await addLine(`<span class="prompt">&gt;</span> <span class="label">Local time:</span> <span class="value">${new Date().toLocaleTimeString()} (${period})</span>`, 70);

    const ref = collectReferrer();
    if (ref) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Referred from:</span> <span class="value">${ref}</span>`, 70);
    } else {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Referrer:</span> <span class="value">direct visit (or hidden)</span>`, 70);
    }
}

// Canvas, audio, fonts and TTS voice fingerprints.
async function scanFingerprints() {
    await addCategory('Fingerprinting');

    const fpHash = collectCanvasFingerprint();
    if (fpHash) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Canvas fingerprint:</span> <span class="value">${fpHash.substring(0, 8)}...</span>`, 100);
    }

    const audioFp = await collectAudioFingerprint();
    if (audioFp) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">Audio fingerprint:</span> <span class="value">${audioFp.substring(0, 8)}...</span>`, 100);
    }

    const fonts = collectFonts();
    await addLine(`<span class="prompt">&gt;</span> <span class="label">Fonts detected:</span> <span class="value">${fonts} installed</span>`, 80);

    const voices = await collectSpeechVoices();
    if (voices > 0) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">TTS voices:</span> <span class="value">${voices} installed</span>`, 80);
    }
}

// Live shader canvas plus the WebGPU fingerprint.
async function scanGpuShader() {
    // Shader visualization: inject canvas into scan output
    const shaderDiv = document.createElement('div');
    shaderDiv.innerHTML = '<canvas id="shader-canvas" height="280"></canvas><div class="shader-label">Live GPU shader — your graphics card is rendering this right now</div>';
    output.appendChild(shaderDiv);
    output.scrollTop = output.scrollHeight;
    startShaderAnimation();

    // WebGPU fingerprint
    if (navigator.gpu) {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">WebGPU:</span> <span class="value">available — running compute shader...</span>`, 100);
        const gpuFp = await collectWebGPUFingerprint();
        if (gpuFp && gpuFp.hash) {
            if (gpuFp.vendor && gpuFp.vendor !== 'unknown') {
                await addLine(`<span class="prompt">&gt;</span> <span class="label">GPU vendor:</span> <span class="value">${gpuFp.vendor}</span>`, 70);
            }
            if (gpuFp.architecture && gpuFp.architecture !== 'unknown') {
                await addLine(`<span class="prompt">&gt;</span> <span class="label">GPU architecture:</span> <span class="value">${gpuFp.architecture}</span>`, 70);
            }
            if (gpuFp.features && gpuFp.features.length > 0) {
                await addLine(`<span class="prompt">&gt;</span> <span class="label">GPU features:</span> <span class="value">${gpuFp.features.length} supported</span>`, 70);
            }
            await addLine(`<span class="prompt">&gt;</span> <span class="label">GPU limits:</span> <span class="value">max texture ${gpuFp.maxTextureDimension2D}px, ${gpuFp.maxBindGroups} bind groups, workgroup ${gpuFp.maxComputeWorkgroupSizeX}×${gpuFp.maxComputeWorkgroupSizeY}×${gpuFp.maxComputeWorkgroupSizeZ}</span>`, 80);
            if (gpuFp.computeTimeMs) {
                await addLine(`<span class="prompt">&gt;</span> <span class="label">GPU compute time:</span> <span class="warn">${gpuFp.computeTimeMs}ms (timing signature unique to your GPU)</span>`, 90);
            }
            if (gpuFp.computeHash) {
                await addLine(`<span class="prompt">&gt;</span> <span class="label">GPU precision hash:</span> <span class="warn">${gpuFp.computeHash.substring(0, 8)}... (floating point rounding differs per chip)</span>`, 90);
            }
            await addLine(`<span class="prompt">&gt;</span> <span class="label">WebGPU fingerprint:</span> <span class="value">${gpuFp.hash.substring(0, 8)}...</span>`, 100);
        } else if (gpuFp && gpuFp.supported) {
            await addLine(`<span class="prompt">&gt;</span> <span class="label">WebGPU:</span> <span class="value">supported but no adapter available</span>`, 80);
        }
    } else {
        await addLine(`<span class="prompt">&gt;</span> <span class="label">WebGPU:</span> <span class="value">not available (older browser)</span>`, 70);
    }
}

// Visits recorded on this site by the tracker (localStorage).
async function scanSiteHistory() {
    try {
        const visitHistory = JSON.parse(localStorage.getItem('_an_visits') || '[]');
        if (visitHistory.length > 0) {
            await addCategory('Your History on This Site');
            const uniquePages = [...new Set(visitHistory.map(v => v.page))];
            const totalTime = visitHistory.reduce((sum, v) => sum + (v.timeOnPage || 0), 0);
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Pages visited:</span> <span class="warn">${visitHistory.length} visits across ${uniquePages.length} pages</span>`, 90);
            await addLine(`<span class="prompt">&gt;</span> <span class="label">Total time on site:</span> <span class="warn">${totalTime}s</span>`, 70);

            // Show recent pages
            const recent = visitHistory.slice(-5).reverse();
            for (const v of recent) {
                const time = new Date(v.timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                const title = (v.title || v.page).substring(0, 40);
                const depth = v.scrollDepthMax || 0;
                await addLine(`<span class="prompt">&gt;</span> <span class="value">${title}</span> <span class="label">${time} · ${v.timeOnPage || 0}s · scrolled ${depth}%</span>`, 60);
            }

            // Link hover data from other pages
            const allHovers = visitHistory.flatMap(v => (v.linksHovered || []).map(h => ({ ...h, page: v.page })));
            if (allHovers.length > 0) {
                const sorted = allHovers.sort((a, b) => b.duration - a.duration).slice(0, 3);
                await addLine(`<span class="prompt">&gt;</span> <span class="label">Links you almost clicked:</span>`, 70);
                for (const h of sorted) {
                    await addLine(`<span class="prompt">&gt;</span> <span class="warn">"${(h.text || h.href).substring(0, 35)}"</span> <span class="label">hovered ${h.duration}ms</span>`, 50);
                }
            }

            await addLine(`<span class="prompt">&gt;</span> <span class="value">We were tracking you before you arrived here.</span>`, 120);
        }
    } catch(e) {}
}

export async function runScan() {
    await addLine('<span class="prompt">&gt;</span> <span class="value">INITIATING SCAN...</span>', 400);

    await scanHardware();
    await scanBrowser();
    await scanNetwork();
    await scanIdentity();
    await scanFingerprints();
    await scanGpuShader();
    await scanSiteHistory();

    // DONE
    D.scanDuration = ((performance.now() - scanStart) / 1000).toFixed(1);
    await addLine(`<span class="prompt">&gt;</span> <span class="value">SCAN COMPLETE. ${Object.keys(D).length} data points collected.</span>`, 200);
}
