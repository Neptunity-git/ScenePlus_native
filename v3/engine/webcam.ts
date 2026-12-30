// カメラを開いて、映ったものを1コマずつ渡す（ADR 0057）。使う人のコードの外（透明な画面とパネル）でだけ使う。保存も送信もしない。
import { DARK, Motion, type Seen } from "./camera";

/** 渡す絵の、長いほうの辺。大きいほど、1コマごとに渡す量が増える */
const LONG = 960;
/** 動きを調べる、小さな絵の大きさ */
const SMALL = [32, 18] as const;
/** 映り始めは、カメラが明るさを合わせている途中なので、この間（ミリ秒）は渡さない */
const SETTLE = 500;
/** 使わなくなってから、閉じるまで（ミリ秒）。続けて叩いたときに、開き直して待たせない */
const LINGER = 3000;
/** 開けなかったとき、次に試すまで（ミリ秒）。つなぎ直したり、ほかのアプリが使い終えたりしたら、映るように */
const RETRY = 3000;

export type Cam = { id: string; name: string };
type Listeners = {
  /** 1コマ。閉じたときは DARK。frame は、受け取った側のもの */
  onSeen: (s: Seen) => void;
  /** 開いた・閉じた */
  onStream?: (s: MediaStream | null) => void;
  /** 開けない理由。直ったら null */
  onTrouble?: (text: string | null) => void;
};

export class Webcam {
  /** 使いたいカメラ。null なら使わない。id が null なら、いつものカメラ */
  private wanted: { id: string | null } | null = null;
  private open: { id: string | null; stream: MediaStream; stop: () => void } | null = null;
  private opening = false;
  private closing: ReturnType<typeof setTimeout> | undefined;
  private failedAt = -RETRY;
  constructor(private to: Listeners) {}

  /** 使う。使っている間は、くり返し呼んでよい（開けなかったときに、試し直す） */
  want(id: string | null) {
    clearTimeout(this.closing);
    this.closing = undefined;
    if (this.wanted?.id !== id) this.failedAt = -RETRY;
    this.wanted = { id };
    if (this.open && this.open.id !== id) this.close();
    if (!this.open && !this.opening && performance.now() - this.failedAt >= RETRY) void this.start(id);
  }
  /** やめる。now なら、すぐに閉じる。違えば、少し待ってから閉じる */
  rest(now = false) {
    if (now) {
      clearTimeout(this.closing);
      this.closing = undefined;
      this.wanted = null;
      return this.close();
    }
    if (this.wanted && !this.closing) this.closing = setTimeout(() => this.rest(true), LINGER);
  }
  private close() {
    const { open } = this;
    if (!open) return;
    this.open = null;
    open.stop();
    for (const t of open.stream.getTracks()) t.stop();
    this.to.onStream?.(null);
    this.to.onSeen(DARK);
  }
  private async start(id: string | null) {
    this.opening = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(id !== null && { deviceId: { exact: id } }), width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } } });
      // 開くのを待っている間に、いらなくなったか、別のカメラに替わった
      if (this.wanted?.id !== id) {
        for (const t of stream.getTracks()) t.stop();
      } else {
        stream.getTracks()[0]!.addEventListener("ended", () => { if (this.open?.stream === stream) this.close(); }); // 抜けた
        this.open = { id, stream, stop: this.watch(stream) };
        this.to.onStream?.(stream);
        this.to.onTrouble?.(null);
      }
    } catch (e) {
      this.failedAt = performance.now();
      if (this.wanted?.id === id) this.to.onTrouble?.(whyNot(e, id !== null));
    }
    this.opening = false;
    if (this.wanted && !this.open && this.wanted.id !== id) void this.start(this.wanted.id);
  }
  /** 1コマごとに、小さくして渡す。戻り値を呼ぶと、やめる */
  private watch(stream: MediaStream): () => void {
    const video = document.createElement("video"), pen = new OffscreenCanvas(...SMALL).getContext("2d", { willReadFrequently: true })!, motion = new Motion(...SMALL), from = performance.now();
    let on = true, busy = false;
    video.muted = true;
    video.srcObject = stream;
    const look = () => {
      if (!on) return;
      video.requestVideoFrameCallback(look);
      const { videoWidth: w, videoHeight: h } = video;
      if (busy || !w || performance.now() - from < SETTLE) return;
      busy = true;
      pen.drawImage(video, 0, 0, ...SMALL);
      const move = motion.take(pen.getImageData(0, 0, ...SMALL).data), k = Math.min(LONG / Math.max(w, h), 1);
      createImageBitmap(video, { resizeWidth: Math.round(w * k), resizeHeight: Math.round(h * k), imageOrientation: "flipY" }).then((frame) => {
        if (on) this.to.onSeen({ t: "camera", live: true, frame, move });
        else frame.close();
      }, () => {}).finally(() => { busy = false; });
    };
    video.requestVideoFrameCallback(look);
    void video.play().catch(() => {});
    return () => {
      on = false;
      video.srcObject = null;
    };
  }
}
function whyNot(e: unknown, picked: boolean): string {
  const name = (e as Error)?.name;
  if (name === "NotAllowedError") return "カメラを使えません。Windows の「設定」→「プライバシーとセキュリティ」→「カメラ」で、デスクトップ アプリが使えるようにしてください";
  if (name === "NotFoundError" || name === "OverconstrainedError") return picked ? "選んだカメラが見つかりません。つなぐか、別のカメラを選んでください" : "カメラが見つかりません";
  if (name === "NotReadableError" || name === "AbortError") return "カメラを開けません。ほかのアプリが使っていたら、閉じてください";
  return `カメラを開けません（${String((e as Error)?.message ?? e)}）`;
}
/** つながっているカメラ。名前は、1回開いて許してからでないと分からない */
export async function cams(): Promise<Cam[]> {
  const all = await navigator.mediaDevices.enumerateDevices();
  return all.filter((d) => d.kind === "videoinput" && d.deviceId).map((d, i) => ({ id: d.deviceId, name: d.label || `カメラ ${i + 1}` }));
}
