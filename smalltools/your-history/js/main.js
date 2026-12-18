import { D, show, sleep } from './state.js';
import { runScan } from './scan.js';
import { setupTracking } from './tracking.js';
import { setupTyping, totalChars } from './typing.js';
import { generateAssumptions } from './assumptions.js';
import { setupHeatmapTracking, setupScrollTimeline, showHeatmapTerrain } from './timeline.js';

// --- The Point ---
function showThePoint() {
    show('phase-point');
    document.getElementById('scan-time').textContent = D.scanDuration + ' seconds';
}

// --- Run everything ---
async function main() {
    setupHeatmapTracking();
    setupScrollTimeline();
    showHeatmapTerrain();
    await runScan();
    setupTracking();

    // Let tracking run to gather behavioral data
    await sleep(4000);

    // Show typing section
    setupTyping();

    // Wait for user to type enough, or timeout after 30s
    await new Promise(resolve => {
        let resolved = false;
        const checkInterval = setInterval(() => {
            if (totalChars >= 25 && !resolved) {
                resolved = true;
                clearInterval(checkInterval);
                // Give a moment to show final analysis
                setTimeout(resolve, 2000);
            }
        }, 500);
        // Timeout: move on after 30s even if they haven't typed
        setTimeout(() => {
            if (!resolved) {
                resolved = true;
                clearInterval(checkInterval);
                resolve();
            }
        }, 30000);
    });

    await generateAssumptions();

    await sleep(1500);
    showThePoint();
}

main();
