// 外观（发型 + 发色）：数据在 data/hair.json，选择存 localStorage（key 与衣橱共享：yxwd.appearance）。
// 后发/前发是两张灰度发片：后发画在身体后面、前发画在脸上面；运行时「灰度×色相」染色。
// 地图小人（Phaser 纹理）与对话半身像（canvas）都由这里合成，所以换发型两边同步。
const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('load ' + u)); i.src = u; });

export class Appearance {
  constructor(data, base, imgs) { this.d = data; this.base = base; this.imgs = imgs; this.listeners = []; this.state = this._read(); }
  static async load(base = 'assets/', url = '../data/hair.json') {
    const d = await fetch(url).then((r) => r.json());
    const files = new Set([d.chibiBase.body, d.chibiBase.acc, d.bustBase.body, d.bustBase.acc]);
    for (const s of d.styles) for (const k of ['chibi', 'bust']) { files.add(s[k].back); files.add(s[k].front); }
    const imgs = {};
    await Promise.all([...files].map(async (f) => { imgs[f] = await loadImg(base + f); }));
    return new Appearance(d, base, imgs);
  }
  _read() {
    const def = { hairStyle: this.d.default.hairStyle, hairColor: this.d.default.hairColor };
    try {
      const s = JSON.parse(localStorage.getItem(this.d.storageKey) || 'null');
      if (s && this.style(s.hairStyle)) def.hairStyle = s.hairStyle;
      if (s && this.color(s.hairColor)) def.hairColor = s.hairColor;
    } catch {}
    return def;
  }
  style(id) { return this.d.styles.find((s) => s.id === id); }
  color(id) { return this.d.colors.find((c) => c.id === id); }
  get styles() { return this.d.styles; }
  get colors() { return this.d.colors; }
  onChange(fn) { this.listeners.push(fn); }
  set(p) {
    if (p.hairStyle && this.style(p.hairStyle)) this.state.hairStyle = p.hairStyle;
    if (p.hairColor && this.color(p.hairColor)) this.state.hairColor = p.hairColor;
    try { localStorage.setItem(this.d.storageKey, JSON.stringify({ v: 1, ...this.state })); } catch {}
    this.listeners.forEach((f) => f(this));
  }
  // 灰度发片 × 色相：multiply 后用原图 alpha 裁回（保持描边、暗部块、高光块）
  tint(img, hex) {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d');
    x.drawImage(img, 0, 0); x.globalCompositeOperation = 'multiply';
    const k = 255 / this.d.tintBaseGray, n = parseInt(hex.slice(1), 16);
    const ch = (v) => Math.min(255, Math.round(v * k));
    x.fillStyle = `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`; x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0);
    return c;
  }
  _compose(baseFiles, kind, style, color) {
    const st = this.style(style || this.state.hairStyle), hex = this.color(color || this.state.hairColor).hex;
    const body = this.imgs[baseFiles.body], c = document.createElement('canvas'); c.width = body.width; c.height = body.height;
    const x = c.getContext('2d');
    x.drawImage(this.tint(this.imgs[st[kind].back], hex), 0, 0);        // 后发：身体后面
    x.drawImage(body, 0, 0);                                            // 身体 + 衣服 + 脸
    x.drawImage(this.tint(this.imgs[st[kind].front], hex), 0, 0);       // 前发：脸上面
    x.drawImage(this.imgs[baseFiles.acc], 0, 0);                        // 常驻配饰：粉花、耳坠
    return c;
  }
  chibiSheet(style, color) { return this._compose(this.d.chibiBase, 'chibi', style, color); }   // 192×320，3 帧×4 向
  bustCanvas(style, color) { return this._compose(this.d.bustBase, 'bust', style, color); }     // 256×256
  chibiFrame(style, color, row = 0, col = 0) {
    const [w, h] = this.d.chibiBase.frame, c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(this.chibiSheet(style, color), col * w, row * h, w, h, 0, 0, w, h); return c;
  }
}
