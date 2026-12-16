// マウスの場所を、数にして伝える
void pointer(
  out float x,  // 横：左のはしで 0、右のはしで 1
  out float y   // 縦：下のはしで 0、上のはしで 1
) {
  x = mouse.x;
  y = mouse.y;
}
