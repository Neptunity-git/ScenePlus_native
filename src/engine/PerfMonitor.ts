/**
 * Performance measurement, renderer side (backlog P1, docs/decisions/0005-perf-measurement.md).
 * Does nothing unless the app was started with `--perf`.
 *
 * Times use performance.timeOrigin + performance.now() so they can be compared with t0 from the main process.
 * "Drawn" means the draw call was issued; the pixels reach the screen one vsync + compositing later.
 */

const REPORT_INTERVAL_MS = 5000;
const STALE_MARK_MS = 5000;
const MAX_SUMMARY_SAMPLES = 2000;

interface KeyTiming {
    keycode: number;
    t0: number; // main: hook callback
    t1: number; // renderer: key event handled
}

interface DrawMark extends KeyTiming {
    t2: number; // player.play() returned
    type: string;
    effectId: string;
}

interface LatencySample {
    key: number;
    type: string;
    effectId: string;
    ipcMs: number;   // t1 - t0
    playMs: number;  // t2 - t1
    drawMs: number;  // t3 - t2
    totalMs: number; // t3 - t0
}

function now(): number {
    return performance.timeOrigin + performance.now();
}

function round(n: number): number {
    return Math.round(n * 100) / 100;
}

/** Nearest-rank percentile (p in 0..1) of an unsorted list; 0 when empty. */
export function percentile(values: number[], p: number): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
    return sorted[idx];
}

function pushCapped(list: number[], value: number): void {
    list.push(value);
    if (list.length > MAX_SUMMARY_SAMPLES) list.shift();
}

export class PerfMonitor {
    public enabled = false;
    public filePath = '';

    private pendingT0 = new Map<number, number>();
    private marks = new Map<object, DrawMark>();

    // Current report window
    private windowStart = 0;
    private frameDts: number[] = [];
    private workTimes: number[] = [];
    private idleFrames = 0;
    private maxActive = 0;
    private latencies: LatencySample[] = [];
    private undrawn = 0;

    // Since start (for the one-line summary)
    private totalFrames = 0;
    private totalFrameMs = 0;
    private worstDt = 0;
    private totalLongFrames = 0;
    private allTotals: number[] = [];

    public async init(): Promise<{ enabled: boolean; file: string }> {
        try {
            const info = await window.api.perfIsEnabled();
            this.enabled = info.enabled;
            this.filePath = info.file;
        } catch {
            this.enabled = false;
        }
        if (this.enabled) {
            window.api.onPerfKeyDown((data) => this.pendingT0.set(data.keycode, data.t0));
            this.windowStart = performance.now();
            setInterval(() => this.flush(), REPORT_INTERVAL_MS);
        }
        return { enabled: this.enabled, file: this.filePath };
    }

    /** Call when a keydown from the main process is handled. Consumes t0 for that key. */
    public takeKeyTiming(keycode: number): KeyTiming | null {
        if (!this.enabled) return null;
        const t0 = this.pendingT0.get(keycode);
        if (t0 === undefined) return null;
        this.pendingT0.delete(keycode);
        return { keycode, t0, t1: now() };
    }

    /** Call right after player.play() returned an instance. Sound is never drawn, so it is skipped. */
    public markPlayed(instance: object, timing: KeyTiming, type: string, effectId: string): void {
        if (type !== 'image' && type !== 'video' && type !== 'code') return;
        this.marks.set(instance, { ...timing, t2: now(), type, effectId });
    }

    /** Call right after an instance was drawn in the render loop. Records the first draw only. */
    public markDrawn(instance: object): void {
        const mark = this.marks.get(instance);
        if (!mark) return;
        this.marks.delete(instance);
        const t3 = now();
        const sample: LatencySample = {
            key: mark.keycode,
            type: mark.type,
            effectId: mark.effectId,
            ipcMs: round(mark.t1 - mark.t0),
            playMs: round(mark.t2 - mark.t1),
            drawMs: round(t3 - mark.t2),
            totalMs: round(t3 - mark.t0),
        };
        this.latencies.push(sample);
        pushCapped(this.allTotals, sample.totalMs);
    }

    /** Call once per animation frame. dt is the rAF interval (0 on the first frame), workMs the loop's own time. */
    public frame(dt: number, workMs: number, active: number): void {
        if (dt > 0) {
            this.frameDts.push(dt);
            this.totalFrames++;
            this.totalFrameMs += dt;
            if (dt > this.worstDt) this.worstDt = dt;
        }
        this.workTimes.push(workMs);
        if (active === 0) this.idleFrames++;
        if (active > this.maxActive) this.maxActive = active;
    }

    /** One line for the settings log: totals since start. */
    public summaryLine(): string {
        if (!this.enabled) return '';
        const fps = this.totalFrameMs > 0 ? (this.totalFrames * 1000) / this.totalFrameMs : 0;
        const latency = this.allTotals.length > 0
            ? `key→draw median ${percentile(this.allTotals, 0.5).toFixed(1)}ms / p95 ${percentile(this.allTotals, 0.95).toFixed(1)}ms (n=${this.allTotals.length})`
            : 'key→draw: no samples yet';
        return `[PERF] FPS ${fps.toFixed(1)} / worst frame ${this.worstDt.toFixed(1)}ms / long frames ${this.totalLongFrames} / ${latency}`;
    }

    private flush(): void {
        const elapsed = performance.now() - this.windowStart;
        this.windowStart = performance.now();

        // Drop marks that were never drawn (stopped before the first frame, or never loaded)
        const cutoff = now() - STALE_MARK_MS;
        for (const [instance, mark] of this.marks) {
            if (mark.t2 < cutoff) {
                this.marks.delete(instance);
                this.undrawn++;
            }
        }

        const dts = this.frameDts;
        const median = percentile(dts, 0.5);
        // A frame counts as long when it took over 1.5x the typical interval (i.e. at least one vsync was missed)
        const longFrames = median > 0 ? dts.filter(d => d > median * 1.5).length : 0;
        this.totalLongFrames += longFrames;
        const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

        window.api.perfReport({
            windowMs: round(elapsed),
            frames: dts.length,
            fps: elapsed > 0 ? round((dts.length * 1000) / elapsed) : 0,
            frameMs: {
                avg: dts.length ? round(sum(dts) / dts.length) : 0,
                median: round(median),
                p95: round(percentile(dts, 0.95)),
                max: round(dts.length ? Math.max(...dts) : 0),
            },
            longFrames,
            workMs: {
                avg: this.workTimes.length ? round(sum(this.workTimes) / this.workTimes.length) : 0,
                p95: round(percentile(this.workTimes, 0.95)),
                max: round(this.workTimes.length ? Math.max(...this.workTimes) : 0),
            },
            idleFrames: this.idleFrames,
            maxActive: this.maxActive,
            latencies: this.latencies,
            undrawn: this.undrawn,
            canvas: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
        });

        this.frameDts = [];
        this.workTimes = [];
        this.idleFrames = 0;
        this.maxActive = 0;
        this.latencies = [];
        this.undrawn = 0;
    }
}

export const perfMonitor = new PerfMonitor();
