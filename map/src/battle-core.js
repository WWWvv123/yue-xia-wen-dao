// 回合制战斗核心（纯逻辑，无 Phaser 依赖，可在 node 里测试）。
// 数值来源：data/config/{realms,elements,skills,weapons,monsters}.json（小胡桃 · 修仙数值设计 v2）。
// 用法：
//   const b = createBattle(cfg, { player, companions, enemies, firstStrike, env, rng });
//   while (!b.over) { if (needsInput(b)) playerAction(b, {type:'skill', skillId, target}); else step(b); }
//   settle(b) → 奖励 / 战败结果

// ---------- 技能的结构化效果（skills.json 里的 effect 是给人看的文字，这里是给程序用的） ----------
export const SKILL_FX = {
  qingyun_sanci: { lastHitStun: 0.2 },
  yueying_liuguang: { nightBonus: 0.2 },
  huifeng_shan: { self: { status: 'speedUp', value: 10, turns: 2 } },
  heshan_fengmai: { status: { id: 'seal', turns: 2 } },
  qingxin_yin: { selfMpPct: 0.1 },
  hanjiang_qu: { aoe: true, status: { id: 'slow', value: 0.3, turns: 2 } },
  jinfeng_jue: { status: { id: 'defDown', value: 0.2, turns: 2 } },
  qingteng_fu: { status: { id: 'stun', turns: 1 } },
  ningshuang_jue: { status: { id: 'stun', turns: 1, chance: 0.15 } },
  lihuo_shu: { status: { id: 'burn', value: 0.05, turns: 3 } },
  houtu_huti: { self: { status: 'shield', defMul: 4, turns: 2 } },
  yuehua_huxin: { healPct: 0.25, cleanse: ['xinmo'] },
  taiyin_ningpo: { vsElementBonus: { 血月: 0.2 } },
  guanghan_zhaoying: { reveal: true },
  xueyue_shixin: { lifesteal: 0.3 },
  xueyue_moyin: { status: { id: 'xinmo', turns: 2 } },
  taxue_wuhen: { passive: { speed: 15 } },
  liuyun_bu: { self: { status: 'dodgeNext', turns: 3 } },
  yuexia_canying: { passive: { nightDodge: 0.1 } },
  suodi_chengcun: { self: { status: 'extraAction', turns: 1 } },
  yijian_wenyue: { fullMoonCrit: true },
  baihua_sha: { randomTargets: true },
  tianyin_fuhun: { aoe: true, status: { id: 'stun', turns: 1 } },
  changsheng_huichun: { healPct: 0.6, self: { status: 'regen', value: 0.05, turns: 3 } },
  sheyi_zhishu: { status: { id: 'seal', turns: 2 } },
};
export const BASIC_ATTACK = { id: 'basic', name: '普攻', slot: '普攻', mult: 0.8, hits: 1, mp: 0, cooldown: 0, element: null };

const BASE_SPEED = 20;
const MP_REGEN = 0.05;
const CRIT_MUL = 1.5;
const CRIT_CAP = 0.3, DODGE_CAP = 0.25;

