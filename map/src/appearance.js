// 外观（发型 + 发色）：数据在 data/hair.json，选择存 localStorage（key 与衣橱共享：yxwd.appearance）。
// 后发/前发是两张灰度发片：后发画在身体后面、前发画在脸上面；运行时「灰度×色相」染色。
// 地图小人（Phaser 纹理）与对话半身像（canvas）都由这里合成，所以换发型两边同步。
import { V } from './ver.js?v=71888d3b3f';
const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('load ' + u)); i.src = V(u); });

export class Appearance {
  constructor(data, base, imgs) { this.d = data; this.base = base; this.imgs = imgs; this.listeners = []; this.state = this._read(); }
  static async load(base = 'assets/', url = '../data/hair.json') {
    const d = await fetch(V(url)).then((r) => r.json());
    const files = new Set([d.chibiBase.body, d.chibiBase.acc, d.bustBase.body, d.bustBase.acc, ...Object.values(d.bustBase.bodyMoods || {})]);
    for (const s of d.styles) for (const k of ['chibi', 'bust']) { files.add(s[k].back); files.add(s[k].front); }
    const imgs = {};
    await Promise.all([...files].map(async (f) => { imgs[f] = await loadImg(base + f); }));
    const A = new Appearance(d, base, imgs);
    // 预烘焙的默认小人/半身像（tools/bake_fallback.mjs 生成）：合成自检不过时使用，保证任何设备都不会出现"黑团"
    const fb = d.fallback || {}; A.fbSheet = fb.sheet ? await loadImg(base + fb.sheet).catch(() => null) : null; A.fbBust = fb.bust ? await loadImg(base + fb.bust).catch(() => null) : null;
    A.ok = A.selfCheck(); if (!A.ok) console.warn('[appearance] 画布合成自检未通过，使用预烘焙小人（发型换装在此设备上不可用）');
    return A;
  }
  _read() {
    const def = { hairStyle: this.d.default.hairStyle, hairColor: this.d.default.hairColor, hairTips: this.d.default.hairTips || '' };
    try {
      const s = JSON.parse(localStorage.getItem(this.d.storageKey) || 'null');
      if (s && this.style(s.hairStyle)) def.hairStyle = s.hairStyle;
      if (s && this.color(s.hairColor)) def.hairColor = s.hairColor;
      if (s && (s.hairTips === '' || this.tipsOpt(s.hairTips))) def.hairTips = s.hairTips;
    } catch {}
    return def;
  }
  style(id) { return this.d.styles.find((s) => s.id === id); }
  tipsOpt(id) { return (this.d.tips || []).find((t) => t.id === id); }
  color(id) { return this.d.colors.find((c) => c.id === id); }
  get styles() { return this.d.styles; }
  get colors() { return this.d.colors; }
  onChange(fn) { this.listeners.push(fn); }
  set(p) {
    if (p.hairStyle && this.style(p.hairStyle)) this.state.hairStyle = p.hairStyle;
    if (p.hairColor && this.color(p.hairColor)) this.state.hairColor = p.hairColor;
    if (p.hairTips !== undefined && (p.hairTips === '' || this.tipsOpt(p.hairTips))) this.state.hairTips = p.hairTips;
    try { localStorage.setItem(this.d.storageKey, JSON.stringify({ v: 1, ...this.state })); } catch {}
    this.listeners.forEach((f) => f(this));
  }
  // ---- 合成（纯 JS 像素运算）----
  // 旧实现用 canvas 的 multiply / destination-in 多层 drawImage 叠加，部分安卓 GPU 画布上只有第一层（后发）落笔，
  // 结果小人只剩一条深色发片（"黑团"）。现在只用 canvas 读入各图层像素（软件画布 willReadFrequently），
  // 染色、发梢渐变、叠层全部在 JS 里按 canvas 同样的公式算，再 putImageData 写回；读不回像素就判定不可用，改用预烘焙的默认小人。
  _pix(img) {
    this._pc = this._pc || new Map(); if (this._pc.has(img)) return this._pc.get(img);
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height); this._pc.set(img, d); return d;
  }
  static opaque(d) { let n = 0; for (let i = 3; i < d.data.length; i += 4) if (d.data[i] > 128) n++; return n; }
  // 灰度发片 × 色相（等价于 multiply 后用原图 alpha 裁回）；有发梢色时，下巴线以下渐变换成发梢色
  _hairLayer(img, hex, tipsHex, fromY, fade, rows) {
    const src = this._pix(img), w = src.width, h = src.height, k = 255 / this.d.tintBaseGray;
    const fill = (hx) => { const n = parseInt(hx.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * k))); };
    const F = fill(hex), T = tipsHex ? fill(tipsHex) : null, fh = h / rows, out = new Uint8ClampedArray(src.data.length), D = src.data;
    for (let y = 0; y < h; y++) {
      const yy = y % fh; let m = 0;
      if (T) m = yy < fromY ? 0 : yy < fromY + fade ? (yy + 0.5 - fromY) / fade : 1;
      for (let xx = 0; xx < w; xx++) {
        const o = (y * w + xx) * 4, a = D[o + 3] / 255; if (!a) continue;
        const bc = [0, 1, 2].map((c) => (1 - a) * F[c] + a * (D[o + c] * F[c] / 255));
        if (T && m > 0) {
          const tc = [0, 1, 2].map((c) => (1 - a) * T[c] + a * (D[o + c] * T[c] / 255)), at = a * m, oa = at + a * (1 - at);
          for (let c = 0; c < 3; c++) out[o + c] = (tc[c] * at + bc[c] * a * (1 - at)) / oa; out[o + 3] = oa * 255;
        } else { out[o] = bc[0]; out[o + 1] = bc[1]; out[o + 2] = bc[2]; out[o + 3] = D[o + 3]; }
      }
    }
    return { data: out, width: w, height: h };
  }
  static over(dst, src) {    // source-over（非预乘）：src 叠到 dst 上
    const a = dst.data, b = src.data;
    for (let o = 0; o < a.length; o += 4) {
      const sa = b[o + 3] / 255; if (!sa) continue; const da = a[o + 3] / 255, oa = sa + da * (1 - sa);
      for (let c = 0; c < 3; c++) a[o + c] = (b[o + c] * sa + a[o + c] * da * (1 - sa)) / oa; a[o + 3] = oa * 255;
    }
  }
  _compose(baseFiles, kind, style, color, tips, mood) {
    const st = this.style(style || this.state.hairStyle), hex = this.color(color || this.state.hairColor).hex;
    const tp = tips === undefined ? this.state.hairTips : tips, tipsHex = tp ? this.tipsOpt(tp).hex : null, tf = this.d.tipsFade;
    const fromY = kind === 'chibi' ? tf.chibiFromY : tf.bustFromY, fade = kind === 'chibi' ? tf.chibiFade : tf.bustFade, rows = kind === 'chibi' ? this.d.chibiBase.rows.length : 1;
    const bodyFile = (mood && baseFiles.bodyMoods && baseFiles.bodyMoods[mood]) || baseFiles.body;
    const body = this._pix(this.imgs[bodyFile]), w = body.width, h = body.height;
    const acc = { data: new Uint8ClampedArray(this._pix(this.imgs[baseFiles.acc]).data), width: w, height: h };
    const res = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
    Appearance.over(res, this._hairLayer(this.imgs[st[kind].back], hex, tipsHex, fromY, fade, rows));    // 后发：身体后面
    Appearance.over(res, body);                                                                           // 身体 + 衣服 + 脸（mood 换表情）
    Appearance.over(res, this._hairLayer(this.imgs[st[kind].front], hex, tipsHex, fromY, fade, rows));   // 前发：脸上面
    Appearance.over(res, acc);                                                                            // 常驻配饰：粉花、耳坠
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true });
    x.putImageData(new ImageData(res.data, w, h), 0, 0); return c;
  }
  // 自检：能读回像素、身体层有足够的不透明像素、合成结果里身体也在（缺任何一项 = 这台设备的画布不可靠 → 用预烘焙小人）
  selfCheck() {
    try {
      const bodyPx = Appearance.opaque(this._pix(this.imgs[this.d.chibiBase.body]));
      if (bodyPx < 2000) return false;
      const sheet = this._compose(this.d.chibiBase, 'chibi'); const got = Appearance.opaque(sheet.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sheet.width, sheet.height));
      return got >= bodyPx * 0.9;
    } catch { return false; }
  }
  _fb(img, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; if (img) c.getContext('2d').drawImage(img, 0, 0); return c; }
  chibiSheet(style, color, tips) { if (!this.ok) return this._fb(this.fbSheet, 192, 320); return this._compose(this.d.chibiBase, 'chibi', style, color, tips); }   // 192×320，3 帧×4 向
  bustCanvas(style, color, tips, mood) { if (!this.ok) return this._fb(this.fbBust, 256, 256); return this._compose(this.d.bustBase, 'bust', style, color, tips, mood); }     // 256×256
  chibiFrame(style, color, row = 0, col = 0) {
    const [w, h] = this.d.chibiBase.frame, c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d', { willReadFrequently: true }).drawImage(this.chibiSheet(style, color), col * w, row * h, w, h, 0, 0, w, h); return c;
  }
}
