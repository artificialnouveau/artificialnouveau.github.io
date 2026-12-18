import { D, show } from './state.js';

// --- Phase 3: Tracking ---
export let mousePixels = 0, mouseSpeed = 0, hesitations = 0, scrollDepth = 0;
let lastX = null, lastY = null, lastMoveTime = 0, moveTimer = null;
let speedSamples = [], trackingActive = false;

// Drunk estimation data
let angleSamples = [], jitterSamples = [], speedVarianceSamples = [];
export let prevDx = 0, prevDy = 0, drunkScore = 0;
let overcorrections = 0, prevAngle = null;

// Scroll drunk signals
let scrollJerkSamples = [], scrollReversals = 0;
let prevScrollDir = 0, prevScrollSpeed = 0, prevScrollY = 0, prevScrollTime = 0;

// Device motion / orientation (mobile)
let deviceTiltBeta = null, deviceTiltGamma = null, deviceTiltAlpha = null;
let deviceShakeSamples = [], deviceTiltJerkSamples = [];
let prevBeta = null, prevGamma = null, motionPermissionGranted = false;
let totalShake = 0;

function setupDeviceMotion() {
    window.addEventListener('deviceorientation', function(e) {
        deviceTiltAlpha = e.alpha; // compass
        deviceTiltBeta = e.beta;   // front-back
        deviceTiltGamma = e.gamma; // left-right

        // Tilt jerk for drunk detection
        if (prevBeta !== null) {
            const betaJerk = Math.abs(e.beta - prevBeta);
            const gammaJerk = Math.abs(e.gamma - prevGamma);
            deviceTiltJerkSamples.push(betaJerk + gammaJerk);
            if (deviceTiltJerkSamples.length > 40) deviceTiltJerkSamples.shift();
        }
        prevBeta = e.beta;
        prevGamma = e.gamma;
    });

    window.addEventListener('devicemotion', function(e) {
        const a = e.accelerationIncludingGravity;
        if (a) {
            // Shake magnitude (subtract gravity ~9.8 on one axis)
            const mag = Math.sqrt((a.x||0)**2 + (a.y||0)**2 + (a.z||0)**2);
            const shake = Math.abs(mag - 9.8); // deviation from resting
            deviceShakeSamples.push(shake);
            if (deviceShakeSamples.length > 40) deviceShakeSamples.shift();
            totalShake += shake;
        }
    });

    motionPermissionGranted = true;
}

async function requestMotionPermission() {
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
        // iOS 13+ requires explicit permission
        try {
            const perm = await DeviceOrientationEvent.requestPermission();
            if (perm === 'granted') {
                setupDeviceMotion();
                return true;
            }
        } catch(e) {}
        return false;
    } else if ('DeviceOrientationEvent' in window) {
        // Android / older iOS: no permission needed
        setupDeviceMotion();
        return true;
    }
    return false;
}

