import { aStar } from './pathfind.js?v=71888d3b3f';
import * as S from './schedule.js?v=71888d3b3f';
import { Wardrobe, DIMS } from './wardrobe.js?v=71888d3b3f';
import * as B from './battle-core.js?v=71888d3b3f';
import { runBattleUI } from './battle-ui.js?v=71888d3b3f';
import { findTriggerable, bossBattleOpts } from './battle-gate.js?v=71888d3b3f';
import { adaptNpcs, flagOf, NODE_LOCMAP, sceneLines } from './story.js?v=71888d3b3f';
import { Appearance } from './appearance.js?v=71888d3b3f';
import { V } from './ver.js?v=71888d3b3f';
import { SPR_SCALE, SPR_OY, setupNpcTextures, rebuildPlayerTex, npcBustCss, mountLinBust, loadChibiChars, moodOf } from './chibi.js?v=71888d3b3f';
import { createHairPicker } from './hair-picker.js?v=71888d3b3f';
import { Interiors } from './interiors.js?v=71888d3b3f';
import { isTouch, dpr, joy, initTouch } from './touch.js?v=71888d3b3f';

const TS = 32, FEET = 24;                       // 一格 32px；脚底在格内 y+24
const q = new URLSearchParams(location.search);
const CLOCK_SPEED = +(q.get('speed') || 6);      // 现实 1 秒 = 游戏 6 分钟
const $ = (id) => document.getElementById(id);
const getJSON = (u) => fetch(V(u)).then((r) => r.json());
const tryJSON = (u) => fetch(V(u)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const prop = (o, n) => (o.properties || []).find((p) => p.name === n)?.value;

// ---------------- 数据加载（story 优先，缺失则用地图自带降级数据）----------------
const STORY_BASE = q.get('story') || '../data/story/';
const [mapJson, npcLocal, dlg, aff, mons, loadout, realmsCfg, elementsCfg, skillsCfg, weaponsCfg, zonesCfg] = await Promise.all([
  getJSON('assets/tiles/waimen.json'), getJSON('data/npcs.json'), getJSON('data/dialogues.json'), getJSON('data/config/affinity.json'),
  getJSON('data/config/monsters.json'), getJSON('data/loadout.json'), getJSON('data/config/realms.json'), getJSON('data/config/elements.json'),
  getJSON('data/config/skills.json'), getJSON('data/config/weapons.json'), getJSON('data/config/zones.json')]);
const [sNpcs, sNodes, sDlg, sLoc] = await Promise.all(['npcs', 'chapter1_nodes', 'chapter1_dialogue', 'locations'].map((f) => tryJSON(`${STORY_BASE}${f}.json`)));
const useStory = !!(sNpcs && sNodes && sDlg);
const nodesData = useStory ? sNodes : await getJSON('data/fallback/chapter1_nodes.json');
const scenesData = useStory ? sDlg : await getJSON('data/fallback/chapter1_dialogue.json');
const warns = [];
const npcData = useStory ? adaptNpcs(sNpcs, npcLocal, nodesData.nodes, (w) => warns.push(w)) : npcLocal;
const battleCfg = { realms: realmsCfg, elements: elementsCfg, skills: skillsCfg, weapons: weaponsCfg, monsters: mons };
const wardrobe = await Wardrobe.load();
const chibiChars = await loadChibiChars();       // 7 位角色参数卡 + 表情键映射
const appearance = await Appearance.load();       // 发型/发色（data/hair.json；localStorage: yxwd.appearance）
const interiorData = await Interiors.load(getJSON);     // 室内图（data/interiors.json）
for (const n of npcData.npcs) {
  const a = aff.npcs.find((x) => x.id === n.id);
  if (a) Object.assign(n, { relation: a.relation, personality: a.personality, likes: a.likes, dislikes: a.dislikes, qi: a.qi, initial: a.initial });
  if (n.romanceable == null) n.romanceable = !!a && a.romanceable !== false && !!a.arcs;
}
const W = mapJson.width, H = mapJson.height;
const layer = (n) => mapJson.layers.find((l) => l.name === n);
const collideGids = new Set(mapJson.tilesets[0].tiles.filter((t) => (t.properties || []).some((p) => p.name === 'collides' && p.value)).map((t) => t.id + 1));
const blocked = layer('objects').data.map((g) => collideGids.has(g));
const walkable = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !blocked[y * W + x];
const DIRT = mapJson.tilesets[0].tiles ? 4 : 4;        // tileset 第 4 个是 dirt（小路）
const groundData = layer('ground').data;
const stepCost = (x, y) => (groundData[y * W + x] === DIRT ? 0.5 : 1);
const tileOf = (o) => ({ x: Math.floor(o.x / TS), y: Math.floor(o.y / TS) });
const LOC = {};
for (const o of layer('locations').objects) LOC[prop(o, 'id')] = { ...tileOf(o), name: o.name, kind: prop(o, 'kind'), spots: prop(o, 'spots') ? JSON.parse(prop(o, 'spots')) : null };
if (sLoc) for (const l of sLoc.locations) { const m = Object.entries(NODE_LOCMAP).find(([k]) => k === l.id)?.[1]; const L = LOC[m === 'dorm_room' ? 'dorm' : m]; if (L && (L.x !== l.entry[0] || L.y !== l.entry[1])) warns.push(`地点 ${l.id} 入口 ${l.entry} 与地图 ${L.x},${L.y} 不一致`); }
const TRIGGERS = layer('triggers').objects.filter((o) => o.type === 'trigger' && !['patrol_bell', 'sword_sheath'].includes(prop(o, 'id'))).map((o) => ({ ...tileOf(o), name: o.name, id: prop(o, 'id'), mode: prop(o, 'mode'), cond: JSON.parse(prop(o, 'cond') || '{}'), done: false }));
const EXIT_STORY = { exit_town: 'shan_men', exit_hill: 'houshan_daokou' };
const EXITS = layer('triggers').objects.filter((o) => o.type === 'exit').map((o) => ({ ...tileOf(o), name: o.name, id: prop(o, 'id'), target: prop(o, 'target'), unlockFlag: prop(o, 'unlockFlag'), hint: prop(o, 'lockedHint'), radius: prop(o, 'radius') }));
// 遇敌区：优先用小胡桃 zones.json（外门 houshan_steps），缺失则用地图 zones 层
const zj = zonesCfg.zones.find((z) => z.id === 'houshan_steps');
const ZONE = layer('zones').objects[0];
const zoneRect = zj ? { x0: zj.rect.x[0], y0: zj.rect.y[0], x1: zj.rect.x[1] + 1, y1: zj.rect.y[1] + 1 } : { x0: ZONE.x / TS, y0: ZONE.y / TS, x1: (ZONE.x + ZONE.width) / TS, y1: (ZONE.y + ZONE.height) / TS };
const FOXCFG = mons.monsters.find((m) => m.id === 'shandao_yehu');
const FOXAI = mons.ai['小怪'];
const FOXCOUNT = Math.max(1, Math.round((zj?.spawns?.[0]?.max ?? 1) * (zonesCfg.nightSpawnMul ?? 1)));   // max × 夜间倍率（1×1.5→2）

// ---------------- 状态 ----------------
const state = {
  t: 6 * 60, weather: q.get('weather') || 'sunny', flags: {}, affection: {}, gainedToday: {}, talkedDay: {}, paused: false, frozen: false,
  realm: loadout.player.realm, xp: 0, lingshi: loadout.player.lingshi, xinjing: loadout.player.xinjing, hpPct: 1, items: [], followers: [],
  battles: 0, nodesDone: [], storySource: useStory ? 'story' : 'fallback', warns,
  outfitTags: () => wardrobe.stats().tags,
};
for (const n of npcData.npcs) state.affection[n.id] = n.initial ?? 0;
const day = () => S.dayOf(state.t), period = () => S.periodOf(state.t);
const ctxFor = (npcId) => ({ day: day(), period: period(), weather: state.weather, moon: S.moonPhase(day()), flags: state.flags, affection: state.affection, npcId });
const ev = (name, detail) => { window.dispatchEvent(new CustomEvent('yxwd:' + name, { detail })); game.events.emit(name, detail); };
const events = [];
// 室内 + 存档（src/interiors.js）：启动时若有存档，先把状态写回 state
const IC = new Interiors(interiorData.reg, interiorData.jsons, { W, H, walkable, spawn: tileOf(layer('spawns').objects[0]) },
  { state, q, events, ev: (n, d) => ev(n, d), log: (m, c) => log(m, c), toast: (m) => toast(m), dayOf: S.dayOf, periodOf: S.periodOf,
    openDialog: (lines) => openDialog(lines, null, { meta: false }), openWardrobe: () => wd.open() });
IC.bootLoad();
const PW = () => IC.cur;     // 玩家当前所在地图的碰撞网格（外门或室内）；NPC/怪物始终用外门的 walkable

// ---------------- UI ----------------
function log(msg, cls) { const d = document.createElement('div'); d.textContent = msg; if (cls) d.className = cls; const L = $('log'); L.appendChild(d); while (L.children.length > 7) L.firstChild.remove(); }
let toastTimer; function toast(m) { const t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.style.display = 'none'), 2600); }
const stageOf = (v) => aff.stages.find((s) => v >= s.min && v <= s.max);
function heartsText(v) {
  if (v < 0 && stageOf(v).name === '敌视') return '💔 敌视';
  const n = Math.min(5, Math.floor(Math.max(0, v) / aff.heartEvery));
  return '♥'.repeat(n) + '♡'.repeat(5 - n);
}
const realmName = (id) => realmsCfg.realms.find((r) => r.id === id)?.name ?? id;
function clockText() { const m = S.minuteOfDay(state.t); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0'); }
function refreshHud() {
  $('day').textContent = day(); $('period').textContent = S.PERIOD_NAME[period()]; $('clock').textContent = clockText();
  $('weather').textContent = state.weather === 'rain' ? '雨' : '晴';
  $('b-pause').textContent = state.paused ? '继续时钟' : '暂停时钟';
  const r = realmsCfg.realms.find((x) => x.id === state.realm);
  $('stats').textContent = `${r.name} · 修为 ${state.xp}/${r.xpToNext} · 气血 ${Math.round(state.hpPct * 100)}% · 灵石 ${state.lingshi} · 心境 ${state.xinjing} · 剧情:${state.storySource}`;
  if ($('sched').style.display === 'block') renderSched();
}
let scene;
function renderSched() {
  const rows = scene.npcs.map((n) => `<tr><td>${n.def.name}${n.follow ? '（同行）' : ''}</td><td>${n.tableName}</td><td>${n.visible ? (n.path.length ? '→' : '') : '（不在图上）'}${n.locName}</td><td>${heartsText(state.affection[n.def.id])} ${state.affection[n.def.id]}</td></tr>`).join('');
  $('sched').innerHTML = `<b>NPC 日程（优先级 ${npcData.priority.join(' > ')}）</b><table><tr><td>NPC</td><td>当前日程表</td><td>位置</td><td>好感</td></tr>${rows}</table>`;
}
const uiBlocked = () => dialogOpen || battleOpen || $('wardrobe').style.display === 'block' || $('hairpicker').style.display === 'block';

// ---------------- 对话 / 剧情场景 ----------------
let dialogOpen = false, battleOpen = false, dlgState = null;
const npcByDef = (id) => scene?.npcs.find((n) => n.def.id === id);
// 对话半身像（Q版）：说话人显示自己的脸。NPC=assets/portraits/bust_*.png；林晚=按发型/发色合成
const npcPortrait = (sprite, filter, mood) => { $('npc-portrait').style.cssText = npcBustCss(sprite, filter, mood); };
let linMood = null, exprOn = false;
appearance.onChange(() => { if (dialogOpen) mountLinBust(appearance, $('dlg-pl'), linMood); });
// 表情差分：设定卡表情键 → 半身像（剧情行 expr 字段；调试：__yx.setExpr('lin_wan'|npc sprite, key)）
function setBustExpr(who, key) {
  if (who === 'lin_wan' || who === 'linwan') { linMood = moodOf(chibiChars, 'linwan', key); mountLinBust(appearance, $('dlg-pl'), linMood); }
  else { const sp = who; npcPortrait(sp, undefined, moodOf(chibiChars, sp, key)); }
}
function openDialog(lines, npc, opts = {}) {
  dialogOpen = true; dlgState = { lines, i: 0, npc, choices: opts.choices || null, onEnd: opts.onEnd, meta: opts.meta !== false && !!npc, cur: npc };
  $('dialog').style.display = 'block'; $('dlg-choices').style.display = 'none';
  linMood = null; exprOn = false; mountLinBust(appearance, $('dlg-pl'));
  $('dlg-pr').style.display = npc ? 'flex' : 'none'; if (npc) npcPortrait(npc.def.sprite);
  showLine();
}
function showLine() {
  const st = dlgState, l = st.lines[st.i];
  // 立绘：lin_wan=分层换装；NPC=对应小人；mirror_woman=镜中人（林晚精灵反色）；未知 id 保持上一位
  if (l.sp && l.sp !== 'lin_wan' && l.sp !== 'narrator' && l.sp !== 'stage') {
    const nd = npcByDef(l.sp);
    if (nd) { st.cur = nd; $('dlg-pr').style.display = 'flex'; npcPortrait(nd.def.sprite); }
    else if (l.sp === 'mirror_woman') { st.cur = { def: { name: l.s, sprite: 'linwan' } }; $('dlg-pr').style.display = 'flex'; npcPortrait('linwan', 'invert(1) hue-rotate(200deg) opacity(.85)'); }
  }
  $('dlg-name').textContent = l.s || ''; $('dlg-text').textContent = l.t;
  if (l.expr || exprOn) {      // 表情差分（可选字段 expr）：说话人换表情，另一方/无 expr 的行回到默认表情
    exprOn = !!l.expr; const isLin = l.sp === 'lin_wan' || l.s === '林晚', sp = st.cur && st.cur.def && st.cur.def.sprite;
    setBustExpr('lin_wan', isLin ? l.expr : null); if (sp && l.sp !== 'mirror_woman') setBustExpr(sp, isLin ? null : l.expr);
  }
  $('dlg-text').style.fontStyle = l.sp === 'stage' ? 'italic' : 'normal'; $('dlg-text').style.color = l.sp === 'stage' ? '#b9c3de' : '#fff';
  const spk = l.sp === 'lin_wan' || l.s === '林晚';
  $('dlg-pl').classList.toggle('dim', !spk); $('dlg-pr').classList.toggle('dim', spk || !st.cur || l.s !== st.cur.def.name);
  const last = st.i === st.lines.length - 1;
  $('dlg-meta').innerHTML = st.meta && st.npc ? metaHtml(st.npc) : '';
  const ch = $('dlg-choices');
  if (last && st.choices) {
    ch.style.display = 'flex'; ch.innerHTML = '';
    st.choices.forEach((c, i) => { const b = document.createElement('button'); b.textContent = `${i + 1}. ${c.text}`; b.onclick = (e) => { e.stopPropagation(); pickChoice(i); }; ch.appendChild(b); });
    $('dlg-hint').textContent = isTouch() ? '点选项选择' : '按 1 / 2 或点击选择';
  } else { ch.style.display = 'none'; $('dlg-hint').textContent = isTouch() ? (last ? '轻点 结束 ▾' : '轻点 继续 ▾') : (last ? 'E / 空格 / 点击 结束' : 'E / 空格 / 点击 继续'); }
}
function metaHtml(npc) {
  const id = npc.def.id, v = state.affection[id], st = stageOf(v);
  const f = wardrobe.factors(npc.def, npc.locId);
  return `好感 <b>${heartsText(v)}</b> ${v} / 300（${st.name}，每 ${aff.heartEvery} 点一颗心） · 今日穿搭：魅力 ${f.charm}，审美×${f.aes.toFixed(2)}，场合×${f.occF}，气机×${f.qiF} → 对话好感 +${f.gain}`;
}
function pickChoice(i) {
  const st = dlgState, c = st.choices[i]; if (!c) return;
  applyEffects(c.effects || {}); events.push({ type: 'choice', text: c.text });
  st.choices = null;
  const after = (c.after || []).map((l) => ({ sp: l.speaker, s: speakerOf(l.speaker), t: l.speaker === 'stage' ? `【${l.text}】` : l.text }));
  if (after.length) { st.lines = after; st.i = 0; showLine(); } else finishDialog();
}
function advanceDialog() {
  if (!dialogOpen) return;
  if (dlgState.i < dlgState.lines.length - 1) { dlgState.i++; showLine(); return; }
  if (dlgState.choices) return;     // 等待选择
  finishDialog();
}
function finishDialog() {
  const { npc, onEnd, meta } = dlgState; closeDialog();
  if (npc && meta) giveTalkAffection(npc);
  if (onEnd) onEnd();
}
function closeDialog() { dialogOpen = false; $('dialog').style.display = 'none'; $('dlg-pl').innerHTML = ''; if (scene) scene.bumpCooldown = scene.time.now + 1500; }
function giveTalkAffection(npc) {
  const id = npc.def.id, d = day();
  if (state.talkedDay[id] === d || state.affection[id] < -60) return;
  state.talkedDay[id] = d;
  const f = wardrobe.factors(npc.def, npc.locId);
  const used = state.gainedToday[id]?.day === d ? state.gainedToday[id].v : 0;
  const gain = Math.min(f.gain, aff.dailyCapPerNpc - used);
  addAffection(id, gain, true); state.gainedToday[id] = { day: d, v: used + gain };
}
function addAffection(id, v, quiet) {
  if (state.affection[id] == null) return;
  state.affection[id] = Math.max(-300, Math.min(300, Math.round((state.affection[id] + v) * 10) / 10));
  const nm = npcData.npcs.find((n) => n.id === id)?.name || id;
  toast(`${nm} 好感 ${v >= 0 ? '+' : ''}${v} → ${state.affection[id]} ${heartsText(state.affection[id])}`); log(`好感：${nm} ${v >= 0 ? '+' : ''}${v}（${state.affection[id]}）`);
  events.push({ type: 'affection', id, gain: v, value: state.affection[id] });
}
const speakerOf = (id) => (id === 'narrator' ? '旁白' : id === 'stage' ? '' : id === 'lin_wan' ? '林晚' : id === 'mirror_woman' ? '镜中人' : npcData.npcs.find((n) => n.id === id)?.name || id);
const sLines = (arr) => arr.map((l) => ({ sp: l.speaker, s: speakerOf(l.speaker), t: l.speaker === 'stage' ? `【${l.text}】` : l.text }));

function titleCard(t) { const el = $('titlecard'); el.textContent = t; el.style.display = 'flex'; setTimeout(() => (el.style.display = 'none'), 2400); }
function applyEffects(e) {
  if (e.xinjing) { state.xinjing = Math.max(0, Math.min(100, state.xinjing + e.xinjing)); log(`心境 ${e.xinjing > 0 ? '+' : ''}${e.xinjing}`); }
  for (const [id, v] of Object.entries(e.affinity || {})) addAffection(id, v);
  for (const k of ['item', 'item2']) if (e[k] && !state.items.includes(e[k])) { state.items.push(e[k]); log(`获得「${e[k]}」`, 'ev'); toast(`获得「${e[k]}」`); }
  if (e.loseItem) { state.items = state.items.filter((i) => i !== e.loseItem); log(`交出了「${e.loseItem}」`); }
  if (e.clue) { state.flags['clue:' + e.clue] = true; if (/白色丝线/.test(e.clue)) state.flags.clue_thread = true; log(`线索 +1：${e.clue}`, 'ev'); toast(`线索 +1：${e.clue}`); }
  if (e.flag) state.flags[e.flag] = true; if (e.route) state.flags['route:' + e.route] = true;
  if (e.unlockBranch) state.flags['branch:' + e.unlockBranch] = true;
  if (e.unlockExit) { state.flags['exit:' + e.unlockExit] = true; log(`出口开放：${e.unlockExit}`, 'ev'); }
  if (e.realmBoost) { const to = 'lianqi' + e.realmBoost[1]; if (realmsCfg.realms.findIndex((r) => r.id === to) > realmsCfg.realms.findIndex((r) => r.id === state.realm)) { state.realm = to; log(`境界提升：${realmName(to)}`, 'ev'); } }
  if (e.memoryFragment) { state.flags['memory:' + e.memoryFragment] = true; log(`记忆碎片：${e.memoryFragment}`, 'ev'); }
  if (e.titleCard) titleCard(e.titleCard);
}
// ---- 节点 / 场景 ----
const nodes = nodesData.nodes;
const sceneOf = (id) => scenesData.scenes.find((s) => s.id === id);
const nodeDone = (n) => !!state.flags[flagOf(n.id)];
function completeNode(n, note) {
  state.flags[flagOf(n.id)] = true; state.nodesDone.push(n.id);
  const { item, item2, ...rest } = n.effects || {}; const eff = { ...rest }; delete eff.tutorialBattle; delete eff.boss; delete eff.companionChoice; delete eff.xinmoCheck; delete eff.realmCap;
  applyEffects(eff); log(`节点 ${n.id}「${n.title}」完成${note || ''}`, 'ev'); events.push({ type: 'node', id: n.id }); ev('node', { id: n.id });
}
function playScene(n, opts = {}) {
  const sc = sceneOf(n.id); if (!sc) { completeNode(n, '（无场景）'); return; }
  scene.player.path = []; log(`节点 ${n.id}「${n.title}」`, 'ev'); events.push({ type: 'scene', id: n.id });
  if (n.effects?.item) applyEffects({ item: n.effects.item });
  let raw;
  if (sc.variants) { const key = opts.variant || (n.id === '1-7' ? (state.xinjing < 30 ? 'fail' : 'success') : Object.keys(sc.variants)[0]); raw = sc.variants[key].lines; }
  else raw = sc.lines || [];
  let lines = sLines(raw);
  if (sc.companionLines) { const key = opts.companion ?? state.followers[0] ?? 'none'; lines = lines.concat(sLines(sc.companionLines[key] || sc.companionLines.none || [])); }
  const finish = () => {
    const after = () => { if (sc.end) applyEffects(sc.end); completeNode(n); };
    const bossId = n.effects?.boss, tut = n.effects?.tutorialBattle;
    if (bossId) {
      const bo = bossBattleOpts(n, { day: day(), period: period(), tile: [Math.floor(scene.player.x / TS), Math.floor(scene.player.y / TS)], done: new Set(state.nodesDone), flags: state.flags });
      startBattle({ ...(bo || { monsterId: `${bossId}_boss`, firstStrike: 'front', earlyReveal: !!state.flags.wen_exposed }), title: '温行之' }).then((r) => {
        if (r.result === 'win') { const rest = sc.after ? sLines(sc.after) : []; if (rest.length) openDialog(rest, null, { onEnd: after }); else after(); }
      });
    } else if (tut) {
      after(); startBattle({ monsterId: tut, firstStrike: 'ambush', title: '教学战 · 山道野狐', realm: 'lianqi2' });
    } else if (sc.after && !sc.variants) { openDialog(sLines(sc.after), null, { onEnd: after }); } else after();
  };
  openDialog(lines.length ? lines : [{ sp: 'stage', s: '', t: '……' }], null, { choices: sc.choices, onEnd: finish, meta: false });
}
// 衣橱
const wd = {
  open() { $('wardrobe').style.display = 'block'; this.render(); },
  close() { $('wardrobe').style.display = 'none'; },
  toggle() { $('wardrobe').style.display === 'block' ? this.close() : (dialogOpen || battleOpen || this.open()); },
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
const hp = createHairPicker(appearance, { canOpen: () => !(dialogOpen || battleOpen) });
window.openHairPicker = () => hp.open();      // 供房间内「衣柜」交互点调用（feat/interiors）：打开发型面板；外观只读写 localStorage yxwd.appearance
$('b-hair').onclick = () => hp.toggle();

// ---------------- 战斗（界面 + 与地图的衔接；规则全部在 battle-core.js）----------------
async function startBattle({ monsterId, firstStrike = 'front', realm, title, earlyReveal, seed, playerHpPct }) {
  battleOpen = true; scene.player.path = []; $('fade').style.opacity = 1;
  await new Promise((r) => setTimeout(r, 300));       // 0.3 秒淡出（小胡桃：碰怪淡出再进战斗）
  $('fade').style.opacity = 0;
  const comps = state.followers.map((id) => ({ id, name: npcData.npcs.find((n) => n.id === id).name, realm: loadout.companions[id].realm, element: aff.npcs.find((a) => a.id === id)?.qi, skills: loadout.companions[id].skills }));
  const opts = { player: { name: '林晚', realm: state.realm, xinfa: loadout.player.xinfa, skills: loadout.player.skills, weapon: loadout.player.weapon, hpPct: playerHpPct ?? state.hpPct },
    companions: comps, enemies: [{ id: monsterId, realm }], firstStrike, env: { night: period() === 'night', fullMoon: S.moonPhase(day()) === 'full' }, earlyReveal, rng: seed != null ? B.mulberry32(seed) : Math.random };
  const b = B.createBattle(battleCfg, opts);
  const { res } = await runBattleUI(b, { title: title || b.units.find((u) => u.side === 'enemy').name, realmName });
  battleOpen = false; state.battles++;
  const p = b.units.find((u) => u.isPlayer); state.hpPct = Math.max(0.05, p.hp / p.maxHp);
  const out = { ...res, monsterId, companions: comps.map((c) => c.id) };
  events.push({ type: 'battle:end', ...out }); ev('battle:end', out);
  if (res.result === 'win') {
    state.xp += res.xp; levelUp(); if (monsterId === 'shandao_yehu') state.flags.first_battle_done = true;
    log(`战斗胜利，修为 +${res.xp}`, 'ev');
  } else if (res.result === 'lose') await applyDefeat(res, comps);
  if (state.battles >= mons.battlesPerSlotBeforeAdvance && state.battlesPeriod >= mons.battlesPerSlotBeforeAdvance) { toast('连战太久，时间过去了一个时段'); skipPeriod(); }
  state.battlesPeriod = (state.battlesPeriod || 0) + 1;
  return out;
}
function levelUp() {
  for (;;) {
    const i = realmsCfg.realms.findIndex((r) => r.id === state.realm), r = realmsCfg.realms[i], nx = realmsCfg.realms[i + 1];
    if (!r.xpToNext || state.xp < r.xpToNext || !nx || nx.major !== r.major) break;   // 大境界突破需要筑基丹，原型不做
    state.xp -= r.xpToNext; state.realm = nx.id; log(`境界提升：${nx.name}`, 'ev'); toast(`境界提升：${nx.name}`);
  }
}
async function applyDefeat(res, comps) {
  $('fade').textContent = '你昏了过去……'; $('fade').style.opacity = 1; await new Promise((r) => setTimeout(r, 400));
  state.lingshi = Math.round(state.lingshi * (1 - res.lingshiLoss)); state.xinjing = Math.max(0, state.xinjing + res.xinjing);
  state.hpPct = 1;
  if (IC.indoors) IC.setMap('outer', LOC.dorm.x, LOC.dorm.y, 'down', { save: false, reason: 'defeat' });
  const L = LOC.dorm; scene.player.x = L.x * TS + 16; scene.player.y = L.y * TS + FEET; scene.player.path = [];
  if (comps.length) addAffection(comps[0].id, res.companionCarryAffinity);   // 有同伴在场：被背回，同伴好感 +5
  if (res.advanceSlot) skipPeriod();
  log(`战败：在外门居所醒来。灵石 −${Math.round(res.lingshiLoss * 100)}%（余 ${state.lingshi}），心境 ${res.xinjing}（余 ${state.xinjing}）`, 'ev');
  events.push({ type: 'defeat_wake', lingshi: state.lingshi, xinjing: state.xinjing });
  scene.nudge = true; refreshHud();
  await new Promise((r) => setTimeout(r, 1800)); $('fade').style.opacity = 0; $('fade').textContent = '';
  toast(`在外门居所醒来。灵石 −${Math.round(res.lingshiLoss * 100)}%，心境 ${res.xinjing}`);
}

// ---------------- Phaser 场景 ----------------
class MapScene extends Phaser.Scene {
  constructor() { super('map'); }
  preload() {
    this.load.tilemapTiledJSON('map', V('assets/tiles/waimen.json'));
    this.load.image('tiles', V('assets/tiles/tileset.png'));
    for (const k of npcData.npcs.map((n) => n.sprite)) this.load.spritesheet(k, V(`assets/sprites/${k}.png`), { frameWidth: 64, frameHeight: 80 });
    const fbs = appearance.d.fallback && appearance.d.fallback.sheet; if (fbs) this.load.spritesheet('linwan_fb', V('assets/' + fbs), { frameWidth: 64, frameHeight: 80 });   // 预烘焙默认林晚（合成自检不过时用）
    this.load.image('fox', V('assets/sprites/fox.png'));
    IC.preload(this);
  }
  create() {
    scene = this; window.__scene = this;
    const map = this.make.tilemap({ key: 'map' });
    const ts = map.addTilesetImage('tileset', 'tiles');
    const outerLayers = [map.createLayer('ground', ts).setDepth(-2), map.createLayer('objects', ts).setDepth(1)], outerDeco = [];
    const lblStyle = { fontFamily: 'Noto Sans CJK SC, sans-serif', fontSize: '14px', color: '#fff', stroke: '#101828', strokeThickness: 4 };
    const roofLbl = { watch: [0, -2.4], elder: [0, -2.4], library: [0, -2.4], enforce: [0, -2.4], pill: [0, -2.4], canteen: [0, -2.4], dorm: [0, -2.4], plaza: [0, -2.8], steps: [0, -1.5], moon_cliff: [0, -1], gate: [0, 1.2], trail: [-3, 0] };
    for (const id in roofLbl) { const L = LOC[id]; outerDeco.push(this.add.text((L.x + roofLbl[id][0] + .5) * TS, (L.y + roofLbl[id][1] + .5) * TS, id === 'gate' ? '山门 ▼ 青石镇' : id === 'trail' ? '后山道口 ▶' : L.name, lblStyle).setOrigin(0.5).setDepth(9000)); }
    setupNpcTextures(this, npcData.npcs.map((n) => n.sprite));   // Q版：NPC 图集线性过滤 + 四向动画（林晚的由 rebuildPlayerTex 合成）
    const sp = tileOf(layer('spawns').objects[0]);
    this.player = { tex: null, sprite: this.add.sprite(0, 0, npcData.npcs[0].sprite, 0).setOrigin(0.5, SPR_OY).setScale(SPR_SCALE), dir: 'down', path: [], x: sp.x * TS + 16, y: sp.y * TS + FEET, blockT: 0, goal: null };
    this.marker = this.add.circle(0, 0, 6, 0xffe29a, .8).setDepth(8000).setVisible(false);
    this.npcs = npcData.npcs.map((def) => {
      const sprite = this.add.sprite(0, 0, def.sprite, 0).setOrigin(0.5, SPR_OY).setScale(SPR_SCALE);
      const label = this.add.text(0, 0, def.name, { fontFamily: 'Noto Sans CJK SC', fontSize: '12px', color: '#ffe29a', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(9500);
      return { def, sprite, label, x: 0, y: 0, path: [], visible: false, dir: 'down', locId: def.home, locName: '', tableName: '', tableId: '', hideOnArrive: false, wait: 0, ghost: 0, follow: false, dest: null, repathT: 0 };
    });
    rebuildPlayerTex(this, this.player, appearance); appearance.onChange(() => rebuildPlayerTex(this, this.player, appearance));
    this.foxes = [];
    this.excl = this.add.text(0, 0, '！', { fontSize: '18px', color: '#ff5555', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(9600).setVisible(false);
    this.cameras.main.setBounds(0, 0, W * TS, H * TS).setZoom(baseZoom() * dpr()).startFollow(this.player.sprite, true, 0.15, 0.15);
    this.cameras.main.roundPixels = true;
    this.scale.on('resize', () => this.cameras.main.setZoom(baseZoom() * dpr()));
    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,E,SPACE,ENTER,C,T,TAB,F,H,ONE,TWO');
    this.input.keyboard.addCapture('TAB,SPACE,UP,DOWN,LEFT,RIGHT');
    for (const k of ['E', 'SPACE', 'ENTER']) this.keys[k].on('down', () => this.onAction());
    this.keys.ONE.on('down', () => dialogOpen && dlgState.choices && pickChoice(0));
    this.keys.TWO.on('down', () => dialogOpen && dlgState.choices && pickChoice(1));
    this.keys.C.on('down', () => wd.toggle());
    this.keys.H.on('down', () => hp.toggle());
    this.keys.T.on('down', () => !uiBlocked() && skipPeriod());
    this.keys.F.on('down', () => !uiBlocked() && this.toggleFollow());
    this.keys.TAB.on('down', () => $('b-sched').click());
    this.input.on('pointerdown', (p) => {
      if (dialogOpen) { if (!dlgState.choices) advanceDialog(); return; }
      if (uiBlocked() || state.frozen) return;
      const w = this.cameras.main.getWorldPoint(p.x, p.y); this.clickMove(Math.floor(w.x / TS), Math.floor(w.y / TS));
    });
    $('dialog').onclick = () => advanceDialog();
    this.tint = this.add.rectangle(0, 0, 4000, 4000, 0x0a1440, 0).setScrollFactor(0).setDepth(9999).setOrigin(0);
    this.bumpCooldown = 0; this.lastPeriod = null; this.lastDay = null; this.exitCool = {};
    this.assignAll(true); this.lastPeriod = period(); this.lastDay = day();
    this.syncFoxes();
    for (const n of this.npcs) if (state.followers.includes(n.def.id)) { n.follow = true; n.visible = true; n.x = this.player.x; n.y = this.player.y; }
    IC.create(this, outerLayers, outerDeco);
    log(`进入青云宗外门。晨，守山哨。（剧情数据：${state.storySource}）`);
    if (warns.length) console.warn('story 适配警告', warns);
    const sel = $('node-pick'); sel.innerHTML = nodes.map((n) => `<option value="${n.id}">${n.id} ${n.title}</option>`).join('');
    refreshHud();
  }

  // ---- 日程分配 ----
  assignAll(initial) { this.npcs.forEach((n) => this.assign(n, initial)); }
  assign(n, initial) {
    if (n.follow) return;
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
      n.hideOnArrive = true; n.dest = dest; n.path = this.route(n, [], dest); return;
    }
    n.hideOnArrive = false;
    if (loc === 'dorm_room') { const spots = LOC.dorm.spots; const s = spots[(day() * 7 + n.def.id.length) % spots.length]; dest = { x: s[0], y: s[1] }; loc = 'dorm'; }
    else dest = LOC[loc];
    n.locId = loc; n.locName = LOC[loc]?.name ?? loc;
    if (loc === 'dorm' && slot.loc === 'dorm_room') n.locName = '外门居所（受害者房）';
    n.dest = dest;
    if (initial || !n.visible) {
      const from = initial ? dest : LOC.gate;
      n.x = from.x * TS + 16; n.y = from.y * TS + FEET; n.visible = true;
      n.path = initial ? [] : this.route(n, slot.via, dest);
    } else n.path = this.route(n, slot.via, dest);
  }
  route(n, via, dest, obst) {
    const free = obst ? (x, y) => walkable(x, y) && !obst.has(y * W + x) : walkable;
    let cur = { x: Math.floor(n.x / TS), y: Math.floor(n.y / TS) };
    const out = [];
    for (const p of [...via.map(([x, y]) => ({ x, y })), { x: dest.x, y: dest.y }]) {
      const seg = aStar(W, H, free, cur, p, stepCost); if (!seg) continue;
      out.push(...seg.slice(1)); cur = p;
    }
    return out;
  }
  clickMove(tx, ty) {
    const from = { x: Math.floor(this.player.x / TS), y: Math.floor(this.player.y / TS) }, m = PW();
    const go = (gx, gy) => {
      const p = aStar(m.W, m.H, m.walkable, from, { x: gx, y: gy });
      if (!p) return false;
      this.player.path = p.slice(1); this.player.goal = { x: gx, y: gy }; this.player.enterGoal = null; this.marker.setPosition(gx * TS + 16, gy * TS + 16).setVisible(true); return true;
    };
    if (!m.walkable(tx, ty) && IC.clickBuilding(tx, ty, go)) return;     // 点建筑 → 走到门口进门
    if (!go(tx, ty)) this.marker.setVisible(false);
  }
  // ---- 实体碰撞（玩家 / NPC 互相不穿过；只阻止"靠近"，不会卡死）----
  others(self) { const o = []; if (IC.indoors) { if (self === this.player) return o; } else if (self !== this.player) o.push(this.player); for (const n of this.npcs) if (n.visible && n !== self) o.push(n); return o; }
  hits(self, nx, ny) {
    const cx = self.x, cy = self.y;
    for (const e of this.others(self)) { const dn = Math.hypot(e.x - nx, e.y - ny); if (dn < 18 && dn < Math.hypot(e.x - cx, e.y - cy)) return e; }
    return null;
  }
  obstTiles(self) { const s = new Set(), w = self === this.player ? PW().W : W; for (const e of this.others(self)) s.add(Math.floor(e.y / TS) * w + Math.floor(e.x / TS)); return s; }
  canStand(x, y) {
    for (const [dx, dy] of [[-8, -6], [8, -6], [-8, 3], [8, 3]]) if (!PW().walkable(Math.floor((x + dx) / TS), Math.floor((y + dy) / TS))) return false;
    return true;
  }
  update(time, delta) {
    const dt = delta / 1000;
    if (!state.paused && !uiBlocked() && !state.frozen) state.t += dt * CLOCK_SPEED;
    const d = day(), p = period();
    this.tint.setFillStyle(p === 'night' ? 0x0a1440 : state.weather === 'rain' ? 0x303840 : 0x000000, p === 'night' ? 0.38 : state.weather === 'rain' ? 0.25 : 0);
    if (p !== this.lastPeriod || d !== this.lastDay) { this.lastPeriod = p; this.lastDay = d; this.onPeriodChange(); }
    if (!uiBlocked()) this.movePlayer(dt, time);
    if (!battleOpen) { this.npcs.forEach((n) => (!IC.indoors || !n.follow) && this.moveNpc(n, dt)); if (!IC.indoors) this.updateFoxes(dt, time); }
    if (!uiBlocked() && !IC.indoors) { this.checkTriggers(time); this.checkNodes(); this.checkBump(time); this.checkTail(); }
    if (!uiBlocked()) IC.update();
    this.updatePrompt();
    const ub = uiBlocked() || state.frozen; if (ub !== this.lastUb) { this.lastUb = ub; document.body.classList.toggle('ui-blocked', ub); window.dispatchEvent(new Event('yxwd:ui-blocked')); if (ub) document.body.classList.remove('menu-open'); }
    this.player.sprite.setPosition(this.player.x, this.player.y).setDepth(this.player.y);
    this.hudTick = (this.hudTick || 0) + dt; if (this.hudTick > 0.2) { this.hudTick = 0; refreshHud(); }
  }
  movePlayer(dt) {
    const k = this.keys, pl = this.player; const sp = 5 * TS * dt;
    let vx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    let vy = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    if (joy.active) { vx = Math.max(-1, Math.min(1, vx + joy.x)); vy = Math.max(-1, Math.min(1, vy + joy.y)); }   // 触屏虚拟摇杆（模拟量，方向连续）
    let moving = false; pl.pushUp = false;
    if (pl.keyLock) { if (vx || vy) vx = vy = 0; else pl.keyLock = false; }
    if (vx || vy) {
      pl.path = []; pl.enterGoal = null; this.marker.setVisible(false);
      const l = Math.hypot(vx, vy); vx = vx / l * sp; vy = vy / l * sp;
      if (vx && this.canStand(pl.x + vx, pl.y) && !this.hits(pl, pl.x + vx, pl.y)) { pl.x += vx; moving = true; }
      if (vy && this.canStand(pl.x, pl.y + vy) && !this.hits(pl, pl.x, pl.y + vy)) { pl.y += vy; moving = true; } else if (vy < 0) pl.pushUp = true;   // 向上被挡（进门判定用）
      pl.dir = Math.abs(vx) > Math.abs(vy) ? (vx < 0 ? 'left' : 'right') : (vy < 0 ? 'up' : 'down');
    } else if (pl.path.length) {
      const n = pl.path[0], tx = n.x * TS + 16, ty = n.y * TS + FEET; const dx = tx - pl.x, dy = ty - pl.y, dist = Math.hypot(dx, dy);
      const step = Math.min(sp, dist), nx = pl.x + dx / dist * step, ny = pl.y + dy / dist * step;
      const hit = dist > 0 ? this.hits(pl, nx, ny) : null;
      if (hit) {
        pl.blockT += dt;
        if (pl.blockT > 0.5 && pl.goal) { pl.blockT = 0; const m = PW(), ob = this.obstTiles(pl), p = aStar(m.W, m.H, (x, y) => m.walkable(x, y) && !ob.has(y * m.W + x), { x: Math.floor(pl.x / TS), y: Math.floor(pl.y / TS) }, pl.goal); pl.path = p ? p.slice(1) : []; }
      } else {
        pl.blockT = 0;
        if (dist <= sp) { pl.x = tx; pl.y = ty; pl.path.shift(); if (!pl.path.length) this.marker.setVisible(false); } else { pl.x = nx; pl.y = ny; }
        moving = true;
      }
      pl.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
    }
    this.player.moving = moving;
    if (moving) pl.sprite.anims.play(`${pl.tex}-${pl.dir}`, true); else { pl.sprite.anims.stop(); pl.sprite.setFrame(['down', 'left', 'right', 'up'].indexOf(pl.dir) * 3); }
  }
  moveNpc(n, dt) {
    n.sprite.setVisible(n.visible && !IC.indoors); n.label.setVisible(n.visible && !IC.indoors);
    if (!n.visible) return;
    const key = n.def.sprite; let moving = false;
    if (n.follow) {                       // 同行：跟在林晚身后，停在相邻格
      n.repathT -= dt;
      if (!n.path.length && n.repathT <= 0 && Math.hypot(n.x - this.player.x, n.y - this.player.y) > 56) {
        n.repathT = 0.4; const p = aStar(W, H, walkable, { x: Math.floor(n.x / TS), y: Math.floor(n.y / TS) }, { x: Math.floor(this.player.x / TS), y: Math.floor(this.player.y / TS) });
        n.path = p ? p.slice(1, -1) : [];
      }
    }
    if (n.path.length) {
      const sp = n.def.speed * TS * dt; const nx = n.path[0], tx = nx.x * TS + 16, ty = nx.y * TS + FEET;
      const dx = tx - n.x, dy = ty - n.y, dist = Math.hypot(dx, dy);
      const step = Math.min(sp, dist), px = n.x + dx / dist * step, py = n.y + dy / dist * step;
      n.ghost = Math.max(0, n.ghost - dt);
      const hit = dist > 0 && n.ghost <= 0 ? this.hits(n, px, py) : null;
      if (hit) {                                  // 前面有人：先等，等久了绕路，再久就穿过去（防死锁）
        n.wait += dt;
        if (n.wait > 0.7 && n.dest && !n.follow) { n.wait = 0.3; this.reroute(n); }
        if (n.wait > 6) { n.ghost = 1.5; n.wait = 0; }
      } else {
        n.wait = 0;
        if (dist <= sp) { n.x = tx; n.y = ty; n.path.shift(); } else { n.x = px; n.y = py; }
        moving = true;
        if (!n.path.length && n.hideOnArrive) { n.visible = false; n.sprite.setVisible(false); n.label.setVisible(false); }
      }
      n.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
    }
    n.moving = moving;
    if (moving) n.sprite.anims.play(`${key}-${n.dir}`, true); else { n.sprite.anims.stop(); n.sprite.setFrame(['down', 'left', 'right', 'up'].indexOf(n.dir) * 3); }
    n.sprite.setPosition(n.x, n.y).setDepth(n.y); n.label.setPosition(n.x, n.y - 56);
  }
  reroute(n) {
    const obst = this.obstTiles(n); let dest = n.dest;
    if (obst.has(dest.y * W + dest.x)) {   // 终点被占：改去最近的空位
      let best = null, bd = 99; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = dest.x + dx, y = dest.y + dy; if (walkable(x, y) && !obst.has(y * W + x) && Math.abs(dx) + Math.abs(dy) < bd) { bd = Math.abs(dx) + Math.abs(dy); best = { x, y }; } }
      if (best) dest = best;
    }
    const via = [];   // 绕路时保留已有路径的最终目标
    const p = this.route(n, via, dest, obst); if (p.length) n.path = p;
  }
  onPeriodChange() {
    log(`—— 第 ${day()} 日 · ${S.PERIOD_NAME[period()]} ——`);
    state.hpPct = 1; state.battlesPeriod = 0;      // 过一个时段 = 休息，气血恢复
    this.assignAll(false); this.syncFoxes(); events.push({ type: 'period', day: day(), period: period() }); ev('period', { day: day(), period: period() });
  }
  // ---- 交互 ----
  nearestNpc(maxPx) {
    if (IC.indoors) return null;      // 室内暂不放 NPC（日程仍在外门坐标里跑）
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
    if (IC.indoors) {   // 室内：同样要更新触屏按钮状态（不能提前返回而漏掉）
      let m = IC.prompt(); if (m && isTouch()) m = m.replace(/^E /, '');
      pr.textContent = m; pr.style.display = m ? 'block' : 'none';
      document.body.classList.toggle('can-act', !!m); document.body.classList.remove('can-follow');
      $('t-act-label').textContent = m ? '互动' : '交互';
      return;
    }
    const n = this.nearestNpc(52), t = this.nearestTrigger('interact', 1.5);
    const tc = isTouch(), fk = tc ? '同行键' : 'F';
    const el = n && n.def.romanceable && state.affection[n.def.id] >= loadout.heartsToFollow ? `（${fk} ${n.follow ? '解散同行' : '邀请同行'}）` : '';
    const msg = n ? `${tc ? '' : 'E '}与「${n.def.name}」交谈 ${el}` : t ? `${tc ? '' : 'E '}调查「${t.name}」` : '';
    pr.textContent = msg; pr.style.display = msg ? 'block' : 'none';
    document.body.classList.toggle('can-act', !!msg);
    const nf = this.nearestNpc(96); document.body.classList.toggle('can-follow', !!(nf && nf.def.romanceable));
    $('t-act-label').textContent = n ? '交谈' : t ? '调查' : '交互';
  }
  onAction() {
    if (dialogOpen) { if (!dlgState.choices) advanceDialog(); return; }
    if (uiBlocked()) return;
    if (IC.indoors) { IC.act(); return; }
    const n = this.nearestNpc(52); if (n) { this.talk(n); return; }
    const t = this.nearestTrigger('interact', 1.5); if (t) this.fireTrigger(t);
  }
  toggleFollow() {
    const n = this.nearestNpc(96); if (!n) return;
    if (n.follow) { n.follow = false; state.followers = state.followers.filter((i) => i !== n.def.id); toast(`${n.def.name} 不再同行`); this.assign(n, false); return; }
    if (!n.def.romanceable || !loadout.companions[n.def.id]) { toast(`${n.def.name} 不能同行`); return; }
    if (state.affection[n.def.id] < loadout.heartsToFollow) { toast(`${n.def.name} 好感未到 2 颗心（${loadout.heartsToFollow}）`); return; }
    n.follow = true; n.path = []; n.hideOnArrive = false; state.followers.push(n.def.id); toast(`${n.def.name} 与你同行（碰怪会一起战斗）`); log(`同行：${n.def.name}`, 'ev');
    events.push({ type: 'follow', id: n.def.id });
  }
  talk(n) {
    const id = n.def.id; const d = dlg.npcs[id] || { contexts: {} };
    // 节点场景优先：该 NPC 正是当前节点的主角且条件满足时，由节点触发（见 checkNodes），这里走日常对白
    let lines;
    if (state.affection[id] < -60 && d.hostile?.length) lines = d.hostile;
    else { const ctxKey = n.locId === 'offmap' ? 'default' : n.locId; lines = d.contexts[ctxKey] || d.contexts.default || [{ s: n.def.name, t: '……' }]; }
    this.player.path = [];
    if (id === 'wen_xingzhi' && n.locId === 'library_f2' && period() === 'night') {
      state.flags.wen_exposed = true; events.push({ type: 'wen_caught', day: day() }); log('在二楼撞破温行之：提前进入 1-9（钩子）', 'ev'); ev('wen_caught', {});
    }
    events.push({ type: 'dialogue', npc: id, loc: n.locId });
    openDialog(lines.map((l) => ({ ...l, sp: id })), n);
  }
  checkBump(time) {
    if (time < this.bumpCooldown || !this.player.moving) return;
    const n = this.nearestNpc(20); if (n && !n.moving && !n.follow) { this.bumpCooldown = time + 1500; this.talk(n); }
  }
  fireTrigger(t) {
    const e = dlg.events[t.id]; t.done = true;
    for (const f of e.setFlags || []) state.flags[f] = true;
    log(e.log, 'ev'); events.push({ type: 'trigger', id: t.id }); ev('trigger', { id: t.id });
    if (e.toast) toast(e.toast);
    if (e.lines) { this.player.path = []; openDialog(e.lines.map((l) => ({ ...l })), null, { meta: false }); }
  }
  // 剧情节点：按 chapter1_nodes.json 顺序，走到该节点地点的入口格触发（loc 在其他地图的节点占位自动完成）
  checkNodes() {
    const n0 = nodes.find((x) => !nodeDone(x)); if (!n0) return;
    if (nodes.some((x) => x.trigger)) {
      // 有 trigger 字段的剧情数据：统一走 battle-gate（时段/最早日/前置/格子；1-9 揭穿后第 6 日起可提前）
      if (String(n0.loc).startsWith('offmap')) { completeNode(n0, '（场景在相邻地图，原型占位自动完成）'); return; }
      const ctx = { day: day(), period: period(), tile: [Math.floor(this.player.x / TS), Math.floor(this.player.y / TS)], done: new Set(state.nodesDone), flags: state.flags };
      const hit = findTriggerable(nodes.filter((x) => !nodeDone(x)), ctx);
      if (hit) { if (hit.early) log(`节点 ${hit.node.id} 提前触发（揭穿温行之）`, 'ev'); playScene(hit.node); }
      return;
    }
    const n = n0;   // 降级数据（无 trigger）：沿用旧的顺序触发
    const dOk = day() >= n.day, sOk = !n.slot || day() > n.day || period() === n.slot;
    if (!dOk || !sOk) return;
    if (String(n.loc).startsWith('offmap')) { completeNode(n, '（场景在相邻地图，原型占位自动完成）'); return; }
    const L = LOC[NODE_LOCMAP[n.loc] || n.loc]; if (!L) return;
    if (Math.hypot(L.x * TS + 16 - this.player.x, L.y * TS + 16 - this.player.y) < 0.9 * TS) playScene(n);
  }
  checkTriggers(time) {
    const t = this.nearestTrigger('auto', 0.8); if (t) this.fireTrigger(t);
    for (const x of EXITS) {
      const d = Math.hypot(x.x * TS + 16 - this.player.x, x.y * TS + 16 - this.player.y);
      if (d < x.radius * TS) {
        if ((this.exitCool[x.id] || 0) > time) continue; this.exitCool[x.id] = time + 3500;
        if (state.flags[x.unlockFlag] || state.flags['exit:' + EXIT_STORY[x.id]]) { toast(`前往：${x.target}（相邻地图，尚未制作）`); log(`出口 → ${x.target}`, 'ev'); events.push({ type: 'map:exit', to: x.target }); ev('map:exit', { to: x.target }); }
        else { toast(x.hint); events.push({ type: 'exit_locked', id: x.id }); }
      }
    }
  }
  checkTail() {
    const w = this.npcs.find((n) => n.def.id === 'wen_xingzhi'); if (!w || !w.visible || period() !== 'night' || !w.moving || state.flags['spotted_' + day()]) return;
    const night = state.outfitTags().includes('夜行'); const r = (night ? 1.5 : 2.5) * TS;
    if (Math.hypot(w.x - this.player.x, w.y - this.player.y) < r) {
      state.flags['spotted_' + day()] = true; const delta = -30 * (night ? 0.6 : 1);
      state.affection[w.def.id] += delta; events.push({ type: 'tail_spotted', delta });
      log(`跟踪被温行之发现：好感 ${delta}（提前一天进入 1-9 的钩子）`, 'ev'); toast('被温行之发现了！'); ev('tail_spotted', { delta });
    }
  }
  // ---- 怪物（明雷，只在后山石阶夜间）----
  syncFoxes() {
    this.foxes.forEach((f) => f.s.destroy()); this.foxes = [];
    if (period() !== 'night') return;
    const spots = [];
    for (let y = Math.ceil(zoneRect.y0); y < zoneRect.y1; y++) for (let x = Math.ceil(zoneRect.x0); x < zoneRect.x1; x++) if (walkable(x, y) && !(Math.abs(x - 30) < 3 && Math.abs(y - 8) < 3)) spots.push({ x, y });
    const rnd = new Phaser.Math.RandomDataGenerator([`fox${day()}`]);
    for (let i = 0; i < FOXCOUNT; i++) { const s = rnd.pick(spots); const sp = this.add.image(0, 0, 'fox').setOrigin(0.5, 1).setVisible(!IC.indoors); this.foxes.push({ s: sp, x: s.x * TS + 16, y: s.y * TS + FEET, home: s, path: [], idle: 0, chase: 0, grace: 0, face: { x: 1, y: 0 } }); }
  }
  inZone(x, y) { return x >= zoneRect.x0 && x < zoneRect.x1 && y >= zoneRect.y0 && y < zoneRect.y1; }
  updateFoxes(dt) {
    for (const f of this.foxes) {
      const pd = Math.hypot(f.x - this.player.x, f.y - this.player.y) / TS;
      f.grace = Math.max(0, f.grace - dt);
      const pt = { x: Math.floor(this.player.x / TS), y: Math.floor(this.player.y / TS) };
      if (f.chase <= 0 && pd <= FOXAI.vision && this.inZone(pt.x, pt.y) && f.grace <= 0 && this.sees(f)) f.chase = FOXAI.chaseSec;
      let target = null;
      if (f.chase > 0) { f.chase -= dt; if (this.inZone(pt.x, pt.y)) target = pt; f.excl = true; } else f.excl = false;
      const fromT = { x: Math.floor(f.x / TS), y: Math.floor(f.y / TS) };
      if (target) { if (!f.path.length || (f.repath = (f.repath || 0) - dt) < 0) { f.repath = 0.4; f.path = (aStar(W, H, walkable, fromT, target) || []).slice(1); } }
      else if (!f.path.length) { f.idle -= dt; if (f.idle <= 0) { f.idle = 1 + Math.random() * 2; const rx = f.home.x + Phaser.Math.Between(-FOXAI.patrolRadius, FOXAI.patrolRadius), ry = f.home.y + Phaser.Math.Between(-FOXAI.patrolRadius, FOXAI.patrolRadius); if (walkable(rx, ry) && this.inZone(rx, ry)) f.path = (aStar(W, H, walkable, fromT, { x: rx, y: ry }) || []).slice(1, 8); } }
      if (f.path.length) {
        const n = f.path[0], tx = n.x * TS + 16, ty = n.y * TS + FEET, sp = (f.chase > 0 ? 3.2 : 1.5) * TS * dt; const dx = tx - f.x, dy = ty - f.y, dist = Math.hypot(dx, dy);
        if (dist > 0) f.face = { x: dx / dist, y: dy / dist };
        if (dist <= sp) { f.x = tx; f.y = ty; f.path.shift(); } else { f.x += dx / dist * sp; f.y += dy / dist * sp; }
        f.s.setFlipX(dx > 0);
      }
      f.s.setPosition(f.x, f.y).setDepth(f.y);
      if (!uiBlocked() && f.grace <= 0 && pd < 0.75) this.contact(f);
    }
    const ch = this.foxes.find((f) => f.excl);
    this.excl.setVisible(!!ch); if (ch) this.excl.setPosition(ch.x, ch.y - 30);
  }
  sees(f) {   // 视野：圆形 3 格；正面/侧面才算"发现"，从背后接近不会被发现（偷袭的前提）
    const vx = this.player.x - f.x, vy = this.player.y - f.y, l = Math.hypot(vx, vy) || 1;
    return (f.face.x * vx + f.face.y * vy) / l > -0.2;
  }
  // 碰撞方向 → 先手：背后碰到没发现你的怪=偷袭；被追上时你背对它=被偷袭；其余=正面（按身法）
  firstStrikeOf(f) {
    const vx = this.player.x - f.x, vy = this.player.y - f.y, l = Math.hypot(vx, vy) || 1; const ux = vx / l, uy = vy / l;   // 怪→玩家
    const dirv = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[this.player.dir];
    if (!(FOXCFG.tutorial && FOXCFG.firstBattleAmbush && !state.flags.first_battle_done)) {
      if (f.chase <= 0 && f.face.x * ux + f.face.y * uy < 0) return 'ambush';
      if (f.chase > 0 && dirv[0] * ux + dirv[1] * uy > 0.3) return 'ambushed';
      return 'front';
    }
    return 'ambush';      // 第一场教学战必定偷袭成功（monsters.json firstBattleAmbush）
  }
  contact(f, forced) {
    const fs = forced || this.firstStrikeOf(f);
    const detail = { enemy: FOXCFG.name, id: FOXCFG.id, enemyType: FOXCFG.type, tutorial: FOXCFG.tutorial, firstStrike: fs, day: day(), period: period(), player: { x: Math.floor(this.player.x / TS), y: Math.floor(this.player.y / TS) } };
    log(`进入回合制战斗：${FOXCFG.name}（${fs === 'ambush' ? '偷袭' : fs === 'ambushed' ? '被偷袭' : '正面'}）`, 'ev');
    events.push({ type: 'battle:enter', ...detail }); ev('battle:enter', detail);
    f.chase = 0; f.path = []; f.grace = 99; this.player.path = [];
    startBattle({ monsterId: FOXCFG.id, firstStrike: fs }).then((r) => {
      if (r.result === 'win') { f.s.destroy(); this.foxes = this.foxes.filter((x) => x !== f); }   // 战胜：到下一个时段才重生
      else if (r.result === 'flee') f.grace = mons.flee.graceSec;                                    // 逃跑：3 秒免追
      else f.grace = 3;
    });
  }
}

// ---------------- 启动 ----------------
function skipPeriod() { state.t = S.nextPeriodStart(state.t); }
// 自适应：画布按 devicePixelRatio 放大绘制（清晰），再用 scale.zoom=1/dpr 缩回 CSS 尺寸；窗口/旋转/地址栏变化时重算
const gameSize = () => { const g = $('game'); return { w: Math.max(1, g.clientWidth || window.innerWidth), h: Math.max(1, g.clientHeight || window.innerHeight) }; };
function baseZoom() {                       // 地图视野：手机竖屏放大一点，横屏/桌面 1.5
  if (q.get('zoom')) return +q.get('zoom');
  const { w, h } = gameSize(); return Math.min(w, h) < 700 && h > w ? 2 : 1.5;
}
const initSize = gameSize();
const game = new Phaser.Game({
  type: Phaser.AUTO, parent: 'game', backgroundColor: '#10131a', pixelArt: true, antialias: false,
  scale: { mode: Phaser.Scale.NONE, width: Math.round(initSize.w * dpr()), height: Math.round(initSize.h * dpr()), zoom: 1 / dpr() }, scene: MapScene,
});
let fitT;
function fit() {
  const { w, h } = gameSize(), d = dpr();
  game.scale.setZoom(1 / d); game.scale.resize(Math.round(w * d), Math.round(h * d));
}
const fitSoon = () => { fit(); clearTimeout(fitT); fitT = setTimeout(fit, 250); };      // orientationchange 时尺寸稍后才稳定
window.addEventListener('resize', fitSoon); window.addEventListener('orientationchange', fitSoon);
window.visualViewport?.addEventListener('resize', fitSoon);
initTouch({
  act: () => scene?.onAction(),
  follow: () => !uiBlocked() && scene?.toggleFollow(),
  wardrobe: () => wd.toggle(),
  menu: () => { const o = document.body.classList.toggle('menu-open'); $('t-menu').setAttribute('aria-expanded', o); },
});
$('hudmenu').addEventListener('click', (e) => { if (e.target.closest('button') && !e.target.closest('#b-node')) document.body.classList.remove('menu-open'); });
$('b-skip').onclick = () => !uiBlocked() && skipPeriod();
$('b-day').onclick = () => { if (!uiBlocked()) state.t = day() * 1440 + 360; };
$('b-weather').onclick = () => { state.weather = state.weather === 'rain' ? 'sunny' : 'rain'; scene.assignAll(false); refreshHud(); log('天气：' + (state.weather === 'rain' ? '雨' : '晴')); };
$('b-wardrobe').onclick = () => wd.toggle();
$('b-sched').onclick = () => { const s = $('sched'); s.style.display = s.style.display === 'block' ? 'none' : 'block'; refreshHud(); };
$('b-flag').onclick = () => { state.flags.n1_4_done = true; state.flags.n1_6_done = true; state.flags['exit:shan_men'] = true; state.flags['exit:houshan_daokou'] = true; toast('已解锁山门、后山出口（调试）'); log('调试：解锁山门与后山出口'); };
$('b-pause').onclick = () => { state.paused = !state.paused; refreshHud(); };
$('b-node').onclick = () => { if (!uiBlocked()) playScene(nodes.find((n) => n.id === $('node-pick').value)); };
window.addEventListener('keydown', (e) => { if (e.key === 'Tab') e.preventDefault(); });
// 调试/测试接口
const Tl = (x, y) => ({ x: x * TS + 16, y: y * TS + FEET });
window.__yx = {
  state, events, LOC, wardrobe, nodes, battleCfg, B,
  setTime(d, p) { state.t = (d - 1) * 1440 + ({ morning: 360, noon: 720, night: 1140 })[p]; },
  teleport(x, y) { const pl = scene.player; Object.assign(pl, Tl(x, y)); pl.path = []; },
  snapNpcs() { scene.npcs.forEach((n) => { if (n.path.length) { const l = n.path[n.path.length - 1]; Object.assign(n, Tl(l.x, l.y)); n.path = []; if (n.hideOnArrive) n.visible = false; } }); },
  npcInfo() { return scene.npcs.map((n) => ({ id: n.def.id, name: n.def.name, visible: n.visible, loc: n.locId, table: n.tableName, tile: [Math.floor(n.x / TS), Math.floor(n.y / TS)], walking: n.path.length, follow: n.follow })); },
  npcPx() { return scene.npcs.filter((n) => n.visible).map((n) => [n.def.id, n.x, n.y]).concat([['player', scene.player.x, scene.player.y]]); },
  playerTile() { return [Math.floor(scene.player.x / TS), Math.floor(scene.player.y / TS)]; },
  foxes() { return scene.foxes.map((f) => [Math.floor(f.x / TS), Math.floor(f.y / TS)]); },
  overview(on) { const c = scene.cameras.main; if (on) { c.stopFollow(); const gs = gameSize(); c.setZoom(Math.min(gs.w / (W * TS), gs.h / (H * TS)) * dpr()); c.centerOn(W * TS / 2, H * TS / 2); } else { c.setZoom(baseZoom() * dpr()); c.startFollow(scene.player.sprite, true, 0.15, 0.15); } },
  setWeather(w) { state.weather = w; scene.assignAll(false); },
  talkTo(id) { scene.talk(scene.npcs.find((n) => n.def.id === id)); },
  advance() { advanceDialog(); }, openWardrobe() { wd.open(); }, closeWardrobe() { wd.close(); },
  freeze(v) { state.frozen = v; },
  A: appearance, appearance: () => ({ ...appearance.state }), setHair(style, color, tips) { appearance.set({ hairStyle: style, hairColor: color, ...(tips !== undefined ? { hairTips: tips } : {}) }); }, setExpr: setBustExpr, chibiChars, openHair() { hp.open(); }, closeHair() { hp.close(); },
  playNode(id, opts) { playScene(nodes.find((n) => n.id === id), opts); },
  startFight(o) { return startBattle(o); },
  contactFox(i = 0, fs) { scene.contact(scene.foxes[i], fs); },
  toggleFollow() { scene.toggleFollow(); },
  isBlocking() { return uiBlocked(); },
  // 室内 / 存档
  IC, mapId() { return IC.id; },
  enter(id, spawn) { const m = id === 'outer' ? null : IC.maps[id]; const s = m ? m.spawns[spawn || Object.keys(m.spawns)[0]] : LOC.gate; IC.setMap(id, s.x, s.y, s.facing || 'down', { reason: 'debug' }); },
  save() { return IC.save(); }, readSave() { return IC.readRaw(); }, loadSave() { return IC.loadNow(); }, clearSave() { IC.clear(); },
};
