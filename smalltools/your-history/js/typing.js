import { D, show } from './state.js';

// --- Typing Cadence ---
const LEFT_HAND_KEYS = new Set('qwertasdfgzxcvb`1234567'.split(''));
const RIGHT_HAND_KEYS = new Set('yuiophjklnm,./890-=[]\\;\''.split(''));

let keyDownTimes = {};    // key → timestamp of keydown
let dwellTimes = [];      // how long each key was held
let flightTimes = [];     // gap between consecutive keypresses
let leftHandTimes = [];   // flight times for left-hand keys
let rightHandTimes = [];  // flight times for right-hand keys
let lastKeyUpTime = 0;
let firstKeyTime = 0;
export let totalChars = 0;
let typingAnalyzed = false;
let allFlightTimesRaw = []; // for sparkline

export function setupTyping() {
    show('phase-typing');
    const input = document.getElementById('typing-input');
    const results = document.getElementById('typing-results');

    input.addEventListener('keydown', function(e) {
        if (e.key.length > 1 && e.key !== 'Backspace') return; // ignore modifier keys
        const now = performance.now();
        if (!firstKeyTime) firstKeyTime = now;
        keyDownTimes[e.key] = now;

        // Flight time from last keyup to this keydown
        if (lastKeyUpTime > 0) {
            const flight = now - lastKeyUpTime;
            if (flight > 0 && flight < 2000) { // ignore long pauses
                flightTimes.push(flight);
                allFlightTimesRaw.push(flight);

                // Categorize by hand
                const k = e.key.toLowerCase();
                if (LEFT_HAND_KEYS.has(k)) {
                    leftHandTimes.push(flight);
                } else if (RIGHT_HAND_KEYS.has(k)) {
                    rightHandTimes.push(flight);
                }
            }
        }
    });

    input.addEventListener('keyup', function(e) {
        if (e.key.length > 1 && e.key !== 'Backspace') return;
        const now = performance.now();
        lastKeyUpTime = now;

        // Dwell time
        if (keyDownTimes[e.key]) {
            const dwell = now - keyDownTimes[e.key];
            if (dwell > 0 && dwell < 1000) {
                dwellTimes.push(dwell);
            }
            delete keyDownTimes[e.key];
        }

        totalChars++;

        // Analyze after enough data
        if (totalChars >= 20 && !typingAnalyzed) {
            results.classList.remove('hidden');
        }
        if (totalChars >= 20) {
            analyzeTyping();
        }
    });
}

