// 叩くとはねて、ゆれながら行き先に落ち着く数。ゆれている途中で叩くと、勢いが足される
let x = null, speed = 0, last = 0; // いまの場所と速さを、次のコマまで覚えている
function draw(
  dt, keyCount,
  goal,   // 行き先 0..1 = 0.5：落ち着く所。数をつなぐと、ゆれながら追いかける
  kick,   // 叩く強さ 0..1 = 0.4：叩いたときに、どれだけはねるか。0 なら、行き先が動いたときだけゆれる
  quick,  // ゆれの細かさ 0.5..6 = 2：1秒に、およそ何回ゆれるか
  stop    // 止まる早さ 0.5..12 = 3：大きいほど、すぐに止まる
) {
  if (x === null) x = goal;
  const pull = quick * Math.PI * 2;
  speed += (keyCount - last) * kick * pull;
  last = keyCount;
  // 1コマを8つに分けて、少しずつ進める。一度に進めると、ゆれが大きくなりすぎることがある
  for (let i = 0; i < 8; i++) {
    speed += (goal - x) * pull * pull * (dt / 8);
    speed *= Math.exp(-stop * 2 * (dt / 8));
    x += speed * (dt / 8);
  }
  return {
    place: Math.min(Math.max(x, 0), 1),             // 場所：行き先のまわりをゆれる。大きさや高さにつなぐ
    force: Math.min(Math.abs(speed) / pull * 2, 1)  // 勢い：速く動いているほど 1 に近い。光やゆがみの強さにつなぐ
  };
}
