// エフェクトの一覧の、フォルダとさがし方（ADR 0027）。どれも、元のものは書き換えず、新しいものを返す。
import { useCallback, useRef, useState } from "react";
import type { Effect } from "../../engine/effect";
import type { Backend, Folder, Folders } from "../backend";
import { freeName, newId } from "../common/effects";

const each = (f: Folders, change: (x: Folder) => Folder): Folders => ({ ...f, list: f.list.map(change) });
/** 入っているフォルダ。1つのエフェクトが入るのは、1つのフォルダだけ */
export const folderOf = (f: Folders, effect: string) => f.list.find((x) => x.effects.includes(effect));
/** フォルダに移す。to が null か、もう無いフォルダなら、どこにも入っていないことにする */
export function moveTo(f: Folders, effect: string, to: string | null): Folders {
  if ((folderOf(f, effect)?.id ?? null) === to) return f;
  return each(f, (x) => (x.id === to ? { ...x, effects: [...x.effects, effect] } : x.effects.includes(effect) ? { ...x, effects: x.effects.filter((e) => e !== effect) } : x));
}
const names = (f: Folders, but?: string) => f.list.filter((x) => x.id !== but).map((x) => x.name);
export const newFolder = (f: Folders): Folder => ({ id: newId(), name: freeName("フォルダ", names(f)), effects: [] });
export const renameFolder = (f: Folders, id: string, name: string) => each(f, (x) => (x.id === id ? { ...x, name: freeName(name, names(f, id)) } : x));
/** 消す。中のエフェクトは消えない */
export const dropFolder = (f: Folders, id: string): Folders => ({ ...f, list: f.list.filter((x) => x.id !== id) });
/** 足す。消したものを戻すときは、at に前の場所を渡す。その間にほかのフォルダへ移したものは、移した先に残す */
export function putFolder(f: Folders, folder: Folder, at = f.list.length): Folders {
  const list = [...f.list];
  list.splice(at, 0, { ...folder, effects: folder.effects.filter((e) => !folderOf(f, e)) });
  return { ...f, list };
}

/** 並べ替える。at：動かしたあと、左から何番目か */
export function placeFolder(f: Folders, id: string, at: number): Folders {
  const from = f.list.findIndex((x) => x.id === id);
  if (from < 0 || from === at) return f;
  const list = [...f.list];
  list.splice(at, 0, ...list.splice(from, 1));
  return { ...f, list };
}

/** 開いていたフォルダは、次に開いたときのために、この PC の画面の側に残す（枠の並べ方と同じ。Workspace.tsx） */
const OPEN = "sceneplus.folder";
export const lastFolder = (f: Folders): string | null => { try { const id = localStorage.getItem(OPEN); return f.list.some((x) => x.id === id) ? id : null; } catch { return null; } };
export const keepFolder = (id: string | null) => { try { if (id) localStorage.setItem(OPEN, id); else localStorage.removeItem(OPEN); } catch { /* 残せなくても、次は「全部」から始まるだけ */ } };

/** さがす言葉に合うか。名前かフォルダの名前で合えば ""、中の箱で合えば箱の名前、合わなければ null */
export function found(e: Effect, query: string, folder = ""): string | null {
  const q = query.trim().toLowerCase(), has = (s: string) => s.toLowerCase().includes(q);
  if (has(e.name) || has(folder)) return "";
  return e.nodes.find((n) => n.kind !== "screen" && has(n.name))?.name ?? null;
}

export function useFolders(backend: Backend, first: Folders, onFail: (why: string) => void) {
  const [all, setAll] = useState(first), latest = useRef(first), told = useRef(onFail);
  told.current = onFail;
  const change = useCallback((f: (now: Folders) => Folders) => {
    const next = f(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setAll(next);
    backend.setFolders(next).catch((e: Error) => told.current(`保存できませんでした：${e.message}`));
  }, [backend]);
  return { all, change };
}