// ---------- 工具 ----------
export function mulberry32(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const realmOf = (cfg, id) => { const r = cfg.realms.realms.find((x) => x.id === id); if (!r) throw new Error('未知境界 ' + id); return r; };
const realmIndex = (cfg, id) => cfg.realms.realms.findIndex((x) => x.id === id);
const skillOf = (cfg, id) => { if (id === 'basic') return BASIC_ATTACK; const s = cfg.skills.skills.find((x) => x.id === id); if (!s) throw new Error('未知技能 ' + id); return s; };

// ---------- 单位 ----------
// player: { name, realm, xinfa, skills:[id...], weapon:{id, enhance}, mastery:{skillId:level}, hpPct?, mpPct? }
export function buildPlayer(cfg, p) {
  const r = realmOf(cfg, p.realm);
  const xinfa = cfg.skills.xinfa.find((x) => x.id === (p.xinfa || 'yinqi'));
  let atk = r.atk, speed = BASE_SPEED, mpMul = 1, crit = 0;
  if (p.weapon) {
    const w = cfg.weapons.weapons.find((x) => x.id === p.weapon.id);
    if (!w) throw new Error('未知兵器 ' + p.weapon.id);
    const c = cfg.weapons.classes[w.cls] || {};
    atk = (r.atk + w.atk * (1 + cfg.weapons.enhance.atkPerLevel * (p.weapon.enhance || 0))) * (c.atkMul ?? 1);
    speed += c.speed || 0; mpMul += c.mpPct || 0; crit += c.crit || 0;
  }
  const skills = (p.skills || []).map((id) => skillOf(cfg, id));
  for (const s of skills) { const fx = SKILL_FX[s.id]; if (fx?.passive?.speed) speed += fx.passive.speed; }
  const u = mkUnit({ side: 'ally', id: 'player', name: p.name || '林晚', realm: p.realm, element: xinfa?.element || null,
    hp: r.hp, mp: Math.round(r.mp * mpMul), atk, def: r.def, sense: r.sense, speed, critBonus: crit, skills, isPlayer: true });
  u.xinfa = xinfa; u.mastery = p.mastery || {};
  if (p.hpPct != null) u.hp = Math.round(u.maxHp * p.hpPct);
  if (p.mpPct != null) u.mp = Math.round(u.maxMp * p.mpPct);
  return u;
}
// 同伴：境界基础 × 0.8，技能 2 个
export function buildCompanion(cfg, c) {
  const r = realmOf(cfg, c.realm), k = 0.8;
  return mkUnit({ side: 'ally', id: c.id, name: c.name, realm: c.realm, element: c.element || null, hp: Math.round(r.hp * k), mp: Math.round(r.mp * k),
    atk: r.atk * k, def: r.def * k, sense: r.sense, speed: BASE_SPEED, skills: (c.skills || []).slice(0, 2).map((id) => skillOf(cfg, id)), ai: true });
}
// 敌人：monsters.json 一条 + 选定境界（默认取范围里的第一个）
export function buildEnemy(cfg, monsterId, realmId, idx = 0) {
  const m = cfg.monsters.monsters.find((x) => x.id === monsterId);
  if (!m) throw new Error('未知怪物 ' + monsterId);
  const rid = realmId || m.realm[0], r = realmOf(cfg, rid), t = cfg.monsters.typeMul[m.type];
  const st = m.stats || { hp: r.hp * t.hp, mp: r.mp, atk: r.atk * t.atk, def: r.def * t.def, sense: r.sense };
  const skills = (m.skills || []).map((id) => skillOf(cfg, id));
  const u = mkUnit({ side: 'enemy', id: `${m.id}#${idx}`, name: m.name, realm: rid, element: m.element, hp: Math.round(st.hp), mp: Math.round(st.mp ?? r.mp),
    atk: st.atk, def: st.def, sense: st.sense ?? r.sense, speed: BASE_SPEED * (t.speed || 1), skills, ai: true });
  u.monster = m; u.canFlee = m.canFlee !== false && m.type !== 'Boss';
  return u;
}
function mkUnit(o) {
  return { ...o, maxHp: o.hp, maxMp: o.mp, alive: true, statuses: [], cooldowns: {}, shield: 0, critBonus: o.critBonus || 0 };
}

// ---------- 战斗 ----------
// opts: { player, companions:[], enemies:[{id, realm}], firstStrike:'ambush'|'front'|'ambushed', env:{night, fullMoon}, rng, earlyReveal }
export function createBattle(cfg, opts) {
  const rng = opts.rng || Math.random;
  const units = [buildPlayer(cfg, opts.player), ...(opts.companions || []).map((c) => buildCompanion(cfg, c)),
    ...opts.enemies.map((e, i) => buildEnemy(cfg, e.id, e.realm, i))];
  const b = { cfg, units, rng, env: opts.env || {}, round: 0, queue: [], log: [], over: null, firstStrike: opts.firstStrike || 'front',
    story: opts.enemies.some((e) => { const m = cfg.monsters.monsters.find((x) => x.id === e.id); return m && (m.type === 'Boss' || m.canFlee === false); }) };
  // 提前揭穿 → Boss 气血 −20%
  for (const u of units) if (u.side === 'enemy' && opts.earlyReveal && u.monster?.earlyRevealHpPct) { u.maxHp = Math.round(u.maxHp * (1 + u.monster.earlyRevealHpPct)); u.hp = u.maxHp; }
  // 先手：偷袭 → 首回合敌方全部不能行动；被偷袭 → 我方全部不能行动
  if (b.firstStrike === 'ambush') for (const u of enemies(b)) u.statuses.push({ id: 'stun', turns: 1, src: 'ambush' });
  if (b.firstStrike === 'ambushed') for (const u of allies(b)) u.statuses.push({ id: 'stun', turns: 1, src: 'ambushed' });
  log(b, b.firstStrike === 'ambush' ? '偷袭成功！敌人措手不及。' : b.firstStrike === 'ambushed' ? '被偷袭了！' : '交战开始。');
  newRound(b);
  return b;
}
export const allies = (b) => b.units.filter((u) => u.side === 'ally' && u.alive);
export const enemies = (b) => b.units.filter((u) => u.side === 'enemy' && u.alive);
export const current = (b) => b.queue[0] || null;
export const needsInput = (b) => !b.over && current(b)?.isPlayer && !isStunned(current(b));
function log(b, text, data) { b.log.push({ round: b.round, text, ...(data || {}) }); }

export function effSpeed(b, u) {
  let s = u.speed;
  for (const st of u.statuses) { if (st.id === 'speedUp') s += st.value; if (st.id === 'slow') s *= 1 - st.value; }
  return s;
}
function newRound(b) {
  b.round++;
  const alive = b.units.filter((u) => u.alive);
  // 身法高先动；同速我方优先
  b.queue = alive.sort((x, y) => effSpeed(b, y) - effSpeed(b, x) || (x.side === 'ally' ? -1 : 1));
}
const isStunned = (u) => u.statuses.some((s) => s.id === 'stun');
const isSealed = (u, sid) => u.statuses.some((s) => s.id === 'seal' && s.skill === sid);

// 当前单位可用的技能（含普攻），带不可用原因
export function availableSkills(b, u = current(b)) {
  const list = [BASIC_ATTACK, ...u.skills.filter((s) => !s.passive)];
  return list.map((s) => {
    let reason = null;
    const cost = mpCost(u, s);
    if ((u.cooldowns[s.id] || 0) > 0) reason = `冷却 ${u.cooldowns[s.id]}`;
    else if (u.mp < cost) reason = '灵力不足';
    else if (isSealed(u, s.id)) reason = '被封印';
    return { skill: s, cost, usable: !reason, reason };
  });
}
function mpCost(u, s) {
  let c = s.mp || 0;
  if (u.xinfa?.id === 'hantan_xinjing' && s.slot === '灵技') c *= 0.85;
  return Math.round(c);
}

// 玩家行动：{type:'skill', skillId, target} | {type:'flee'}
export function playerAction(b, action) {
  const u = current(b);
  if (!needsInput(b)) throw new Error('现在不是玩家回合');
  if (action.type === 'flee') return doFlee(b, u);
  const s = skillOf(b.cfg, action.skillId);
  const av = availableSkills(b, u).find((x) => x.skill.id === s.id);
  if (!av?.usable) throw new Error(`技能不可用：${s.name}（${av?.reason || '未装备'}）`);
  useSkill(b, u, s, action.target);
  endTurn(b, u);
}
// 推进一个非玩家输入的回合（AI、眩晕跳过）
export function step(b) {
  if (b.over) return;
  const u = current(b);
  if (!u) { endRound(b); return; }
  if (isStunned(u)) { log(b, `${u.name} 无法行动。`); endTurn(b, u); return; }
  if (u.isPlayer) throw new Error('等待玩家输入');
  aiAct(b, u);
  endTurn(b, u);
}

function doFlee(b, u) {
  const f = b.cfg.monsters.flee;
  if (b.story || enemies(b).some((e) => !e.canFlee)) { log(b, '此战无法逃跑！'); endTurn(b, u); return; }
  const maxE = Math.max(...enemies(b).map((e) => effSpeed(b, e)));
  const p = clamp(f.base + (effSpeed(b, u) - maxE) * f.perSpeedDiff, f.min, f.max);
  if (b.rng() < p) { b.over = 'flee'; log(b, `逃跑成功（${Math.round(p * 100)}%）。`); }
  else { log(b, `逃跑失败（${Math.round(p * 100)}%）。`); endTurn(b, u); }
}

// ---------- 伤害 ----------
export function qiMultiplier(cfg, atkEl, defEl) {
  if (!atkEl || !defEl) return cfg.elements.multiplier.neutral;
  if ((cfg.elements.counters[atkEl] || []).includes(defEl)) return cfg.elements.multiplier.counter;
  if ((cfg.elements.counters[defEl] || []).includes(atkEl)) return cfg.elements.multiplier.countered;
  return cfg.elements.multiplier.neutral;
}
export function suppression(cfg, atkRealm, defRealm) {
  const A = realmOf(cfg, atkRealm), D = realmOf(cfg, defRealm), s = cfg.realms.suppression;
  if (A.major !== D.major) return realmIndex(cfg, atkRealm) < realmIndex(cfg, defRealm) ? s.crossMajorLowToHigh : s.crossMajorHighToLow;
  return 1 + (realmIndex(cfg, atkRealm) - realmIndex(cfg, defRealm)) * s.perMinorLevel;
}
function effDef(u) { let d = u.def; for (const s of u.statuses) if (s.id === 'defDown') d *= 1 - s.value; return d; }
export function critRate(u) { return clamp(u.sense / 4 / 100 + u.critBonus, 0, CRIT_CAP); }
export function dodgeRate(b, u) {
  let d = effSpeed(b, u) / 5 / 100;
  if (b.env.night) for (const s of u.skills) if (SKILL_FX[s.id]?.passive?.nightDodge) d += SKILL_FX[s.id].passive.nightDodge;
  return clamp(d, 0, DODGE_CAP);
}
// 返回期望值以外的单次伤害；opts.noRandom 用于测试/预览
export function computeDamage(b, atk, def, s, opts = {}) {
  const cfg = b.cfg, fx = SKILL_FX[s.id] || {};
  const lvl = atk.mastery?.[s.id] || 1;
  let mult = s.mult * (1 + 0.08 * (lvl - 1));
  if (fx.nightBonus && b.env.night) mult *= 1 + fx.nightBonus;
  if (fx.vsElementBonus?.[def.element]) mult *= 1 + fx.vsElementBonus[def.element];
  if (atk.xinfa?.id === 'lanyue' && s.element === '太阴') mult *= 1.15;
  let a = atk.atk;
  if (atk.xinfa?.id === 'lieyang') a *= 1.1;
  const el = s.element ?? (s.id === 'basic' ? null : atk.element);
  const qi = qiMultiplier(cfg, el, def.element);
  const sup = suppression(cfg, atk.realm, def.realm);
  const crit = opts.crit ?? (fx.fullMoonCrit && b.env.fullMoon ? true : (opts.noRandom ? false : b.rng() < critRate(atk)));
  const rnd = opts.noRandom ? 1 : 0.95 + b.rng() * 0.1;
  const dmg = a * mult * qi * sup * (100 / (100 + effDef(def))) * (crit ? CRIT_MUL : 1) * rnd;
  return { dmg: Math.max(1, Math.round(dmg)), crit, qi, sup };
}

function pickTargets(b, u, s, target) {
  const foes = u.side === 'ally' ? enemies(b) : allies(b);
  const fx = SKILL_FX[s.id] || {};
  if (fx.aoe) return foes;
  let t = target ? b.units.find((x) => x.id === target && x.alive) : null;
  if (!t || t.side === u.side) t = foes[0];
  // 心魔：目标随机（可能打到自己人）
  if (u.statuses.some((st) => st.id === 'xinmo') && b.rng() < 0.5) {
    const pool = b.units.filter((x) => x.alive && x !== u);
    t = pool[Math.floor(b.rng() * pool.length)];
    log(b, `${u.name} 心魔作祟，招式失了准头！`);
  }
  return t ? [t] : [];
}

function useSkill(b, u, s, target) {
  const fx = SKILL_FX[s.id] || {};
  u.mp -= mpCost(u, s);
  if (s.cooldown) u.cooldowns[s.id] = s.cooldown + 1; // +1：本回合结束时会先减 1
  if (u.isPlayer) u.mastery[s.id + ':uses'] = (u.mastery[s.id + ':uses'] || 0) + 1;
  log(b, `${u.name} 使出「${s.name}」。`, { actor: u.id, skill: s.id });
  if (fx.self) applyStatus(b, u, u, fx.self);
  if (fx.selfMpPct) u.mp = Math.min(u.maxMp, u.mp + Math.round(u.maxMp * fx.selfMpPct));
  if (fx.healPct) { const h = Math.round(u.maxHp * fx.healPct); u.hp = Math.min(u.maxHp, u.hp + h); log(b, `${u.name} 回复 ${h} 气血。`); }
  if (fx.cleanse) u.statuses = u.statuses.filter((st) => !fx.cleanse.includes(st.id));
  if (fx.reveal) { b.revealed = true; log(b, '敌方气机与弱点尽数显现。'); }
  if (!s.mult) { // 纯状态技（如摄忆之术）：不造成伤害，只上状态
    if (fx.status) for (const t of pickTargets(b, u, s, target)) applyStatus(b, u, t, fx.status, s);
    return;
  }
  const hits = s.hits || 1;
  for (let h = 0; h < hits; h++) {
    const targets = fx.randomTargets ? [enemiesOf(b, u)[Math.floor(b.rng() * enemiesOf(b, u).length)]].filter(Boolean) : pickTargets(b, u, s, target);
    for (const t of targets) {
      if (!t.alive) continue;
      const dodgeNext = t.statuses.find((st) => st.id === 'dodgeNext');
      if (dodgeNext) { t.statuses = t.statuses.filter((st) => st !== dodgeNext); log(b, `${t.name} 身形一晃，躲开了。`); continue; }
      if (b.rng() < dodgeRate(b, t)) { log(b, `${t.name} 闪避了。`); continue; }
      const r = computeDamage(b, u, t, s);
      dealDamage(b, u, t, r.dmg, r);
      if (fx.lifesteal) { const g = Math.round(r.dmg * fx.lifesteal); u.hp = Math.min(u.maxHp, u.hp + g); }
      if (t.alive && fx.status && (h === hits - 1 || !fx.lastHitStun)) applyStatus(b, u, t, fx.status, s);
      if (t.alive && fx.lastHitStun && h === hits - 1 && b.rng() < fx.lastHitStun) applyStatus(b, u, t, { id: 'stun', turns: 1 });
    }
    if (!enemiesOf(b, u).length) break;
  }
}
const enemiesOf = (b, u) => (u.side === 'ally' ? enemies(b) : allies(b));

function dealDamage(b, src, t, dmg, info = {}) {
  let left = dmg;
  if (t.shield > 0) { const a = Math.min(t.shield, left); t.shield -= a; left -= a; }
  t.hp -= left;
  log(b, `${t.name} 受到 ${dmg} 点伤害${info.crit ? '（暴击）' : ''}${info.qi > 1 ? '（克制）' : info.qi < 1 ? '（被克）' : ''}。`, { target: t.id, dmg });
  if (t.hp <= 0) { t.hp = 0; t.alive = false; log(b, `${t.name} 倒下了。`); b.queue = b.queue.filter((x) => x !== t); }
  else checkPhase(b, t);
  checkEnd(b);
}
function checkPhase(b, t) {
  const p2 = t.monster?.phase2;
  if (p2 && !t.phase2 && t.hp / t.maxHp < p2.hpBelow) { t.phase2 = true; t.atk *= 1 + p2.atkPct; log(b, `${t.name} 气息暴涨，进入第二阶段！`); }
}
function applyStatus(b, src, t, st, s) {
  if (st.chance != null && b.rng() >= st.chance) return;
  if (st.status === 'shield') { t.shield = Math.round(t.def * st.defMul); t.statuses.push({ id: 'shieldTimer', turns: st.turns }); log(b, `${t.name} 获得 ${t.shield} 点护盾。`); return; }
  const id = st.id || st.status;
  const entry = { id, turns: st.turns, value: st.value };
  if (id === 'burn') entry.value = Math.round(src.atk * st.value);
  if (id === 'seal') { const cands = t.skills.filter((x) => !x.passive); if (!cands.length) return; entry.skill = cands[Math.floor(b.rng() * cands.length)].id; log(b, `${t.name} 的「${skillOf(b.cfg, entry.skill).name}」被封印。`); }
  if (id === 'extraAction') { b.queue.splice(1, 0, t); log(b, `${t.name} 缩地成寸，再动一次！`); return; }
  t.statuses = t.statuses.filter((x) => !(x.id === id && x.skill === entry.skill));
  t.statuses.push(entry);
}

function endTurn(b, u) {
  if (b.over) return;
  // 回合结束：持续效果、冷却、回灵、状态倒计时（只算当前单位）
  for (const st of u.statuses) {
    if (st.id === 'burn' && u.alive) dealDamage(b, null, u, st.value);
    if (st.id === 'regen' && u.alive) u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * st.value));
  }
  if (u.xinfa?.id === 'qingmu_changsheng' && u.alive) u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * 0.03));
  for (const k in u.cooldowns) if (u.cooldowns[k] > 0) u.cooldowns[k]--;
  u.mp = Math.min(u.maxMp, u.mp + Math.round(u.maxMp * MP_REGEN));
  for (const st of u.statuses) st.turns--;
  if (u.statuses.some((s) => s.id === 'shieldTimer' && s.turns <= 0)) u.shield = 0;
  u.statuses = u.statuses.filter((s) => s.turns > 0);
  if (b.queue[0] === u) b.queue.shift();
  if (!b.over && !b.queue.length) endRound(b);
}
function endRound(b) { if (!b.over) newRound(b); }
function checkEnd(b) {
  if (b.over) return;
  if (!enemies(b).length) { b.over = 'win'; log(b, '战斗胜利！'); }
  else if (!b.units.find((u) => u.isPlayer).alive) { b.over = 'lose'; log(b, '林晚倒下了……'); }
}

