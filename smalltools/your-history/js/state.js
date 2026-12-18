// --- Data store ---
export const D = {};
export const scanStart = performance.now();

// --- Utility ---
export function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

export function hashCode(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + c;
        hash |= 0;
    }
    return Math.abs(hash).toString(16);
}

export function show(id) {
    document.getElementById(id).classList.remove('hidden');
}
