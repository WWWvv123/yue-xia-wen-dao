// 旧版（#10）基于 canvas multiply / destination-in 的合成，仅供 test_mobile_chibi.mjs 对照新的纯 JS 合成。
const legacy = (A) => {
  const L = Object.create(A);
  // 灰度发片 × 色相：multiply 后用原图 alpha 裁回（保持描边、暗部块、高光块）
  L.tint = function (img, hex) {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d');
    x.drawImage(img, 0, 0); x.globalCompositeOperation = 'multiply';
    const k = 255 / this.d.tintBaseGray, n = parseInt(hex.slice(1), 16);
    const ch = (v) => Math.min(255, Math.round(v * k));
    x.fillStyle = `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`; x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-over';
    return c;
  }
  // 银发梢：把发片下端（下巴线以下）换成发梢色，上缘渐变过渡；只作用在发片上，不改发型
  L.tipped = function (img, hex, tipsHex, fromY, fade, rows) {
    const base = this.tint(img, hex); if (!tipsHex) return base;
    const m = document.createElement('canvas'); m.width = img.width; m.height = img.height; const x = m.getContext('2d'), fh = img.height / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = r * fh + fromY, g = x.createLinearGradient(0, y0, 0, y0 + fade); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
      x.fillStyle = g; x.fillRect(0, y0, img.width, fade); x.fillStyle = '#000'; x.fillRect(0, y0 + fade, img.width, fh - fromY - fade);
    }
    const t = this.tint(img, tipsHex), tx = t.getContext('2d'); tx.globalCompositeOperation = 'destination-in'; tx.drawImage(m, 0, 0); tx.globalCompositeOperation = 'source-over';
    base.getContext('2d').drawImage(t, 0, 0); return base;
  }
  L._compose = function (baseFiles, kind, style, color, tips, mood) {
    const st = this.style(style || this.state.hairStyle), hex = this.color(color || this.state.hairColor).hex;
    const tp = tips === undefined ? this.state.hairTips : tips, tipsHex = tp ? this.tipsOpt(tp).hex : null, tf = this.d.tipsFade;
    const fromY = kind === 'chibi' ? tf.chibiFromY : tf.bustFromY, fade = kind === 'chibi' ? tf.chibiFade : tf.bustFade, rows = kind === 'chibi' ? this.d.chibiBase.rows.length : 1;
    const bodyFile = (mood && baseFiles.bodyMoods && baseFiles.bodyMoods[mood]) || baseFiles.body;
    const body = this.imgs[bodyFile], c = document.createElement('canvas'); c.width = body.width; c.height = body.height;
    const x = c.getContext('2d');
    x.drawImage(this.tipped(this.imgs[st[kind].back], hex, tipsHex, fromY, fade, rows), 0, 0);    // 后发：身体后面
    x.drawImage(body, 0, 0);                                                                       // 身体 + 衣服 + 脸（mood 换表情）
    x.drawImage(this.tipped(this.imgs[st[kind].front], hex, tipsHex, fromY, fade, rows), 0, 0);   // 前发：脸上面
    x.drawImage(this.imgs[baseFiles.acc], 0, 0);                                                   // 常驻配饰：粉花、耳坠
    return c;
  }
  L.chibiSheet = function (style, color, tips) { return this._compose(this.d.chibiBase, 'chibi', style, color, tips); };
  L.bustCanvas = function (style, color, tips, mood) { return this._compose(this.d.bustBase, 'bust', style, color, tips, mood); };
  return L;
};