// ---------- 敌人/同伴 AI（简单优先级） ----------
function aiAct(b, u) {
  const opts = availableSkills(b, u).filter((x) => x.usable);
  const foes = enemiesOf(b, u);
  const friends = u.side === 'ally' ? allies(b) : enemies(b);
  const hurt = friends.some((f) => f.hp / f.maxHp < 0.4);
  const score = (s) => {
    const fx = SKILL_FX[s.id] || {};
    if (fx.healPct) return hurt ? 100 : -1;
    if (fx.status?.id === 'xinmo' && foes.some((f) => f.statuses.some((x) => x.id === 'xinmo'))) return 1;
    if (fx.status?.id === 'seal' && foes[0]?.statuses.some((x) => x.id === 'seal')) return 1;
    return (s.mult || 0.5) * (s.hits || 1) * 10 + (fx.status ? 5 : 0) + (s.cooldown || 0);
  };
  const best = opts.sort((x, y) => score(y.skill) - score(x.skill))[0];
  // 敌人 70% 盯林晚，否则打血最少的；同伴打血最少的敌人
  const pl = foes.find((f) => f.isPlayer);
  const target = (u.side === 'enemy' && pl && b.rng() < 0.7) ? pl : foes.slice().sort((x, y) => x.hp - y.hp)[0];
  if (fx(best.skill).healPct && !hurt) return useSkill(b, u, BASIC_ATTACK, target?.id);
  useSkill(b, u, best.skill, target?.id);
}
const fx = (s) => SKILL_FX[s.id] || {};

