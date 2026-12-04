import fs from 'fs'; import * as B from '../src/battle-core.js';
const L = (n) => JSON.parse(fs.readFileSync(new URL(`../data/config/${n}.json`, import.meta.url)));
const cfg = { realms: L('realms'), elements: L('elements'), skills: L('skills'), weapons: L('weapons'), monsters: L('monsters') };
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
const P = { realm: 'lianqi5', xinfa: 'lanyue', skills: ['qingyun_sanci', 'taiyin_ningpo', 'houtu_huti'], weapon: { id: 'jian1' } };
const mk = (o = {}) => B.createBattle(cfg, { player: P, enemies: [{ id: 'shandao_yehu' }], rng: B.mulberry32(7), ...o });

ok(B.qiMultiplier(cfg, '金', '木') === 1.3 && B.qiMultiplier(cfg, '木', '金') === 0.75 && B.qiMultiplier(cfg, '太阴', '血月') === 1.3 && B.qiMultiplier(cfg, '太阴', '金') === 1, '气机克制 1.3 / 0.75 / 1');
ok(Math.abs(B.suppression(cfg, 'lianqi5', 'lianqi3') - 1.1) < 1e-9 && B.suppression(cfg, 'lianqi9', 'zhuji1') === 0.6 && B.suppression(cfg, 'zhuji1', 'lianqi9') === 1.5, '境界压制：每层 5%，跨大境界 0.6 / 1.5');
{ const b = mk({ firstStrike: 'ambush' }); ok(B.enemies(b).every((e) => e.statuses.some((s) => s.id === 'stun')), '偷袭：敌人首回合不能行动'); }
{ const b = mk({ firstStrike: 'ambushed' }); ok(B.allies(b).every((e) => e.statuses.some((s) => s.id === 'stun')), '被偷袭：我方首回合不能行动'); B.runUntilInput(b); ok(b.round === 2 && B.needsInput(b), '被偷袭后第 2 回合才轮到林晚'); }
{ const b = B.createBattle(cfg, { player: { ...P, realm: 'lianqi8' }, enemies: [{ id: 'wen_xingzhi_boss' }], rng: B.mulberry32(1) }); B.runUntilInput(b); B.playerAction(b, { type: 'flee' }); ok(b.over !== 'flee' && b.log.some((l) => l.text.includes('无法逃跑')), 'Boss 战不能逃'); }
{ const b = mk(); B.runUntilInput(b); const u = B.current(b); const e = B.enemies(b)[0];
  const r = B.computeDamage(b, u, e, cfg.skills.skills.find((s) => s.id === 'taiyin_ningpo'), { noRandom: true }); ok(r.qi === 1 && r.dmg > 0, '太阴打木：不克，伤害>0');
  const r2 = B.computeDamage(b, u, { ...e, element: '血月' }, cfg.skills.skills.find((s) => s.id === 'taiyin_ningpo'), { noRandom: true }); ok(r2.qi === 1.3 && r2.dmg > r.dmg * 1.5, '太阴凝魄打血月：克制 + 额外 20%'); }
{ const b = mk(); B.runUntilInput(b); B.playerAction(b, { type: 'skill', skillId: 'houtu_huti' }); const p = b.units[0]; ok(p.shield === Math.round(p.def * 4), '厚土护体：护盾 = 防御 × 4');
  ok(B.availableSkills(b, p).find((x) => x.skill.id === 'houtu_huti').usable === false, '用过后进入冷却'); }
{ const b = mk(); B.runUntilInput(b); let n = 0; while (!b.over && n++ < 50) { B.runUntilInput(b); if (B.needsInput(b)) B.playerAction(b, { type: 'skill', skillId: 'qingyun_sanci' }); }
  const s = B.settle(b); ok(s.result === 'win' && s.xp === Math.round(cfg.realms.realms[1].xpToNext * 0.05) && s.respawn === 'nextTimeSlot', `打赢野狐：修为 ${s.xp}、下一时段重生`); ok(s.masteryUses.qingyun_sanci >= 1, '记录技能使用次数（熟练度）'); }
{ const b = B.createBattle(cfg, { player: { ...P, realm: 'lianqi9' }, enemies: [{ id: 'wen_xingzhi_boss' }], rng: B.mulberry32(3), earlyReveal: true });
  const boss = B.enemies(b)[0]; ok(boss.maxHp === Math.round(760 * 0.8), '提前揭穿：Boss 气血 −20%');
  boss.hp = Math.round(boss.maxHp * 0.31); const before = boss.atk; B.runUntilInput(b); B.playerAction(b, { type: 'skill', skillId: 'qingyun_sanci', target: boss.id });
  ok(!boss.alive || boss.phase2 ? (boss.phase2 ? boss.atk > before : true) : boss.hp / boss.maxHp >= 0.3, 'Boss 低于 30% 进入二阶段'); }
{ const b = B.createBattle(cfg, { player: { ...P, realm: 'lianqi8' }, enemies: [{ id: 'wen_xingzhi_boss' }], rng: B.mulberry32(5) });
  const p = b.units[0]; b.units[1].mp = 999; b.units[1].cooldowns = {}; let sealed = false;
  for (let i = 0; i < 30 && !b.over && !sealed; i++) { B.runUntilInput(b); sealed = p.statuses.some((s) => s.id === 'seal'); if (B.needsInput(b)) B.playerAction(b, { type: 'skill', skillId: 'basic', target: b.units[1].id }); }
  ok(sealed, '温行之「摄忆之术」能封印林晚的技能'); }
{ const b = mk({ enemies: [{ id: 'shandao_yehu' }] }); B.runUntilInput(b); const p = b.units[0]; p.speed = 200; B.playerAction(b, { type: 'flee' }); ok(b.over === 'flee' && B.settle(b).graceSec === 3, '逃跑：身法远高于敌人时成功，3 秒免追'); }
