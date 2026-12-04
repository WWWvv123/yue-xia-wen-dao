import { aStar } from './pathfind.js';
import * as S from './schedule.js';
import { Wardrobe, DIMS } from './wardrobe.js';

const TS = 32, FEET = 24;                       // 一格 32px；脚底在格内 y+24
const q = new URLSearchParams(location.search);
const CLOCK_SPEED = +(q.get('speed') || 6);      // 现实 1 秒 = 游戏 6 分钟
const $ = (id) => document.getElementById(id);
const getJSON = (u) => fetch(u).then((r) => r.json());
const prop = (o, n) => (o.properties || []).find((p) => p.name === n)?.value;

const [mapJson, npcData, dlg, aff, mons] = await Promise.all([
  getJSON('assets/tiles/waimen.json'), getJSON('data/npcs.json'), getJSON('data/dialogues.json'),
  getJSON('data/config/affinity.json'), getJSON('data/config/monsters.json')]);
const wardrobe = await Wardrobe.load();
// 合并 affinity.json（小胡桃）到 NPC 定义，字段名保持原样
for (const n of npcData.npcs) {
  const a = aff.npcs.find((x) => x.id === n.id);
  if (a) Object.assign(n, { relation: a.relation, personality: a.personality, likes: a.likes, dislikes: a.dislikes, qi: a.qi, initial: a.initial });
}
const W = mapJson.width, H = mapJson.height;
const layer = (n) => mapJson.layers.find((l) => l.name === n);
const collideGids = new Set(mapJson.tilesets[0].tiles.filter((t) => (t.properties || []).some((p) => p.name === 'collides' && p.value)).map((t) => t.id + 1));
const blocked = layer('objects').data.map((g) => collideGids.has(g));
const walkable = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !blocked[y * W + x];
const tileOf = (o) => ({ x: Math.floor(o.x / TS), y: Math.floor(o.y / TS) });
const LOC = {};
for (const o of layer('locations').objects) LOC[prop(o, 'id')] = { ...tileOf(o), name: o.name, kind: prop(o, 'kind'), spots: prop(o, 'spots') ? JSON.parse(prop(o, 'spots')) : null };
const TRIGGERS = layer('triggers').objects.filter((o) => o.type === 'trigger').map((o) => ({ ...tileOf(o), name: o.name, id: prop(o, 'id'), mode: prop(o, 'mode'), cond: JSON.parse(prop(o, 'cond') || '{}'), done: false }));
const EXITS = layer('triggers').objects.filter((o) => o.type === 'exit').map((o) => ({ ...tileOf(o), name: o.name, id: prop(o, 'id'), target: prop(o, 'target'), unlockFlag: prop(o, 'unlockFlag'), hint: prop(o, 'lockedHint'), radius: prop(o, 'radius') }));
const ZONE = layer('zones').objects[0];
const zoneRect = { x0: ZONE.x / TS, y0: ZONE.y / TS, x1: (ZONE.x + ZONE.width) / TS, y1: (ZONE.y + ZONE.height) / TS };
const FOXCFG = mons.monsters.find((m) => m.id === 'shandao_yehu');
const FOXAI = mons.ai['小怪'];

// ---------------- 状态 ----------------
const state = {
  t: 6 * 60, weather: q.get('weather') || 'sunny', flags: {}, affection: {}, gainedToday: {}, talkedDay: {}, paused: false, frozen: false,
  outfitTags: () => wardrobe.stats().tags,
};
for (const n of npcData.npcs) state.affection[n.id] = n.initial ?? 0;
const day = () => S.dayOf(state.t), period = () => S.periodOf(state.t);
const ctxFor = (npcId) => ({ day: day(), period: period(), weather: state.weather, moon: S.moonPhase(day()), flags: state.flags, affection: state.affection, npcId });
const ev = (name, detail) => { window.dispatchEvent(new CustomEvent('yxwd:' + name, { detail })); game.events.emit(name, detail); };
const events = [];     // 事件日志（供测试读取）

