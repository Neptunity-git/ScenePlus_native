// 自分の鍵がまだ入っていないときに、ページの上で知らせる
{
  const codes = [...document.scripts].filter((s) => s.id !== "sceneplus" && s !== document.currentScript).map((s) => s.textContent).join();
  const names = [...new Set([...codes.matchAll(/KEY_MARK([\p{ID_Continue}$ -]+)/gu)].map((m) => m[1]))];
  if (names.length) {
    const p = document.createElement("p");
    p.id = "needkey";
    p.style.cssText = "position: fixed; left: 0; right: 0; top: 0; margin: 0; padding: 12px 20px; background: #332b00; color: #ffee66; line-height: 1.7";
    p.textContent = "このエフェクトを全部動かすには、あなたの鍵（API キー）が要ります：" + names.join("、") + "。このファイルをメモ帳で開き、「KEY_MARK" + names[0] + "」を、サービスからもらった自分の鍵に書き換えて保存してください。鍵を入れたファイルは、人に渡さないでください。";
    document.body.append(p);
  }
}