function analyzeTyping() {
    const now = performance.now();

    // WPM (assuming 5 chars per word)
    const elapsedMin = (now - firstKeyTime) / 60000;
    const wpm = elapsedMin > 0 ? Math.round((totalChars / 5) / elapsedMin) : 0;
    document.getElementById('type-wpm').textContent = wpm;

    // Average dwell
    const avgDwell = dwellTimes.length > 0
        ? Math.round(dwellTimes.reduce((a,b) => a+b, 0) / dwellTimes.length)
        : 0;
    document.getElementById('type-dwell').textContent = avgDwell + 'ms';

    // Average flight
    const avgFlight = flightTimes.length > 0
        ? Math.round(flightTimes.reduce((a,b) => a+b, 0) / flightTimes.length)
        : 0;
    document.getElementById('type-flight').textContent = avgFlight + 'ms';

    // Consistency (coefficient of variation of flight times)
    let consistency = '—';
    if (flightTimes.length > 5) {
        const mean = flightTimes.reduce((a,b) => a+b, 0) / flightTimes.length;
        const variance = flightTimes.reduce((a,b) => a + (b - mean) ** 2, 0) / flightTimes.length;
        const cv = Math.sqrt(variance) / mean;
        if (cv < 0.3) consistency = 'Very rhythmic';
        else if (cv < 0.5) consistency = 'Steady';
        else if (cv < 0.7) consistency = 'Irregular';
        else consistency = 'Chaotic';
        D.typingConsistency = cv;
    }
    document.getElementById('type-consistency').textContent = consistency;

    // Dominant hand guess
    let handGuess = 'Not enough data';
    let handExplanation = '';
    if (leftHandTimes.length >= 5 && rightHandTimes.length >= 5) {
        const avgLeft = leftHandTimes.reduce((a,b) => a+b, 0) / leftHandTimes.length;
        const avgRight = rightHandTimes.reduce((a,b) => a+b, 0) / rightHandTimes.length;
        const diff = Math.abs(avgLeft - avgRight);
        const threshold = Math.min(avgLeft, avgRight) * 0.12; // 12% difference

        if (diff < threshold) {
            handGuess = 'Ambidextrous (or touch typist)';
            handExplanation = `Left-hand keys avg ${Math.round(avgLeft)}ms, right-hand keys avg ${Math.round(avgRight)}ms — too close to call. You're either ambidextrous or a proper touch typist with balanced hand speed.`;
        } else if (avgLeft < avgRight) {
            handGuess = 'Probably left-handed';
            handExplanation = `Left-hand keys avg ${Math.round(avgLeft)}ms between presses, right-hand keys avg ${Math.round(avgRight)}ms. Your left hand is ${Math.round((1 - avgLeft/avgRight) * 100)}% faster — your dominant hand reaches keys more quickly.`;
        } else {
            handGuess = 'Probably right-handed';
            handExplanation = `Right-hand keys avg ${Math.round(avgRight)}ms between presses, left-hand keys avg ${Math.round(avgLeft)}ms. Your right hand is ${Math.round((1 - avgRight/avgLeft) * 100)}% faster — your dominant hand reaches keys more quickly.`;
        }
        D.dominantHand = handGuess;
    }
    document.getElementById('type-hand').textContent = handGuess;

    // Typing style
    let style = '—';
    if (wpm > 80) style = 'Touch typist';
    else if (wpm > 50) style = 'Competent typist';
    else if (wpm > 30) style = 'Casual typist';
    else if (wpm > 15) style = 'Hunt-and-peck';
    else style = 'Very deliberate';
    document.getElementById('type-style').textContent = style;

    // Explanation
    document.getElementById('type-explanation').innerHTML =
        (handExplanation ? handExplanation + '<br><br>' : '') +
        'Your keystroke timing is as unique as a fingerprint. Banks and security systems use <strong>keystroke dynamics</strong> to verify identity — even if someone has your password, they can\'t type it the way you do.';

    // Draw sparkline
    drawSparkline();
}

function drawSparkline() {
    const canvas = document.getElementById('type-sparkline');
    if (!canvas || allFlightTimesRaw.length < 3) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.offsetWidth * dpr;
    canvas.height = 60 * dpr;
    ctx.scale(dpr, dpr);
    const w = canvas.offsetWidth;
    const h = 60;

    ctx.clearRect(0, 0, w, h);

    const data = allFlightTimesRaw.slice(-80); // last 80 keystrokes
    const max = Math.max(...data, 300);
    const min = Math.min(...data, 0);
    const range = max - min || 1;
    const step = w / (data.length - 1);

    // Draw average line
    const avg = data.reduce((a,b) => a+b, 0) / data.length;
    const avgY = h - ((avg - min) / range) * (h - 10) - 5;
    ctx.strokeStyle = 'rgba(192, 51, 15, 0.3)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, avgY);
    ctx.lineTo(w, avgY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw line
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < data.length; i++) {
        const x = i * step;
        const y = h - ((data[i] - min) / range) * (h - 10) - 5;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Draw dots: color-code left vs right hand
    for (let i = 0; i < data.length; i++) {
        const x = i * step;
        const y = h - ((data[i] - min) / range) * (h - 10) - 5;
        ctx.fillStyle = data[i] > avg * 1.3 ? '#ff10f0' : data[i] < avg * 0.7 ? '#00e87b' : '#00f0ff';
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
    }
}
