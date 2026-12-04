// 室内场景控制器（Phaser 侧）。外门图仍由 main.js 的 MapScene 负责；本模块在同一个场景里叠加 5 张室内图，
// 切换时只换"当前地图"（显示哪组图层、玩家用哪张碰撞网格、相机边界），NPC 日程照旧在外门坐标里跑（室内时隐藏）。
// 纯逻辑在 maps.js / save.js。
import { V } from './ver.js?v=71888d3b3f';
import * as M from './maps.js?v=71888d3b3f';
import * as SV from './save.js?v=71888d3b3f';

const TS = M.TS, FEET = 24;
const Tl = (x, y) => ({ x: x * TS + 16, y: y * TS + FEET });

export class Interiors {
  // outer: { W, H, walkable, spawn:{x,y} }；hooks: { state, dayOf, periodOf, log, toast, ev, events, openDialog, openWardrobe, q }
  constructor(reg, jsons, outer, hooks) {
    this.reg = reg; this.h = hooks;
    this.maps = {}; for (const id in jsons) this.maps[id] = M.parseInterior(jsons[id]);
    this.outer = { id: M.OUTER, name: '青云宗外门', ...outer };
    this.cur = this.outer; this.armed = true; this.layers = {};
    const q = hooks.q; this.saveOn = q.get('nosave') == null;
    if (q.get('newgame') != null) SV.clearSave(localStorage);
  }
  static async load(getJSON) {
    const reg = await getJSON('data/interiors.json'); const jsons = {};
    await Promise.all(Object.entries(reg.maps).map(async ([id, m]) => { jsons[id] = await getJSON(m.file); }));
    return { reg, jsons };
  }
  get indoors() { return this.cur !== this.outer; }
  get id() { return this.cur.id; }
  dims() { const d = { [M.OUTER]: this.outer }; for (const id in this.maps) d[id] = this.maps[id]; return d; }

  // ---- 启动读档（场景创建前调用：先把状态写回 state，返回要去的位置）----
  bootLoad() {
    if (!this.saveOn) return null;
    const sp = this.outer.spawn;
    const r = SV.readSave(localStorage, { maps: this.dims(), fallback: { map: M.OUTER, x: sp.x, y: sp.y, facing: 'down' } });
    if (!r.ok) { if (r.reason !== '无存档') console.warn('存档无效，忽略：', r.reason); return null; }
    SV.applySave(this.h.state, r.save); if (r.fixes?.length) console.warn('存档已修正', r.fixes);
    this.pendingLoad = r.save; return r.save;
  }

  // ---- Phaser ----
  preload(scene) {
    scene.load.image('itiles', V('assets/tiles/interior.png'));
    for (const id in this.reg.maps) scene.load.tilemapTiledJSON('in_' + id, V(this.reg.maps[id].file));
  }
  create(scene, outerLayers, outerDeco) {
    this.scene = scene; this.outerLayers = outerLayers; this.outerDeco = outerDeco;
    for (const id in this.maps) {
      const map = scene.make.tilemap({ key: 'in_' + id }); const ts = map.addTilesetImage('interior', 'itiles');
      this.layers[id] = [map.createLayer('ground', ts).setDepth(-2).setVisible(false), map.createLayer('objects', ts).setDepth(1).setVisible(false)];
    }
    this.label = scene.add.text(0, 0, '', { fontFamily: 'Noto Sans CJK SC, sans-serif', fontSize: '14px', color: '#fff', stroke: '#101828', strokeThickness: 4 }).setOrigin(0.5).setDepth(9000).setVisible(false);
    scene.scale.on('resize', () => this.fitCamera());
    if (this.pendingLoad) { const s = this.pendingLoad; this.pendingLoad = null; this.setMap(s.map, s.pos.x, s.pos.y, s.facing, { save: false, reason: 'load' }); this.h.log(`读取存档：${this.cur.name}（${s.pos.x},${s.pos.y}）`, 'ev'); }
  }

