import { app, screen } from 'electron';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/**
 * Performance measurement, main-process side (backlog P1, docs/decisions/0005-perf-measurement.md).
 * Active only when the app is started with `--perf`. Writes JSON Lines to <userData>/perf/.
 */
const SAMPLE_INTERVAL_MS = 5000;
const MAX_RENDERER_RECORD_CHARS = 64 * 1024;

function round(n: number, digits = 2): number {
    const f = 10 ** digits;
    return Math.round(n * f) / f;
}

function fileStamp(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export class PerfRecorder {
    public readonly enabled = process.argv.includes('--perf');
    public filePath = '';
    private stream: fs.WriteStream | null = null;
    private timer: NodeJS.Timeout | null = null;
    private mouseMoveSent = 0;
    private lastSampleAt = 0;

    /** Wall-clock milliseconds with sub-millisecond precision; comparable between main and renderer. */
    public static now(): number {
        return performance.timeOrigin + performance.now();
    }

    /** Call after app is ready. */
    public start(): void {
        if (!this.enabled || this.stream) return;
        try {
            const dir = path.join(app.getPath('userData'), 'perf');
            fs.mkdirSync(dir, { recursive: true });
            this.filePath = path.join(dir, `perf-${fileStamp(new Date())}.jsonl`);
            this.stream = fs.createWriteStream(this.filePath, { flags: 'a' });
            this.stream.on('error', (err) => console.error('[PERF] write error', err));
        } catch (err) {
            console.error('[PERF] could not open log file', err);
            return;
        }

        const cpus = os.cpus();
        this.write('session', {
            appVersion: app.getVersion(),
            packaged: app.isPackaged,
            electron: process.versions.electron,
            chrome: process.versions.chrome,
            os: `${os.platform()} ${os.release()}`,
            cpu: cpus[0]?.model,
            cpuCount: cpus.length,
            totalMemMB: Math.round(os.totalmem() / 1048576),
            displays: screen.getAllDisplays().map(d => ({
                width: d.size.width,
                height: d.size.height,
                scale: d.scaleFactor,
                hz: d.displayFrequency,
            })),
        });
        console.log(`[PERF] recording to ${this.filePath}`);

        this.lastSampleAt = Date.now();
        this.timer = setInterval(() => this.writeMainSample(), SAMPLE_INTERVAL_MS);
    }

    public stop(): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        if (this.stream) {
            this.writeMainSample();
            this.stream.end();
            this.stream = null;
        }
    }

    public countMouseMove(): void {
        this.mouseMoveSent++;
    }

    public recordCapture(data: Record<string, unknown>): void {
        this.write('capture', data);
    }

    public recordImport(data: Record<string, unknown>): void {
        this.write('import', data);
    }

    /** Data from the renderer. window.api is visible to effect code, so validate and cap the size. */
    public recordFromRenderer(data: unknown): void {
        if (!this.stream || typeof data !== 'object' || data === null || Array.isArray(data)) return;
        let json: string;
        try {
            json = JSON.stringify(data);
        } catch {
            return;
        }
        if (json.length > MAX_RENDERER_RECORD_CHARS) return;
        this.write('renderer', JSON.parse(json));
    }

    private writeMainSample(): void {
        const now = Date.now();
        const seconds = Math.max((now - this.lastSampleAt) / 1000, 0.001);
        this.lastSampleAt = now;

        const processes = app.getAppMetrics().map(m => ({
            type: m.type,
            name: m.name,
            workingSetMB: round(m.memory.workingSetSize / 1024, 1),
            privateMB: m.memory.privateBytes !== undefined ? round(m.memory.privateBytes / 1024, 1) : undefined,
            cpuPercent: round(m.cpu.percentCPUUsage, 1),
        }));
        const totalWorkingSetMB = round(processes.reduce((sum, p) => sum + p.workingSetMB, 0), 1);

        this.write('main', {
            mouseMoveSentPerSec: round(this.mouseMoveSent / seconds, 1),
            totalWorkingSetMB,
            processes,
        });
        this.mouseMoveSent = 0;
    }

    private write(kind: string, data: Record<string, unknown>): void {
        if (!this.stream) return;
        const t = new Date().toISOString();
        // Keep t/kind first in the output, and never let data overwrite them.
        const record: Record<string, unknown> = { t, kind, ...data };
        record.t = t;
        record.kind = kind;
        this.stream.write(JSON.stringify(record) + '\n');
    }
}

export const perf = new PerfRecorder();