// 自动跑完所有非玩家回合，直到需要玩家输入或结束
export function runUntilInput(b, maxSteps = 500) {
  let n = 0;
  while (!b.over && !needsInput(b) && n++ < maxSteps) step(b);
  return b;
}

// ---------- 结算 ----------
export function settle(b) {
  const cfg = b.cfg, p = b.units.find((u) => u.isPlayer);
  if (b.over === 'win') {
    const pr = realmOf(cfg, p.realm);
    let xp = 0; const drops = [];
    for (const e of b.units.filter((u) => u.side === 'enemy')) {
      const m = e.monster, t = cfg.monsters.typeMul[m.type];
      if (t.xpPct) {
        let g = realmOf(cfg, e.realm).xpToNext * t.xpPct;
        if (realmIndex(cfg, e.realm) > realmIndex(cfg, p.realm)) g *= 1.5; // 越级 ×1.5
        xp += Math.round(g);
      }
      if (m.drop) drops.push(...m.drop);
    }
    const masteryUses = Object.fromEntries(Object.entries(p.mastery).filter(([k]) => k.endsWith(':uses')).map(([k, v]) => [k.slice(0, -5), v]));
    return { result: 'win', xp, drops, hpLeft: p.hp, mpLeft: p.mp, rounds: b.round, masteryUses, respawn: cfg.monsters.respawn };
  }
  if (b.over === 'lose') { const d = cfg.monsters.defeat; return { result: 'lose', ...d, rounds: b.round }; }
  if (b.over === 'flee') return { result: 'flee', graceSec: cfg.monsters.flee.graceSec, rounds: b.round };
  return { result: null };
}
