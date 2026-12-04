// 分层换装模块：直接使用 nikki-std 的标准（560×1120 同画布图层，按 z 排序叠放，无任何对位参数）。
// 数据：assets/wardrobe/items.json（slots/items/presets）+ data/wardrobe_styles.json（五维/风格/气机，占位）。
import { V } from './ver.js?v=71888d3b3f';
const DIMS = ['清雅', '华贵', '飒爽', '妩媚', '素朴'];
export class Wardrobe {
  constructor(items, styles, base) {
    this.items = items.items; this.slots = items.slots; this.presets = items.presets; this.styles = styles; this.base = base;
    this.worn = {}; this.mounts = []; this.listeners = [];
    try { const s = JSON.parse(localStorage.getItem('yxwd.outfit') || 'null'); if (s) this.worn = s; else this.preset('樱粉襦裙配鹤氅', true); }
    catch { this.preset('樱粉襦裙配鹤氅', true); }
  }
  static async load(base = 'assets/wardrobe/', stylesUrl = 'data/wardrobe_styles.json') {
    const [it, st] = await Promise.all([fetch(V(base + 'items.json')).then((r) => r.json()), fetch(V(stylesUrl)).then((r) => r.json())]);
    return new Wardrobe(it, st, base);
  }
  onChange(fn) { this.listeners.push(fn); }
  _changed() { try { localStorage.setItem('yxwd.outfit', JSON.stringify(this.worn)); } catch {} this.mounts.forEach((m) => this._render(m)); this.listeners.forEach((f) => f(this)); }
  layers() {
    let ls = [['body', 10], ['head_front', 90]];
    for (const s in this.worn) { const it = this.items[this.worn[s]]; if (it) ls = ls.concat(it.layers); }
    return ls.sort((a, b) => a[1] - b[1]);
  }
  wear(slot, id) {
    if (this.worn[slot] === id) delete this.worn[slot]; else { this.worn[slot] = id; if (slot === 'under') delete this.worn.swim; if (slot === 'swim') delete this.worn.under; }
    this._changed();
  }
  strip(slot) { delete this.worn[slot]; this._changed(); }
  preset(name, silent) { this.worn = {}; for (const id of this.presets[name] || []) this.worn[this.items[id].slot] = id; if (!silent) this._changed(); }
  // 把一个叠放的立绘挂到元素里；width 为立绘整体宽度(px)，会按 560:1120 计算高度，容器可裁剪出半身。
  mount(el, width) {
    const m = { el, width }; this.mounts.push(m); this._render(m); return m;
  }
  _render(m) {
    const { el, width } = m; el.innerHTML = '';
    const box = document.createElement('div');
    box.style.cssText = `position:relative;width:${width}px;height:${width * 2}px;flex:none`;
    for (const [n, z] of this.layers()) {
      const im = new Image(); im.src = V(`${this.base}layers/${n}.png`); im.draggable = false;
      im.style.cssText = `position:absolute;left:0;top:0;width:100%;height:100%;z-index:${z};pointer-events:none`;
      box.appendChild(im);
    }
    el.appendChild(box);
  }
  stats() {
    const dims = Object.fromEntries(DIMS.map((d) => [d, 0])); const tags = new Set(); const qis = [];
    for (const s in this.worn) {
      const st = this.styles[this.worn[s]]; if (!st) continue;
      for (const d in st.dims) dims[d] += st.dims[d];
      st.tags.forEach((t) => tags.add(t)); if (st.qi) qis.push(st.qi);
    }
    const total = DIMS.reduce((a, d) => a + dims[d], 0);
    return { dims, tags: [...tags], qis, charm: +(total / 5).toFixed(1) };   // 魅力 = 五维总分/5 (练气境界加成 0)
  }
  // 好感增量 = 基础值6 × (1+魅力/100) × 审美 × 场合 × 气机  （修仙数值设计_v2 §6.3）
  factors(npc, locId) {
    const s = this.stats();
    const like = npc.likes.reduce((a, d) => a + s.dims[d], 0);
    let aes = like >= 12 ? 1.3 : like >= 6 ? 1.1 : 1.0;
    if (s.tags.includes(npc.dislikes)) aes *= 0.6;
    const occ = this.styles._occasion[locId];
    const occF = occ && s.tags.includes(occ) ? 1.15 : 1.0;
    const clash = (a, b) => (a === '太阴' && b === '血月') || (a === '血月' && b === '太阴');
    let qiF = 1.0;
    if (s.qis.includes(npc.qi)) qiF = 1.2; else if (s.qis.some((q) => clash(q, npc.qi))) qiF = 0.8;
    const gain = 6 * (1 + s.charm / 100) * aes * occF * qiF;
    return { charm: s.charm, aes, occF, qiF, gain: Math.round(gain * 10) / 10, like };
  }
}
export { DIMS };