function calcDrunkScore() {
    // 1. Jitter: average of small rapid movements (micro-tremors)
    let jitterAvg = 0;
    if (jitterSamples.length > 10) {
        jitterAvg = jitterSamples.reduce((a,b) => a+b, 0) / jitterSamples.length;
    }

    // 2. Speed variance: sober = consistent, drunk = erratic
    let speedVar = 0;
    if (speedSamples.length > 10) {
        const mean = speedSamples.reduce((a,b) => a+b, 0) / speedSamples.length;
        speedVar = Math.sqrt(speedSamples.reduce((a,b) => a + (b - mean) * (b - mean), 0) / speedSamples.length);
    }

    // 3. Direction changes: sudden angle changes = wobbly path
    let angleChanges = 0;
    if (angleSamples.length > 5) {
        const recent = angleSamples.slice(-30);
        for (let i = 1; i < recent.length; i++) {
            let diff = Math.abs(recent[i] - recent[i-1]);
            if (diff > Math.PI) diff = 2 * Math.PI - diff;
            if (diff > 0.5) angleChanges++;
        }
        angleChanges = angleChanges / recent.length;
    }

    // 4. Overcorrections: moving one way then sharply the other
    const overCorr = Math.min(overcorrections / Math.max(1, mousePixels / 500), 1);

    // 5. Scroll jerk: erratic scroll speed changes
    let scrollJerkAvg = 0;
    if (scrollJerkSamples.length > 3) {
        scrollJerkAvg = scrollJerkSamples.reduce((a,b) => a+b, 0) / scrollJerkSamples.length;
    }

    // 6. Scroll reversals: scrolling up then down then up
    const scrollRevNorm = Math.min(scrollReversals / 8, 1); // 8+ reversals = maxed

    // Combine into 0-100 score (calibrated to be reachable by a tipsy human)
    const jitterNorm = Math.min(jitterAvg / 4, 1);
    const speedVarNorm = Math.min(speedVar / 300, 1);
    const angleNorm = Math.min(angleChanges / 0.35, 1);
    const overNorm = Math.min(overcorrections / Math.max(1, mousePixels / 300), 1);
    const scrollJerkNorm = Math.min(scrollJerkAvg / 3000, 1); // high jerk = drunk scrolling

    // Mouse signals (60%) + scroll signals (40%): or all scroll if no mouse data
    const hasMouseData = mousePixels > 100;
    const hasScrollData = scrollJerkSamples.length > 3;

    if (hasMouseData && hasScrollData) {
        drunkScore = Math.round(
            jitterNorm * 15 + speedVarNorm * 15 + angleNorm * 15 + overNorm * 15 +
            scrollJerkNorm * 20 + scrollRevNorm * 20
        );
    } else if (hasScrollData) {
        // Touch devices: scroll + device motion
        let tiltJerkNorm = 0;
        let shakeNorm = 0;
        const hasMotionData = deviceTiltJerkSamples.length > 5;
        if (hasMotionData) {
            const avgTiltJerk = deviceTiltJerkSamples.reduce((a,b) => a+b, 0) / deviceTiltJerkSamples.length;
            tiltJerkNorm = Math.min(avgTiltJerk / 5, 1); // 5deg/sample = maxed
            const avgShake = deviceShakeSamples.length > 0 ? deviceShakeSamples.reduce((a,b) => a+b, 0) / deviceShakeSamples.length : 0;
            shakeNorm = Math.min(avgShake / 4, 1); // 4 m/s² deviation = maxed
        }
        if (hasMotionData) {
            drunkScore = Math.round(
                scrollJerkNorm * 20 + scrollRevNorm * 20 + tiltJerkNorm * 35 + shakeNorm * 25
            );
        } else {
            drunkScore = Math.round(
                scrollJerkNorm * 55 + scrollRevNorm * 45
            );
        }
    } else {
        drunkScore = Math.round(
            jitterNorm * 25 + speedVarNorm * 25 + angleNorm * 30 + overNorm * 20
        );
    }

    drunkScore = Math.max(0, Math.min(100, drunkScore));
    return drunkScore;
}

function getDrunkLabel(score) {
    if (score < 10) return { label: 'Stone-cold sober', color: '#00e87b' };
    if (score < 25) return { label: 'Perfectly normal', color: '#00e87b' };
    if (score < 40) return { label: 'Maybe one drink', color: '#fbbf24' };
    if (score < 55) return { label: 'Feeling it', color: '#f97316' };
    if (score < 70) return { label: 'Definitely tipsy', color: '#ff10f0' };
    if (score < 85) return { label: 'Sir, this is a website', color: '#ff10f0' };
    return { label: 'How are you still clicking?', color: '#ff0000' };
}

