import { D, hashCode } from './state.js';

export function collectCanvasFingerprint() {
    try {
        const c = document.getElementById('fp-canvas');
        const ctx = c.getContext('2d');
        ctx.textBaseline = 'top';
        ctx.font = '14px Arial';
        ctx.fillStyle = '#f60';
        ctx.fillRect(0, 0, 200, 50);
        ctx.fillStyle = '#069';
        ctx.fillText('tracking you right now', 2, 15);
        ctx.fillStyle = 'rgba(102,204,0,0.7)';
        ctx.fillText('tracking you right now', 4, 17);
        ctx.beginPath();
        ctx.arc(100, 25, 20, 0, Math.PI * 2);
        ctx.fillStyle = '#ff10f0';
        ctx.fill();
        const data = c.toDataURL();
        D.canvasHash = hashCode(data);
        return D.canvasHash;
    } catch(e) {
        return null;
    }
}

export async function collectWebGPUFingerprint() {
    try {
        if (!navigator.gpu) return null;

        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter) return { supported: true, adapter: null };

        const info = {};

        // Adapter info (vendor, architecture, device, description)
        if (adapter.info) {
            info.vendor = adapter.info.vendor || 'unknown';
            info.architecture = adapter.info.architecture || 'unknown';
            info.device = adapter.info.device || 'unknown';
            info.description = adapter.info.description || 'unknown';
        } else if (adapter.requestAdapterInfo) {
            const ai = await adapter.requestAdapterInfo();
            info.vendor = ai.vendor || 'unknown';
            info.architecture = ai.architecture || 'unknown';
            info.device = ai.device || 'unknown';
            info.description = ai.description || 'unknown';
        }

        // Limits: these vary per GPU and driver, creating a fingerprint
        info.maxTextureDimension2D = adapter.limits.maxTextureDimension2D;
        info.maxTextureArrayLayers = adapter.limits.maxTextureArrayLayers;
        info.maxBindGroups = adapter.limits.maxBindGroups;
        info.maxBufferSize = adapter.limits.maxBufferSize;
        info.maxComputeWorkgroupSizeX = adapter.limits.maxComputeWorkgroupSizeX;
        info.maxComputeWorkgroupSizeY = adapter.limits.maxComputeWorkgroupSizeY;
        info.maxComputeWorkgroupSizeZ = adapter.limits.maxComputeWorkgroupSizeZ;
        info.maxComputeInvocationsPerWorkgroup = adapter.limits.maxComputeInvocationsPerWorkgroup;
        info.maxStorageBufferBindingSize = adapter.limits.maxStorageBufferBindingSize;
        info.maxComputeWorkgroupStorageSize = adapter.limits.maxComputeWorkgroupStorageSize;

        // Features: which optional features the GPU supports
        info.features = Array.from(adapter.features).sort();

        // GPU timing fingerprint: run a tiny compute shader and measure execution time
        // Different GPUs execute at different speeds, creating a timing signature
        try {
            const device = await adapter.requestDevice();
            const module = device.createShaderModule({
                code: `
                            @group(0) @binding(0) var<storage, read_write> data: array<f32>;
                            @compute @workgroup_size(64)
                            fn main(@builtin(global_invocation_id) id: vec3u) {
                                let i = id.x;
                                if (i < arrayLength(&data)) {
                                    var v = data[i];
                                    for (var j = 0u; j < 100u; j = j + 1u) {
                                        v = sin(v) * cos(v) + f32(j) * 0.001;
                                    }
                                    data[i] = v;
                                }
                            }
                `
            });

            const bufferSize = 4096 * 4; // 4096 floats
            const gpuBuffer = device.createBuffer({
                size: bufferSize,
                usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
            });

            // Fill with data
            const inputData = new Float32Array(4096);
            for (let i = 0; i < 4096; i++) inputData[i] = Math.sin(i) * 100;
            device.queue.writeBuffer(gpuBuffer, 0, inputData);

            const pipeline = device.createComputePipeline({
                layout: 'auto',
                compute: { module, entryPoint: 'main' }
            });

            const bindGroup = device.createBindGroup({
                layout: pipeline.getBindGroupLayout(0),
                entries: [{ binding: 0, resource: { buffer: gpuBuffer } }]
            });

            // Time the execution
            const t0 = performance.now();
            const encoder = device.createCommandEncoder();
            const pass = encoder.beginComputePass();
            pass.setPipeline(pipeline);
            pass.setBindGroup(0, bindGroup);
            pass.dispatchWorkgroups(Math.ceil(4096 / 64));
            pass.end();

            // Read back to force synchronization
            const readBuffer = device.createBuffer({
                size: bufferSize,
                usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
            });
            encoder.copyBufferToBuffer(gpuBuffer, 0, readBuffer, 0, bufferSize);
            device.queue.submit([encoder.finish()]);

            await readBuffer.mapAsync(GPUMapMode.READ);
            const result = new Float32Array(readBuffer.getMappedRange().slice(0));
            readBuffer.unmap();
            const t1 = performance.now();

            info.computeTimeMs = Math.round((t1 - t0) * 100) / 100;
            // Hash a sample of the output: floating point differences reveal GPU precision
            info.computeHash = hashCode(Array.from(result.slice(0, 32)).map(v => v.toFixed(6)).join(','));

            device.destroy();
        } catch(e) {
            info.computeError = true;
        }

        // Generate overall fingerprint hash
        const fpStr = JSON.stringify(info);
        info.hash = hashCode(fpStr);

        D.webgpu = info;
        return info;
    } catch(e) {
        return null;
    }
}

export function collectFonts() {
    const testFonts = [
        'Arial', 'Arial Black', 'Comic Sans MS', 'Courier New', 'Georgia',
        'Impact', 'Lucida Console', 'Lucida Sans Unicode', 'Palatino Linotype',
        'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana', 'MS Gothic',
        'MS PGothic', 'MS UI Gothic', 'Meiryo', 'Yu Gothic', 'Segoe UI',
        'Calibri', 'Cambria', 'Consolas', 'Helvetica', 'Futura',
        'Optima', 'Gill Sans', 'Menlo', 'Monaco', 'Fira Code', 'Roboto'
    ];
    const baseFonts = ['monospace', 'sans-serif', 'serif'];
    const testString = 'mmmmmmmmmmlli';
    const testSize = '72px';
    const span = document.createElement('span');
    span.style.position = 'absolute';
    span.style.left = '-9999px';
    span.style.fontSize = testSize;
    span.style.lineHeight = 'normal';
    span.textContent = testString;
    document.body.appendChild(span);

    const baseWidths = {};
    for (const base of baseFonts) {
        span.style.fontFamily = base;
        baseWidths[base] = span.offsetWidth;
    }

    let detected = 0;
    for (const font of testFonts) {
        let found = false;
        for (const base of baseFonts) {
            span.style.fontFamily = `'${font}', ${base}`;
            if (span.offsetWidth !== baseWidths[base]) {
                found = true;
                break;
            }
        }
        if (found) detected++;
    }

    document.body.removeChild(span);
    D.fontsDetected = detected;
    return detected;
}
