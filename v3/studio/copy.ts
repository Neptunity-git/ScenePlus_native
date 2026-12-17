/** 文字をコピーする。できたかを返す。host：開いている画面（ダイアログの外の欄は、選べないため） */
export async function copyText(text: string, host: HTMLElement = document.body): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const t = document.createElement("textarea"), before = document.activeElement as HTMLElement | null;
    t.value = text;
    host.append(t);
    t.select();
    const ok = document.execCommand("copy");
    t.remove();
    before?.focus();
    return ok;
  }
}