  // 切换地图。x,y 为格坐标
  setMap(id, x, y, facing = 'down', { save = true, reason = 'door' } = {}) {
    const sc = this.scene, from = this.cur.id;
    const next = id === M.OUTER ? this.outer : this.maps[id]; if (!next) throw new Error('未知地图 ' + id);
    this.cur = next;
    const out = next === this.outer;
    this.outerLayers.forEach((l) => l.setVisible(out)); this.outerDeco.forEach((o) => o.setVisible(out));
    for (const k in this.layers) this.layers[k].forEach((l) => l.setVisible(k === id));
    const pl = sc.player; Object.assign(pl, Tl(x, y)); pl.dir = facing; pl.path = []; pl.goal = null; pl.enterGoal = null; pl.sprite.setPosition(pl.x, pl.y);
    pl.sprite.setFrame(M.FACINGS.indexOf(facing) * 3); sc.marker.setVisible(false);
    pl.keyLock = true;       // 切图后要先松开方向键，避免按住键一路走回门里
    for (const n of sc.npcs) { if (!out) { n.sprite.setVisible(false); n.label.setVisible(false); } else if (n.follow) { const t = this.outer.walkable(x, y + 1) ? [x, y + 1] : [x, y]; Object.assign(n, Tl(t[0], t[1])); n.path = []; } }
    for (const f of sc.foxes) f.s.setVisible(out); sc.excl.setVisible(false);
    const cam = sc.cameras.main; this.fitCamera(); cam.centerOn(pl.x, pl.y);
    if (!out) this.label.setText(next.name).setPosition(next.W * TS / 2, -10).setVisible(true); else this.label.setVisible(false);
    this.armed = out || !M.onAnyDoor(next.doors, x, y);
    if (reason !== 'load') cam.fadeIn(220, 0, 0, 0);
    const detail = { map: id, from, x, y, reason };
    this.h.events.push({ type: 'map:enter', ...detail }); this.h.ev('map:enter', detail);
    if (reason === 'door') this.h.log(`${out ? '回到' : '进入'}：${next.name}`, 'ev');
    if (save) this.save();
  }
  // 相机边界：室内图比视口小时居中显示（Phaser 默认贴左上角），略往下让开顶栏
  fitCamera() {
    const cam = this.scene.cameras.main, m = this.cur, mw = m.W * TS, mh = m.H * TS;
    if (!this.indoors) { cam.setBounds(0, 0, mw, mh); return; }
    const vw = cam.width / cam.zoom, vh = cam.height / cam.zoom;
    const bx = mw < vw ? (mw - vw) / 2 : 0, by = mh < vh ? (mh - vh) / 2 - 16 : 0;
    cam.setBounds(bx, by, Math.max(mw, vw), Math.max(mh, vh));
  }
  syncFox(f) { f.s.setVisible(!this.indoors); }

  // ---- 存档 ----
  snapshot() { const pl = this.scene.player, st = this.h.state; return SV.makeSave({ map: this.cur.id, x: pl.x / TS, y: pl.y / TS, facing: pl.dir, state: st, day: this.h.dayOf(st.t), period: this.h.periodOf(st.t) }); }
  save() { if (!this.saveOn) return false; const ok = SV.writeSave(localStorage, this.snapshot()); if (ok) this.h.events.push({ type: 'save', map: this.cur.id }); return ok; }
  readRaw() { return SV.readSave(localStorage, { maps: this.dims() }); }
  clear() { SV.clearSave(localStorage); }
  // 运行中读档（调试/测试）：写回状态并传送
  loadNow() {
    const r = this.readRaw(); if (!r.ok) return r;
    SV.applySave(this.h.state, r.save); this.setMap(r.save.map, r.save.pos.x, r.save.pos.y, r.save.facing, { save: false, reason: 'load' });
    return r;
  }

  // ---- 每帧：进门 / 出门 ----
  tile() { const pl = this.scene.player; return { x: Math.floor(pl.x / TS), y: Math.floor(pl.y / TS) }; }
  update() {
    const pl = this.scene.player, { x, y } = this.tile();
    if (!this.indoors) {
      const e = M.entranceAt(this.reg.entrances, x, y);
      const arrivedByClick = !!(pl.enterGoal && pl.enterGoal === e && !pl.path.length);
      if (e && M.shouldEnter(e, { x, y, dir: pl.dir, pushBlockedUp: pl.pushUp, arrivedByClick })) {
        const t = M.enterTarget(e, this.maps); this.h.toast(`进入 ${this.maps[t.map].name}`); this.setMap(t.map, t.x, t.y, t.facing);
      }
      return;
    }
    const d = M.doorAt(this.cur.doors, x, y);
    if (!d) { this.armed = true; return; }
    if (!this.armed) return;
    const t = M.resolveDoor(d, this.maps); this.setMap(t.map, t.x, t.y, t.facing);
  }
  // 点击外门的建筑本体 → 走到门口进门
  clickBuilding(tx, ty, pathTo) {
    if (this.indoors) return false;
    const e = M.entranceByFootprint(this.reg.entrances, tx, ty); if (!e) return false;
    const goal = this.outer.walkable(...e.threshold) ? e.threshold : e.door;
    if (!pathTo(goal[0], goal[1])) return false;
    this.scene.player.enterGoal = e; return true;
  }

  // ---- 交互 ----
  nearest() { if (!this.indoors) return null; const pl = this.scene.player; return M.nearestInteract(this.cur.interacts, pl.x, pl.y - 8, 1.5); }   // 脚底 y+24 → 格中心 y+16
  prompt() {
    if (!this.indoors) return '';
    const it = this.nearest(); if (it) return `E ${it.kind === 'bed' ? '休息' : it.kind === 'wardrobe' ? '打开' : it.kind === 'food' ? '打饭' : '查看'}「${it.name}」`;
    return '';
  }
  act() {
    const it = this.nearest(); if (!it) return false;
    const st = this.h.state, detail = { map: this.cur.id, id: it.id, kind: it.kind };
    this.h.events.push({ type: 'interact', ...detail }); this.h.ev('interact', detail);
    st.flags[`seen_${this.cur.id}_${it.id}`] = true;
    if (it.kind === 'wardrobe') { this.h.openWardrobe(); return true; }
    if (it.kind === 'bed') st.hpPct = 1;
    if (it.kind === 'food') st.hpPct = Math.min(1, (st.hpPct ?? 1) + 0.3);
    this.scene.player.path = [];
    this.h.openDialog([{ s: it.name, t: it.text }]);
    return true;
  }
}
