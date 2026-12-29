// 音楽や声に合わせて動く数。初めは PC で鳴っている音。声や手拍子で動かすときだけ、マイクを 1 にする
void soundNumber(
  float mic,       // マイク 0..1 = 0：0 なら、PC で鳴っている音。1 なら、マイクの音。間にすると、両方を混ぜる
  float power,     // 効き 0..3 = 1：大きいほど、小さい音でもよく動く
  out float loud,  // 大きさ：音ぜんたいの大きさ
  out float low,   // 低い音：ドラムやベース。拍子に合わせたいときに使う
  out float high   // 高い音：シンバルや、声の「さ行」
) {
  // soundPc と soundMic は、大きさ・低い音・高い音の3つの数。どれも 0〜1
  float3 now = saturate(lerp(soundPc, soundMic, mic) * power);
  loud = now.x;
  low = now.y;
  high = now.z;
}
