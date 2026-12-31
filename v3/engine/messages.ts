// 外の画面（透明な画面・パネル）と、箱専用の小窓と、その中の Worker のやりとり
import type { Seen } from "./camera";
import type { Desktop } from "./desktop";
import type { Effect } from "./effect";
import type { FilmPart } from "./film";
import type { Graph } from "./graph";
import type { Mended, Trouble } from "./shader";
import type { Sound } from "./sound";
import type { Hand } from "./touch";
import type { Rect } from "./windows";

/** 画面の中の場所。左上が 0,0、右下が 1,1 */
export type At = [x: number, y: number];
/** マウスが動いた・押した・回した。wheel は、前の知らせから回した目盛り */
export type Moved = { t: "mouse" } & Hand;
export type ShotSize = { at: number; width: number; height: number };

/** 作っている途中のものを、箱ごとの小さな絵にする係（lab）へ */
export type ToLab =
  | { t: "open"; effect: Effect }
  | { t: "press"; key: string; mouse: At }
  | { t: "release"; key: string }
  | Moved
  | SoundHeard
  | Seen
  /** 道具箱の絵を作る。node は、見せる箱 */
  | { t: "tiles"; list: Tile[] }
  /** マウスを乗せている間だけ、道具箱の絵を動かす */
  | { t: "hover"; tile: Tile | null };
/** shot：素材を見せるとき。叩いてから何秒の絵にするか。無ければ、決まった間隔で叩き続けている途中の絵 */
export type Tile = { key: string; graph: Graph; node: number; shot?: number };
export type FromLab =
  | { t: "face"; id: number; face: ImageBitmap }
  | { t: "tile"; key: string; face: ImageBitmap }
  /** うまく動かないところの、全部 */
  | { t: "troubles"; all: Trouble[] };

/** 開いているウィンドウの場所が変わった */
export type WindowsMoved = { t: "windows"; rects: Rect[] };
/** 鳴っている音が変わった。null なら、本物は聞かずに、見本の拍子で動かす */
export type SoundHeard = { t: "sound"; sound: Sound | null };

/** Worker へ */
export type ToWorker =
  | { t: "start"; effect: Effect; canvas: OffscreenCanvas }
  | { t: "shot"; effect: Effect; size: ShotSize }
  /** 連番画像を作る。1コマずつ返すので、受け取ったら more で次を頼む */
  | { t: "film"; effect: Effect }
  | { t: "more" }
  /** HLSL の箱のコードを、直さなくても動く書き方にする */
  | { t: "mend"; codes: string[] }
  | { t: "lab"; m: ToLab }
  | { t: "size"; width: number; height: number }
  | { t: "tune"; effect: Effect }
  | { t: "press"; mouse: At; /** 叩いたキーの場所 */ place: At; /** キーが押された時刻（1970年からのミリ秒）。速さを測るときだけ使う */ at: number }
  | { t: "release" }
  | Moved
  | WindowsMoved
  | SoundHeard
  | Seen
  | Desktop
  | { t: "hurry" }
  | { t: "stop" }
  | { t: "ping" };
/** 1回の出番の、描いた面の大きさと速さ。late は、キーが押されてから描き終えるまで。old は、画面の絵が、画面に出てから、描くのに使うまで（使うエフェクトだけ） */
export type Stat = { width: number; height: number; frames: number; seconds: number; longFrames: number; late: number[]; old: number[] };
/** Worker から */
export type FromWorker =
  | { t: "off"; stat: Stat }
  | { t: "problem"; line: number; text: string }
  | { t: "shot"; png: ArrayBuffer }
  | { t: "mended"; list: Mended[] }
  | { t: "film"; part: FilmPart }
  | { t: "lab"; m: FromLab }
  /** 画面の絵を受け取った。次を渡してよい。data は、使い終えた入れ物 */
  | { t: "took"; data: ArrayBuffer | null }
  | { t: "pong" };

/** 小窓へ */
export type ToBoxes =
  | { t: "load"; effect: Effect }
  | { t: "unload"; id: string }
  | { t: "tune"; effect: Effect }
  | { t: "shot"; n: number; effect: Effect; size: ShotSize }
  | { t: "mend"; n: number; codes: string[] }
  | { t: "film"; n: number; effect: Effect }
  /** 次のコマを頼む */
  | { t: "more"; n: number }
  /** やめる */
  | { t: "unfilm"; n: number }
  | { t: "lab"; m: ToLab | { t: "close" } }
  | Moved
  | WindowsMoved
  | SoundHeard
  /** カメラの絵。使うものにだけ配る。作っている途中のものの係（lab）にも、ここから配る */
  | Seen
  /** ここからは、本物の画面の絵を使う。透明な画面だけが頼む。頼まなければ、見本の画面で動かす。絵は、本体から小窓へ直に届く */
  | { t: "real" }
  | { t: "press"; id: string; mouse: At; place: At; at: number }
  | { t: "release" | "hurry" | "stop"; id: string };
/** 小窓から */
export type FromBoxes =
  | { t: "ready" }
  | { t: "off"; id: string; stat?: Stat }
  | { t: "problem"; id: string; line: number; text: string }
  | { t: "lab"; m: FromLab }
  | { t: "shot"; n: number; png: ArrayBuffer | null }
  | { t: "mended"; n: number; list: Mended[] }
  | { t: "film"; n: number; part: FilmPart | { is: "fail"; text: string } };