export function setupTracking() {
    show('phase-tracking');
    const section = document.getElementById('tracking-section');

    if (D.touch) {
        section.innerHTML =
            '<div class="stat-grid" style="margin-top:1rem;">' +
            '<div class="stat-item"><div class="stat-label">Scroll depth</div><div class="stat-value" id="stat-scroll">0%</div></div>' +
            '<div class="stat-item"><div class="stat-label">Time on page</div><div class="stat-value" id="stat-time">0s</div></div>' +
            '<div class="stat-item"><div class="stat-label">Device tilt</div><div class="stat-value" id="stat-tilt">Awaiting permission...</div></div>' +
            '<div class="stat-item"><div class="stat-label">Shake intensity</div><div class="stat-value" id="stat-shake">Awaiting permission...</div></div>' +
            '<div class="stat-item"><div class="stat-label">Compass heading</div><div class="stat-value" id="stat-compass">Awaiting permission...</div></div>' +
            '<div class="stat-item"><div class="stat-label">Sobriety estimate</div><div class="stat-value" id="stat-drunk" style="transition: color 0.3s;">Calibrating...</div></div>' +
            '</div>' +
            '<div id="motion-permission" style="text-align:center; margin-top:1rem;">' +
            '<button id="btn-motion" style="font-family:var(--font-display); background:var(--color-card-bg); border:1px solid var(--color-accent-cyan); color:var(--color-accent-cyan); padding:0.6rem 1.2rem; font-size:0.8rem; cursor:pointer; text-transform:uppercase; letter-spacing:0.05em;">Tap to enable gyroscope tracking</button>' +
            '<p style="font-size:0.65rem; color:var(--color-muted); margin-top:0.5rem;">Required on iOS. Android grants automatically.</p>' +
            '</div>';

        // Try auto-granting (Android), or wait for button (iOS)
        requestMotionPermission().then(granted => {
            if (granted) {
                const permDiv = document.getElementById('motion-permission');
                if (permDiv) permDiv.style.display = 'none';
            }
        });

        const btn = document.getElementById('btn-motion');
        if (btn) {
            btn.addEventListener('click', async function() {
                const granted = await requestMotionPermission();
                if (granted) {
                    const permDiv = document.getElementById('motion-permission');
                    if (permDiv) permDiv.style.display = 'none';
                } else {
                    btn.textContent = 'Permission denied';
                    btn.style.borderColor = '#ff4444';
                    btn.style.color = '#ff4444';
                }
            });
        }
    } else {
        // Full-page canvas for mouse trail
        const mc = document.createElement('canvas');
        mc.id = 'mouse-canvas';
        document.body.appendChild(mc);

        section.innerHTML =
            '<div class="stat-grid">' +
            '<div class="stat-item"><div class="stat-label">Distance traveled</div><div class="stat-value" id="stat-distance">0 px</div></div>' +
            '<div class="stat-item"><div class="stat-label">Avg cursor speed</div><div class="stat-value" id="stat-speed">0 px/s</div></div>' +
            '<div class="stat-item"><div class="stat-label">Hesitations</div><div class="stat-value" id="stat-hesitations">0</div></div>' +
            '<div class="stat-item"><div class="stat-label">Scroll depth</div><div class="stat-value" id="stat-scroll">0%</div></div>' +
            '<div class="stat-item"><div class="stat-label">Time on page</div><div class="stat-value" id="stat-time">0s</div></div>' +
            '<div class="stat-item"><div class="stat-label">Sobriety estimate</div><div class="stat-value" id="stat-drunk" style="transition: color 0.3s;">Calibrating...</div></div>' +
            '</div>';

        function resizeCanvas() {
            mc.width = window.innerWidth * (window.devicePixelRatio || 1);
            mc.height = window.innerHeight * (window.devicePixelRatio || 1);
            mc.style.width = window.innerWidth + 'px';
            mc.style.height = window.innerHeight + 'px';
        }
        resizeCanvas();
        window.addEventListener('resize', resizeCanvas);

        const mctx = mc.getContext('2d');
        const dpr = window.devicePixelRatio || 1;

        // Shared with scroll handler: hoisted to window
        const trailPoints = window._trailPoints = [];

        document.addEventListener('mousemove', function(e) {
            if (!trackingActive) return;
            const now = performance.now();
            if (lastX !== null) {
                const dx = e.clientX - lastX;
                const dy = e.clientY - lastY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                mousePixels += dist;

                const dt = now - lastMoveTime;
                if (dt > 0) {
                    const spd = dist / (dt / 1000);
                    speedSamples.push(spd);
                    if (speedSamples.length > 60) speedSamples.shift();
                    speedVarianceSamples.push(spd);
                    if (speedVarianceSamples.length > 60) speedVarianceSamples.shift();
                }

                // Jitter: small movements at high frequency
                if (dist < 15 && dist > 0.5 && dt < 50) {
                    jitterSamples.push(dist);
                    if (jitterSamples.length > 50) jitterSamples.shift();
                }

                // Direction angle
                if (dist > 2) {
                    const angle = Math.atan2(dy, dx);
                    angleSamples.push(angle);
                    if (angleSamples.length > 60) angleSamples.shift();

                    // Overcorrection: sharp reversal
                    if (prevAngle !== null) {
                        let angleDiff = Math.abs(angle - prevAngle);
                        if (angleDiff > Math.PI) angleDiff = 2 * Math.PI - angleDiff;
                        if (angleDiff > 2.5) overcorrections++;
                    }
                    prevAngle = angle;
                }

                prevDx = dx;
                prevDy = dy;
            }
            lastX = e.clientX;
            lastY = e.clientY;
            lastMoveTime = now;

            // Trail: full page coordinates, store speed for color
            const curSpeed = speedSamples.length > 0 ? speedSamples[speedSamples.length - 1] : 0;
            trailPoints.push({ x: e.clientX, y: e.clientY, t: now, spd: curSpeed });

            // Store cursor position for tilt
            const xRatio = e.clientX / window.innerWidth;
            const yRatio = e.clientY / window.innerHeight;
            window._tiltX = ((yRatio - 0.5) * -0.5);
            window._tiltY = ((xRatio - 0.5) * 0.5);

            // Hesitation detection
            clearTimeout(moveTimer);
            moveTimer = setTimeout(function() {
                hesitations++;
            }, 500);
        });

        // Draw trail: color shifts with speed, size with drunk score
        function drawTrail() {
            mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            // Fade rate increases with drunk score (messier = more persistent trails)
            const fadeAlpha = 0.06 - (drunkScore / 100) * 0.04; // 0.06 sober → 0.02 drunk
            mctx.fillStyle = `rgba(10,0,20,${Math.max(0.01, fadeAlpha)})`;
            mctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
            const now = performance.now();
            for (let i = trailPoints.length - 1; i >= 0; i--) {
                const p = trailPoints[i];
                const age = now - p.t;
                if (age > 10000) { trailPoints.splice(i, 1); continue; }
                const alpha = 1 - age / 10000;
                const drunkNorm = drunkScore / 100;

                if (p.scroll) {
                    // Scroll trails: horizontal streaks, purple/magenta
                    const spdNorm = Math.min((p.spd || 0) / 5000, 1);
                    const streakLen = 10 + spdNorm * 40 + drunkNorm * 20;
                    const r = Math.round(180 + spdNorm * 75);
                    const g = Math.round(16 + (1 - spdNorm) * 40);
                    const b = Math.round(240);
                    mctx.strokeStyle = `rgba(${r},${g},${b},${alpha * 0.35})`;
                    mctx.lineWidth = 1 + drunkNorm * 2;
                    mctx.beginPath();
                    mctx.moveTo(p.x - streakLen / 2, p.y);
                    mctx.lineTo(p.x + streakLen / 2, p.y);
                    mctx.stroke();
                } else {
                    // Mouse trails: dots, cyan → magenta → red
                    const spdNorm = Math.min((p.spd || 0) / 1500, 1);
                    const r = Math.round(spdNorm * 255 + drunkNorm * 100);
                    const g = Math.round((1 - spdNorm) * 240 * (1 - drunkNorm * 0.5));
                    const b = Math.round(255 - spdNorm * 100);
                    const baseSize = 2 + alpha * 2;
                    const size = baseSize + drunkNorm * 4;
                    mctx.fillStyle = `rgba(${r},${g},${b},${alpha * 0.5})`;
                    mctx.beginPath();
                    mctx.arc(p.x, p.y, size, 0, Math.PI * 2);
                    mctx.fill();
                }
            }
            if (trackingActive) requestAnimationFrame(drawTrail);
        }
        requestAnimationFrame(drawTrail);
    }

    trackingActive = true;
    prevScrollY = window.scrollY;
    prevScrollTime = performance.now();

    // Scroll tracking: depth + drunk signals + visual trails
    document.addEventListener('scroll', function() {
        const now = performance.now();
        const winH = window.innerHeight;
        const docH = document.documentElement.scrollHeight;
        scrollDepth = Math.min(100, Math.round((window.scrollY + winH) / docH * 100));

        const dy = window.scrollY - prevScrollY;
        const dt = now - prevScrollTime;

        if (dt > 0 && dt < 300) {
            const scrollSpeed = Math.abs(dy) / (dt / 1000);

            // Scroll jerk: change in scroll speed (acceleration)
            const jerk = Math.abs(scrollSpeed - prevScrollSpeed);
            scrollJerkSamples.push(jerk);
            if (scrollJerkSamples.length > 30) scrollJerkSamples.shift();

            // Scroll direction reversals
            const dir = dy > 0 ? 1 : dy < 0 ? -1 : 0;
            if (dir !== 0 && prevScrollDir !== 0 && dir !== prevScrollDir) {
                scrollReversals++;
            }
            if (dir !== 0) prevScrollDir = dir;

            prevScrollSpeed = scrollSpeed;

            // Add scroll trail points: horizontal band across viewport
            if (window._trailPoints && Math.abs(dy) > 2) {
                const intensity = Math.min(scrollSpeed / 3000, 1);
                const numPoints = Math.ceil(intensity * 8) + 1;
                for (let i = 0; i < numPoints; i++) {
                    const x = Math.random() * window.innerWidth;
                    // Scatter around the middle of the viewport, biased by scroll direction
                    const yCenter = winH / 2 + (dy > 0 ? winH * 0.2 : -winH * 0.2);
                    const y = yCenter + (Math.random() - 0.5) * winH * 0.4;
                    window._trailPoints.push({ x, y, t: now, spd: scrollSpeed, scroll: true });
                }
            }
        }

        prevScrollY = window.scrollY;
        prevScrollTime = now;
    });

    // Update stats
    const startTime = performance.now();
    function updateStats() {
        const elapsed = ((performance.now() - startTime) / 1000).toFixed(0);
        const distEl = document.getElementById('stat-distance');
        const speedEl = document.getElementById('stat-speed');
        const hesEl = document.getElementById('stat-hesitations');
        const scrollEl = document.getElementById('stat-scroll');
        const timeEl = document.getElementById('stat-time');
        const drunkEl = document.getElementById('stat-drunk');

        if (distEl) distEl.textContent = Math.round(mousePixels).toLocaleString() + ' px';
        if (speedEl && speedSamples.length > 0) {
            mouseSpeed = Math.round(speedSamples.reduce((a,b) => a+b, 0) / speedSamples.length);
            speedEl.textContent = mouseSpeed + ' px/s';
        }
        if (hesEl) hesEl.textContent = hesitations;
        if (scrollEl) scrollEl.textContent = scrollDepth + '%';
        if (timeEl) timeEl.textContent = elapsed + 's';

        // Update mobile gyroscope stats
        const tiltEl = document.getElementById('stat-tilt');
        const shakeEl = document.getElementById('stat-shake');
        const compassEl = document.getElementById('stat-compass');
        if (tiltEl && motionPermissionGranted && deviceTiltBeta !== null) {
            tiltEl.textContent = `${deviceTiltBeta.toFixed(1)}° × ${deviceTiltGamma.toFixed(1)}°`;
        }
        if (shakeEl && motionPermissionGranted && deviceShakeSamples.length > 0) {
            const avgShake = deviceShakeSamples.reduce((a,b) => a+b, 0) / deviceShakeSamples.length;
            shakeEl.textContent = avgShake.toFixed(1) + ' m/s²';
        }
        if (compassEl && motionPermissionGranted && deviceTiltAlpha !== null) {
            const heading = Math.round(deviceTiltAlpha);
            const dir = heading < 45 || heading >= 315 ? 'N' : heading < 135 ? 'E' : heading < 225 ? 'S' : 'W';
            compassEl.textContent = `${heading}° ${dir}`;
        }

        // Update drunk score + reactive page aesthetics
        if (drunkEl && (mousePixels > 200 || scrollJerkSamples.length > 3 || deviceTiltJerkSamples.length > 5)) {
            const score = calcDrunkScore();
            const info = getDrunkLabel(score);
            drunkEl.textContent = info.label + ` (${score}/100)`;
            drunkEl.style.color = info.color;
            D.drunkScore = score;

            const dn = score / 100;

            // Scanlines get choppier: thicker lines, faster animation
            document.documentElement.style.setProperty('--scanline-opacity', (0.15 + dn * 0.25).toFixed(2));
            document.documentElement.style.setProperty('--scanline-gap', (2 + dn * 3) + 'px');
            document.documentElement.style.setProperty('--scanline-speed', (8 - dn * 5) + 's');

            // Combine tilt + drunk wobble + blur
            const container = document.querySelector('.container');
            if (container) {
                const tx = (window._tiltX || 0).toFixed(2);
                const ty = (window._tiltY || 0).toFixed(2);
                const wobble = score > 30 ? (Math.sin(performance.now() / (2000 - dn * 800)) * dn * 2).toFixed(2) : 0;
                const blur = score > 30 ? (dn * 1.2).toFixed(1) : 0;
                container.style.transform = `perspective(1200px) rotateX(${tx}deg) rotateY(${ty}deg) rotate(${wobble}deg)`;
                container.style.filter = blur > 0 ? `blur(${blur}px)` : 'none';
            }
        }

        if (trackingActive) requestAnimationFrame(updateStats);
    }
    updateStats();
}