// ---------------- UI ----------------
function log(msg, cls) { const d = document.createElement('div'); d.textContent = msg; if (cls) d.className = cls; const L = $('log'); L.appendChild(d); while (L.children.length > 7) L.firstChild.remove(); }
let toastTimer; function toast(m) { const t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.style.display = 'none'), 2600); }
const stageOf = (v) => aff.stages.find((s) => v >= s.min && v <= s.max);
function heartsText(v) {
  if (v < 0 && stageOf(v).name === '敌视') return '💔 敌视';
  const n = Math.min(5, Math.floor(Math.max(0, v) / aff.heartEvery));
  return '♥'.repeat(n) + '♡'.repeat(5 - n);
}
function clockText() { const m = S.minuteOfDay(state.t); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0'); }
function refreshHud() {
  $('day').textContent = day(); $('period').textContent = S.PERIOD_NAME[period()]; $('clock').textContent = clockText();
  $('weather').textContent = state.weather === 'rain' ? '雨' : '晴';
  $('b-pause').textContent = state.paused ? '继续时钟' : '暂停时钟';
  if ($('sched').style.display === 'block') renderSched();
}
let scene;
function renderSched() {
  const rows = scene.npcs.map((n) => `<tr><td>${n.def.name}</td><td>${n.tableName}</td><td>${n.visible ? (n.path.length ? '→' : '') : '（不在图上）'}${n.locName}</td><td>${heartsText(state.affection[n.def.id])} ${state.affection[n.def.id]}</td></tr>`).join('');
  $('sched').innerHTML = `<b>NPC 日程（优先级 ${npcData.priority.join(' > ')}）</b><table><tr><td>NPC</td><td>当前日程表</td><td>位置</td><td>好感</td></tr>${rows}</table>`;
}
const uiBlocked = () => dialogOpen || $('wardrobe').style.display === 'block';

// 对话
let dialogOpen = false, dlgState = null;
const npcPortrait = (n) => {
  const el = $('npc-portrait'); const k = n.def.sprite;
  el.style.cssText = `width:192px;height:240px;background-image:url(assets/sprites/${k}.png);background-size:576px 960px;background-position:0 0;image-rendering:pixelated;margin-bottom:6px`;
};
function openDialog(lines, npc) {
  dialogOpen = true; dlgState = { lines, i: 0, npc };
  $('dialog').style.display = 'block'; $('dlg-pr').style.display = npc ? 'flex' : 'none';
  wardrobe.mount($('dlg-pl'), 320);   // 立绘半身：整身宽 400px，容器裁出上半身
  if (npc) npcPortrait(npc);
  showLine();
}
function showLine() {
  const { lines, i, npc } = dlgState; const l = lines[i];
  $('dlg-name').textContent = l.s; $('dlg-text').textContent = l.t;
  $('dlg-pl').classList.toggle('dim', l.s !== '林晚'); $('dlg-pr').classList.toggle('dim', !npc || l.s !== npc.def.name);
  const last = i === lines.length - 1;
  $('dlg-meta').innerHTML = npc ? metaHtml(npc) : '';
  $('dlg-hint').textContent = last ? 'E / 空格 / 点击 结束' : 'E / 空格 / 点击 继续';
}
function metaHtml(npc) {
  const id = npc.def.id, v = state.affection[id], st = stageOf(v);
  const f = wardrobe.factors(npc.def, npc.locId);
  const pct = ((v + 300) / 600 * 100).toFixed(0);
  return `好感 <b>${heartsText(v)}</b> ${v} / 300（${st.name}，每 ${aff.heartEvery} 点一颗心） · 今日穿搭：魅力 ${f.charm}，审美×${f.aes.toFixed(2)}，场合×${f.occF}，气机×${f.qiF} → 对话好感 +${f.gain}`;
}
function advanceDialog() {
  if (!dialogOpen) return;
  if (dlgState.i < dlgState.lines.length - 1) { dlgState.i++; showLine(); return; }
  const { npc, onEnd } = dlgState; closeDialog();
  if (npc) giveTalkAffection(npc);
  if (onEnd) onEnd();
}
function closeDialog() { dialogOpen = false; $('dialog').style.display = 'none'; $('dlg-pl').innerHTML = ''; scene.bumpCooldown = scene.time.now + 1500; }
function giveTalkAffection(npc) {
  const id = npc.def.id, d = day();
  if (state.talkedDay[id] === d) return;
  if (state.affection[id] < -60) return;
  state.talkedDay[id] = d;
  const f = wardrobe.factors(npc.def, npc.locId);
  const used = state.gainedToday[id]?.day === d ? state.gainedToday[id].v : 0;
  const gain = Math.min(f.gain, aff.dailyCapPerNpc - used);
  state.affection[id] = Math.max(-300, Math.min(300, Math.round((state.affection[id] + gain) * 10) / 10));
  state.gainedToday[id] = { day: d, v: used + gain };
  toast(`${npc.def.name} 好感 +${gain} → ${state.affection[id]} ${heartsText(state.affection[id])}`);
  log(`好感：${npc.def.name} +${gain}（${state.affection[id]}）`);
  events.push({ type: 'affection', id, gain, value: state.affection[id] });
}

// 衣橱
const wd = {
  open() { $('wardrobe').style.display = 'block'; this.render(); },
  close() { $('wardrobe').style.display = 'none'; },
  toggle() { $('wardrobe').style.display === 'block' ? this.close() : (dialogOpen || this.open()); },
  render() {
    wardrobe.mounts = wardrobe.mounts.filter((m) => m.el.id !== 'wd-doll'); wardrobe.mount($('wd-doll'), 300);
    const pr = $('wd-presets'); pr.innerHTML = '<b>预设：</b>';
    for (const p in wardrobe.presets) { const b = document.createElement('button'); b.textContent = p; b.onclick = () => { wardrobe.preset(p); this.render(); }; pr.appendChild(b); }
    const sl = $('wd-slots'); sl.innerHTML = '';
    for (const [s, label] of wardrobe.slots) {
      const d = document.createElement('div'); d.className = 'slot'; d.innerHTML = `<b>${label}</b>`;
      for (const id in wardrobe.items) if (wardrobe.items[id].slot === s) {
        const b = document.createElement('button'); b.textContent = wardrobe.items[id].name; if (wardrobe.worn[s] === id) b.className = 'on';
        b.onclick = () => { wardrobe.wear(s, id); this.render(); }; d.appendChild(b);
      }
      const off = document.createElement('button'); off.textContent = '脱下'; off.onclick = () => { wardrobe.strip(s); this.render(); }; d.appendChild(off);
      sl.appendChild(d);
    }
    const st = wardrobe.stats();
    let h = `<p>魅力 <b>${st.charm}</b>（五维总分÷5） · 五维：${DIMS.map((d) => `${d}${st.dims[d]}`).join(' ')} · 风格：${st.tags.join('、') || '无'} · 气机：${st.qis.join('、') || '无'}</p>`;
    h += '<table><tr><th>NPC</th><th>喜欢</th><th>讨厌</th><th>审美×</th><th>场合×</th><th>气机×</th><th>预计对话好感</th></tr>';
    for (const n of scene.npcs) { const f = wardrobe.factors(n.def, n.locId); h += `<tr><td>${n.def.name}</td><td>${n.def.likes.join('+')}</td><td>${n.def.dislikes}</td><td>${f.aes.toFixed(2)}</td><td>${f.occF}</td><td>${f.qiF}</td><td>+${f.gain}</td></tr>`; }
    $('wd-stats').innerHTML = h + '</table><p style="font-size:12px;color:#8a95ad">立绘与对话框同一份穿搭；换装即时同步到对话立绘。数值为占位（wardrobe_styles.json）。</p>';
  },
};
$('wd-close').onclick = () => wd.close();

// ---------------- Phaser 场景 ----------------
class MapScene extends Phaser.Scene {
  constructor() { super('map'); }
  preload() {
    this.load.tilemapTiledJSON('map', 'assets/tiles/waimen.json');
    this.load.image('tiles', 'assets/tiles/tileset.png');
    for (const k of ['linwan', ...npcData.npcs.map((n) => n.sprite)]) this.load.spritesheet(k, `assets/sprites/${k}.png`, { frameWidth: 32, frameHeight: 40 });
    this.load.image('fox', 'assets/sprites/fox.png');
  }
  create() {
    scene = this; window.__scene = this;
    const map = this.make.tilemap({ key: 'map' });
    const ts = map.addTilesetImage('tileset', 'tiles');
    map.createLayer('ground', ts).setDepth(-2);
    map.createLayer('objects', ts).setDepth(1);
    // 建筑名牌
    const lblStyle = { fontFamily: 'Noto Sans CJK SC, sans-serif', fontSize: '14px', color: '#fff', stroke: '#101828', strokeThickness: 4 };
    const roofLbl = { watch: [0, -2.4], elder: [0, -2.4], library: [0, -2.4], enforce: [0, -2.4], pill: [0, -2.4], canteen: [0, -2.4], dorm: [0, -2.4], plaza: [0, -2.8], steps: [0, -1.5], moon_cliff: [0, -1], gate: [0, 1.2], trail: [-3, 0] };
    for (const id in roofLbl) { const L = LOC[id]; const lb = this.add.text((L.x + roofLbl[id][0] + .5) * TS, (L.y + roofLbl[id][1] + .5) * TS, id === 'gate' ? '山门 ▼ 青石镇' : id === 'trail' ? '后山道口 ▶' : L.name, lblStyle).setOrigin(0.5).setDepth(9000); }
    // 动画
    const mkAnim = (k) => ['down', 'left', 'right', 'up'].forEach((d, r) => this.anims.create({ key: `${k}-${d}`, frames: [1, 0, 2, 0].map((c) => ({ key: k, frame: r * 3 + c })), frameRate: 8, repeat: -1 }));
    ['linwan', ...npcData.npcs.map((n) => n.sprite)].forEach(mkAnim);
    // 玩家
    const sp = tileOf(layer('spawns').objects[0]);
    this.player = { sprite: this.add.sprite(0, 0, 'linwan', 0).setOrigin(0.5, 1), dir: 'down', path: [], x: sp.x * TS + 16, y: sp.y * TS + FEET };
    this.player.sprite.setDepth(0);
    this.marker = this.add.circle(0, 0, 6, 0xffe29a, .8).setDepth(8000).setVisible(false);
    // NPC
    this.npcs = npcData.npcs.map((def) => {
      const sprite = this.add.sprite(0, 0, def.sprite, 0).setOrigin(0.5, 1);
      const label = this.add.text(0, 0, def.name, { fontFamily: 'Noto Sans CJK SC', fontSize: '12px', color: '#ffe29a', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(9500);
      return { def, sprite, label, x: 0, y: 0, path: [], visible: false, dir: 'down', locId: def.home, locName: '', tableName: '', tableId: '', hideOnArrive: false, wasMoving: false };
    });
    // 怪物
    this.foxes = [];
    this.excl = this.add.text(0, 0, '！', { fontSize: '18px', color: '#ff5555', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(9600).setVisible(false);
    // 相机
    this.cameras.main.setBounds(0, 0, W * TS, H * TS).setZoom(+(q.get('zoom') || 1.5)).startFollow(this.player.sprite, true, 0.15, 0.15);
    this.cameras.main.roundPixels = true;
    // 输入
    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,E,SPACE,ENTER,C,T,TAB');
    this.input.keyboard.addCapture('TAB,SPACE,UP,DOWN,LEFT,RIGHT');
    for (const k of ['E', 'SPACE', 'ENTER']) this.keys[k].on('down', () => this.onAction());
    this.keys.C.on('down', () => wd.toggle());
    this.keys.T.on('down', () => skipPeriod());
    this.keys.TAB.on('down', () => $('b-sched').click());
    this.input.on('pointerdown', (p) => {
      if (dialogOpen) { advanceDialog(); return; }
      if ($('wardrobe').style.display === 'block' || state.frozen) return;
      const w = this.cameras.main.getWorldPoint(p.x, p.y); this.clickMove(Math.floor(w.x / TS), Math.floor(w.y / TS));
    });
    $('dialog').onclick = () => advanceDialog();
    this.tint = this.add.rectangle(0, 0, 4000, 4000, 0x0a1440, 0).setScrollFactor(0).setDepth(9999).setOrigin(0);
    this.bumpCooldown = 0; this.lastPeriod = null; this.lastDay = null; this.exitCool = {};
    this.assignAll(true); this.lastPeriod = period(); this.lastDay = day();
    this.syncFoxes();
    log('进入青云宗外门。晨，守山哨。'); refreshHud();
  }

  // ---- 日程分配 ----
  assignAll(initial) { this.npcs.forEach((n) => this.assign(n, initial)); }
  assign(n, initial) {
    const ctx = ctxFor(n.def.id);
    const table = S.pickTable(n.def, ctx, npcData.priority);
    const slot = S.resolveSlot(table.slots[period()], ctx);
    n.tableId = table.id; n.tableName = `${table.name}（${table.priority}）`;
    let loc = slot.loc, dest;
    if (loc === 'offmap' || loc === 'hidden') {
      const away = loc === 'offmap';
      dest = away ? LOC.gate : LOC[n.def.home];
      n.locName = away ? '（离开本图）' : '（室内休息）'; n.locId = away ? 'offmap' : n.def.home;
      if (initial) { n.visible = false; n.path = []; return; }
      if (!n.visible) return;
      n.hideOnArrive = true; n.path = this.route(n, [], dest); return;
    }
    n.hideOnArrive = false;
    if (loc === 'dorm_room') {
      const spots = LOC.dorm.spots; const s = spots[(day() * 7 + n.def.id.length) % spots.length]; dest = { x: s[0], y: s[1] }; loc = 'dorm';
    } else dest = LOC[loc];
    n.locId = loc; n.locName = LOC[loc]?.name ?? loc;
    if (loc === 'dorm' && slot.loc === 'dorm_room') n.locName = '外门居所（受害者房）';
    if (initial || !n.visible) {
      const from = initial ? dest : LOC.gate;
      n.x = from.x * TS + 16; n.y = from.y * TS + FEET; n.visible = true;
      n.path = initial ? [] : this.route(n, slot.via, dest);
    } else n.path = this.route(n, slot.via, dest);
  }
  route(n, via, dest) {
    let cur = { x: Math.floor(n.x / TS), y: Math.floor(n.y / TS) };
    const out = [];
    for (const p of [...via.map(([x, y]) => ({ x, y })), { x: dest.x, y: dest.y }]) {
      const seg = aStar(W, H, walkable, cur, p); if (!seg) continue;
      out.push(...seg.slice(1)); cur = p;
    }
    return out;
  }
  clickMove(tx, ty) {
    const from = { x: Math.floor(this.player.x / TS), y: Math.floor(this.player.y / TS) };
    const p = aStar(W, H, walkable, from, { x: tx, y: ty });
    if (!p) { this.marker.setVisible(false); return; }
    this.player.path = p.slice(1); this.marker.setPosition(tx * TS + 16, ty * TS + 16).setVisible(true);
  }

  // ---- 玩家 / 碰撞 ----
  canStand(x, y) {
    for (const [dx, dy] of [[-8, -6], [8, -6], [-8, 3], [8, 3]]) if (!walkable(Math.floor((x + dx) / TS), Math.floor((y + dy) / TS))) return false;
    return true;
  }
  update(time, delta) {
    const dt = delta / 1000;
    if (!state.paused && !uiBlocked() && !state.frozen) { state.t += dt * CLOCK_SPEED; }
    const d = day(), p = period();
    this.tint.setFillStyle(p === 'night' ? 0x0a1440 : state.weather === 'rain' ? 0x303840 : 0x000000, p === 'night' ? 0.38 : state.weather === 'rain' ? 0.25 : 0);
    if (p !== this.lastPeriod || d !== this.lastDay) { this.lastPeriod = p; this.lastDay = d; this.onPeriodChange(); }
    if (!uiBlocked()) this.movePlayer(dt, time);
    this.npcs.forEach((n) => this.moveNpc(n, dt));
    this.updateFoxes(dt, time);
    if (!uiBlocked()) { this.checkTriggers(time); this.checkBump(time); this.checkTail(); }
    this.updatePrompt();
    this.player.sprite.setPosition(this.player.x, this.player.y).setDepth(this.player.y);
    this.hudTick = (this.hudTick || 0) + dt; if (this.hudTick > 0.2) { this.hudTick = 0; refreshHud(); }
  }
  movePlayer(dt) {
    const k = this.keys, pl = this.player; const sp = 5 * TS * dt;
    let vx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    let vy = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    let moving = false;
    if (vx || vy) {
      pl.path = []; this.marker.setVisible(false);
      const l = Math.hypot(vx, vy); vx = vx / l * sp; vy = vy / l * sp;
      if (vx && this.canStand(pl.x + vx, pl.y)) { pl.x += vx; moving = true; }
      if (vy && this.canStand(pl.x, pl.y + vy)) { pl.y += vy; moving = true; }
      pl.dir = Math.abs(vx) > Math.abs(vy) ? (vx < 0 ? 'left' : 'right') : (vy < 0 ? 'up' : 'down');
    } else if (pl.path.length) {
      const n = pl.path[0], tx = n.x * TS + 16, ty = n.y * TS + FEET; const dx = tx - pl.x, dy = ty - pl.y, dist = Math.hypot(dx, dy);
      if (dist <= sp) { pl.x = tx; pl.y = ty; pl.path.shift(); if (!pl.path.length) this.marker.setVisible(false); }
      else { pl.x += dx / dist * sp; pl.y += dy / dist * sp; }
      pl.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down'); moving = true;
    }
    this.player.moving = moving;
    if (moving) pl.sprite.anims.play(`linwan-${pl.dir}`, true); else { pl.sprite.anims.stop(); pl.sprite.setFrame(['down', 'left', 'right', 'up'].indexOf(pl.dir) * 3); }
  }
  moveNpc(n, dt) {
    n.sprite.setVisible(n.visible); n.label.setVisible(n.visible);
    if (!n.visible) return;
    const key = n.def.sprite; let moving = false;
    if (n.path.length) {
      const sp = n.def.speed * TS * dt; const nx = n.path[0], tx = nx.x * TS + 16, ty = nx.y * TS + FEET;
      const dx = tx - n.x, dy = ty - n.y, dist = Math.hypot(dx, dy);
      if (dist <= sp) { n.x = tx; n.y = ty; n.path.shift(); } else { n.x += dx / dist * sp; n.y += dy / dist * sp; }
      n.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down'); moving = true;
      if (!n.path.length && n.hideOnArrive) { n.visible = false; n.sprite.setVisible(false); n.label.setVisible(false); }
    }
    n.moving = moving;
    if (moving) n.sprite.anims.play(`${key}-${n.dir}`, true); else { n.sprite.anims.stop(); n.sprite.setFrame(['down', 'left', 'right', 'up'].indexOf(n.dir) * 3); }
    n.sprite.setPosition(n.x, n.y).setDepth(n.y); n.label.setPosition(n.x, n.y - 42);
  }
  onPeriodChange() {
    log(`—— 第 ${day()} 日 · ${S.PERIOD_NAME[period()]} ——`);
    this.assignAll(false); this.syncFoxes(); events.push({ type: 'period', day: day(), period: period() }); ev('period', { day: day(), period: period() });
  }
  // ---- 交互 ----
  nearestNpc(maxPx) {
    let best = null, bd = maxPx;
    for (const n of this.npcs) { if (!n.visible) continue; const d = Math.hypot(n.x - this.player.x, n.y - this.player.y); if (d < bd) { bd = d; best = n; } }
    return best;
  }
  trigMatches(t) { return !t.done && S.condMatches(t.cond, { ...ctxFor(), flags: state.flags }); }
  nearestTrigger(mode, rad) {
    let best = null, bd = rad * TS;
    for (const t of TRIGGERS) { if (t.mode !== mode || !this.trigMatches(t)) continue; const d = Math.hypot(t.x * TS + 16 - this.player.x, t.y * TS + 16 - this.player.y); if (d < bd) { bd = d; best = t; } }
    return best;
  }
  updatePrompt() {
    const pr = $('prompt'); if (uiBlocked()) { pr.style.display = 'none'; return; }
    const n = this.nearestNpc(52), t = this.nearestTrigger('interact', 1.5);
    const msg = n ? `E 与「${n.def.name}」交谈` : t ? `E 调查「${t.name}」` : '';
    pr.textContent = msg; pr.style.display = msg ? 'block' : 'none';
  }
  onAction() {
    if (dialogOpen) { advanceDialog(); return; }
    if ($('wardrobe').style.display === 'block') return;
    const n = this.nearestNpc(52); if (n) { this.talk(n); return; }
    const t = this.nearestTrigger('interact', 1.5); if (t) this.fireTrigger(t);
  }
  talk(n) {
    const id = n.def.id; const d = dlg.npcs[id];
    let lines;
    if (state.affection[id] < -60 && d.hostile?.length) lines = d.hostile;
    else {
      const ctxKey = n.locId === 'offmap' ? 'default' : n.locId;
      lines = d.contexts[ctxKey] || d.contexts.default;
    }
    this.player.path = [];
    // 温行之夜里在二楼被当面撞破：提前进入 1-9（钩子）
    if (id === 'wen_xingzhi' && n.locId === 'library_f2' && period() === 'night') {
      state.flags.wen_exposed = true; events.push({ type: 'wen_caught', day: day() }); log('在二楼撞破温行之：提前进入 1-9（钩子）', 'ev'); ev('wen_caught', {});
    }
    events.push({ type: 'dialogue', npc: id, loc: n.locId });
    openDialog(lines.map((l) => ({ ...l })), n);
  }
  checkBump(time) {
    if (time < this.bumpCooldown || !this.player.moving) return;
    const n = this.nearestNpc(20); if (n && !n.moving) { this.bumpCooldown = time + 1500; this.talk(n); }
  }
  fireTrigger(t) {
    const e = dlg.events[t.id]; t.done = true;
    for (const f of e.setFlags || []) state.flags[f] = true;
    log(e.log, 'ev'); events.push({ type: 'trigger', id: t.id }); ev('trigger', { id: t.id });
    if (e.toast) toast(e.toast);
    if (e.lines) { this.player.path = []; openDialog(e.lines.map((l) => ({ ...l })), null); }
  }
  checkTriggers(time) {
    const t = this.nearestTrigger('auto', 0.8); if (t) this.fireTrigger(t);
    for (const x of EXITS) {
      const d = Math.hypot(x.x * TS + 16 - this.player.x, x.y * TS + 16 - this.player.y);
      if (d < x.radius * TS) {
        if ((this.exitCool[x.id] || 0) > time) continue; this.exitCool[x.id] = time + 3500;
        if (state.flags[x.unlockFlag]) { toast(`前往：${x.target}（相邻地图，尚未制作）`); log(`出口 → ${x.target}`, 'ev'); events.push({ type: 'map:exit', to: x.target }); ev('map:exit', { to: x.target }); }
        else { toast(x.hint); events.push({ type: 'exit_locked', id: x.id }); }
      }
    }
  }
  // 跟踪玩法：夜里温行之行走时，玩家靠太近被发现（夜行装视野缩小）
  checkTail() {
    const w = this.npcs.find((n) => n.def.id === 'wen_xingzhi'); if (!w || !w.visible || period() !== 'night' || !w.moving || state.flags['spotted_' + day()]) return;
    const night = state.outfitTags().includes('夜行'); const r = (night ? 1.5 : 2.5) * TS;
    if (Math.hypot(w.x - this.player.x, w.y - this.player.y) < r) {
      state.flags['spotted_' + day()] = true; const delta = -30 * (night ? 0.6 : 1) * 1;
      state.affection[w.def.id] += delta; events.push({ type: 'tail_spotted', delta });
      log(`跟踪被温行之发现：好感 ${delta}（提前一天进入 1-9 的钩子）`, 'ev'); toast('被温行之发现了！'); ev('tail_spotted', { delta });
    }
  }
  // ---- 怪物（明雷，只在后山石阶夜间）----
  syncFoxes() {
    this.foxes.forEach((f) => f.s.destroy()); this.foxes = [];
    if (period() !== (FOXCFG.slots[0] === '夜' ? 'night' : 'night')) return;
    const spots = [];
    for (let y = Math.ceil(zoneRect.y0); y < zoneRect.y1; y++) for (let x = Math.ceil(zoneRect.x0); x < zoneRect.x1; x++) if (walkable(x, y) && !(Math.abs(x - 30) < 3 && Math.abs(y - 8) < 3)) spots.push({ x, y });
    const cnt = prop(ZONE, 'count') ?? 1; const rnd = new Phaser.Math.RandomDataGenerator([`fox${day()}`]);
    for (let i = 0; i < cnt; i++) { const s = rnd.pick(spots); const sp = this.add.image(0, 0, 'fox').setOrigin(0.5, 1); this.foxes.push({ s: sp, x: s.x * TS + 16, y: s.y * TS + FEET, home: s, path: [], idle: 0, chase: 0, grace: 0 }); }
  }
  inZone(x, y) { return x >= zoneRect.x0 && x < zoneRect.x1 && y >= zoneRect.y0 && y < zoneRect.y1; }
  updateFoxes(dt, time) {
    let anyChase = false;
    for (const f of this.foxes) {
      const pd = Math.hypot(f.x - this.player.x, f.y - this.player.y) / TS;
      f.grace = Math.max(0, f.grace - dt);
      const pt = { x: Math.floor(this.player.x / TS), y: Math.floor(this.player.y / TS) };
      if (f.chase <= 0 && pd <= FOXAI.vision && this.inZone(pt.x, pt.y) && f.grace <= 0) f.chase = FOXAI.chaseSec;
      let target = null;
      if (f.chase > 0) { f.chase -= dt; if (this.inZone(pt.x, pt.y)) target = pt; anyChase = true; f.excl = true; } else f.excl = false;
      if (target) { if (!f.path.length || (f.repath = (f.repath || 0) - dt) < 0) { f.repath = 0.4; f.path = (aStar(W, H, walkable, { x: Math.floor(f.x / TS), y: Math.floor(f.y / TS) }, target) || []).slice(1); } }
      else if (!f.path.length) { f.idle -= dt; if (f.idle <= 0) { f.idle = 1 + Math.random() * 2; const rx = f.home.x + Phaser.Math.Between(-3, 3), ry = f.home.y + Phaser.Math.Between(-3, 3); if (walkable(rx, ry) && this.inZone(rx, ry)) f.path = (aStar(W, H, walkable, { x: Math.floor(f.x / TS), y: Math.floor(f.y / TS) }, { x: rx, y: ry }) || []).slice(1, 8); } }
      if (f.path.length) {
        const n = f.path[0], tx = n.x * TS + 16, ty = n.y * TS + FEET, sp = (f.chase > 0 ? 3.2 : 1.5) * TS * dt; const dx = tx - f.x, dy = ty - f.y, dist = Math.hypot(dx, dy);
        if (dist <= sp) { f.x = tx; f.y = ty; f.path.shift(); } else { f.x += dx / dist * sp; f.y += dy / dist * sp; }
        f.s.setFlipX(dx > 0);
      }
      f.s.setPosition(f.x, f.y).setDepth(f.y);
      if (!uiBlocked() && f.grace <= 0 && pd < 0.75) { this.battle(f); }
    }
    const ch = this.foxes.find((f) => f.excl);
    this.excl.setVisible(!!ch); if (ch) this.excl.setPosition(ch.x, ch.y - 30);
  }
  battle(f) {
    const detail = { enemy: FOXCFG.name, id: FOXCFG.id, enemyType: FOXCFG.type, tutorial: FOXCFG.tutorial, day: day(), period: period(), player: { x: Math.floor(this.player.x / TS), y: Math.floor(this.player.y / TS) } };
    log('进入回合制战斗：' + FOXCFG.name, 'ev'); toast('进入回合制战斗：' + FOXCFG.name);
    events.push({ type: 'battle:enter', ...detail }); ev('battle:enter', detail);
    f.grace = 3; f.chase = 0; f.path = [];   // 原型：无战斗，3 秒免疫后继续巡逻（monsters.json flee.graceSec）
    this.player.path = [];
  }
}

// ---------------- 启动 ----------------
function skipPeriod() { state.t = S.nextPeriodStart(state.t); }
const game = new Phaser.Game({
  type: Phaser.AUTO, parent: 'game', backgroundColor: '#10131a', pixelArt: true, antialias: false,
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight }, scene: MapScene,
});
$('b-skip').onclick = skipPeriod;
$('b-day').onclick = () => { state.t = day() * 1440 + 360; };
$('b-weather').onclick = () => { state.weather = state.weather === 'rain' ? 'sunny' : 'rain'; scene.assignAll(false); refreshHud(); log('天气：' + (state.weather === 'rain' ? '雨' : '晴')); };
$('b-wardrobe').onclick = () => wd.toggle();
$('b-sched').onclick = () => { const s = $('sched'); s.style.display = s.style.display === 'block' ? 'none' : 'block'; refreshHud(); };
$('b-flag').onclick = () => { state.flags.n1_4_done = true; state.flags.n1_6_done = true; toast('已设置 n1_4_done / n1_6_done：山门、后山出口解锁'); log('调试：解锁山门与后山出口'); };
$('b-pause').onclick = () => { state.paused = !state.paused; refreshHud(); };
// 调试/测试接口
window.__yx = {
  state, events, LOC, wardrobe,
  setTime(d, p) { state.t = (d - 1) * 1440 + ({ morning: 360, noon: 720, night: 1140 })[p]; },
  teleport(x, y) { const pl = scene.player; pl.x = x * TS + 16; pl.y = y * TS + FEET; pl.path = []; },
  snapNpcs() { scene.npcs.forEach((n) => { if (n.path.length) { const l = n.path[n.path.length - 1]; n.x = l.x * TS + 16; n.y = l.y * TS + FEET; n.path = []; if (n.hideOnArrive) n.visible = false; } }); },
  npcInfo() { return scene.npcs.map((n) => ({ id: n.def.id, name: n.def.name, visible: n.visible, loc: n.locId, table: n.tableName, tile: [Math.floor(n.x / TS), Math.floor(n.y / TS)], walking: n.path.length })); },
  playerTile() { return [Math.floor(scene.player.x / TS), Math.floor(scene.player.y / TS)]; },
  foxes() { return scene.foxes.map((f) => [Math.floor(f.x / TS), Math.floor(f.y / TS)]); },
  overview(on) { const c = scene.cameras.main; if (on) { c.stopFollow(); c.setZoom(Math.min(innerWidth / (W * TS), innerHeight / (H * TS))); c.centerOn(W * TS / 2, H * TS / 2); } else { c.setZoom(1.5); c.startFollow(scene.player.sprite, true, 0.15, 0.15); } },
  setWeather(w) { state.weather = w; scene.assignAll(false); },
  talkTo(id) { scene.talk(scene.npcs.find((n) => n.def.id === id)); },
  advance() { advanceDialog(); }, openWardrobe() { wd.open(); }, closeWardrobe() { wd.close(); },
  freeze(v) { state.frozen = v; },
};
