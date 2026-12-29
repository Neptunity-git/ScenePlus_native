// ───── 音の見本。ブラウザのページは、PC で鳴っている音を聞けないので、1秒に2回の拍子で動かす ─────
const 小数 = (v) => v - Math.floor(v);
const 音 = (time) => {   // どれも 0〜1。loud：大きさ、low：低い音、high：高い音
  const low = Math.exp(-小数(time * 2) * 6), high = 0.8 * Math.exp(-小数(time * 2 + 0.5) * 9);
  return { loud: 0.25 + 0.75 * Math.max(low, high * 0.6), low, high };
};
