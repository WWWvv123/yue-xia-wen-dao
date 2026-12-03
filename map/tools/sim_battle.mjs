// 平衡模拟：林晚 vs 温行之 / 野狐 / 月下游魂，各跑 N 场，统计胜率与回合数。
import fs from 'fs'; import * as B from '../src/battle-core.js';
const L = (n) => JSON.parse(fs.readFileSync(new URL(`../data/config/${n}.json`, import.meta.url)));
const cfg = { realms: L('realms'), elements: L('elements'), skills: L('skills'), weapons: L('weapons'), monsters: L('monsters') };
// 简单玩家策略：能用的伤害最高技能，血少于 35% 用回复
function playerAI(b) {
  const u = B.current(b), av = B.availableSkills(b).filter((x) => x.usable);
  const heal = av.find((x) => ['yuehua_huxin', 'changsheng_huichun'].includes(x.skill.id));
  if (heal && u.hp / u.maxHp < 0.35) return { type: 'skill', skillId: heal.skill.id };
  const tgt = B.enemies(b)[0];
  const best = av.filter((x) => x.skill.mult).map((x) => ({ x, d: B.computeDamage(b, u, tgt, x.skill, { noRandom: true }).dmg * (x.skill.hits || 1) })).sort((a, c) => c.d - a.d)[0];
  return { type: 'skill', skillId: best.x.skill.id, target: tgt.id };
}
export function sim(name, opts, N = 400) {
  let win = 0, rounds = 0, hpLeft = 0;
  for (let i = 0; i < N; i++) {
    const b = B.createBattle(cfg, { ...opts, rng: B.mulberry32(i + 1) });
    let g = 0;
    while (!b.over && g++ < 400) { B.runUntilInput(b); if (B.needsInput(b)) B.playerAction(b, playerAI(b)); }
    const r = B.settle(b);
    if (r.result === 'win') { win++; rounds += r.rounds; hpLeft += r.hpLeft / b.units[0].maxHp; }
  }
  console.log(`${name}: 胜率 ${(win / N * 100).toFixed(0)}%  平均回合 ${(rounds / Math.max(win, 1)).toFixed(1)}  剩余气血 ${(hpLeft / Math.max(win, 1) * 100).toFixed(0)}%`);
}
const build = (realm, extra = {}) => ({ realm, xinfa: 'lanyue', skills: ['yueying_liuguang', 'taiyin_ningpo', 'yuehua_huxin', 'taxue_wuhen'], weapon: { id: 'jian4', enhance: 3 }, ...extra });
sim('野狐 练气3 vs 练气2野狐（黄阶剑）', { player: { realm: 'lianqi3', skills: ['qingyun_sanci', 'ningshuang_jue'], weapon: { id: 'jian1' } }, enemies: [{ id: 'shandao_yehu' }], firstStrike: 'ambush', env: { night: true } });
sim('月下游魂 练气6 vs 练气6游魂', { player: build('lianqi6'), enemies: [{ id: 'yuexia_youhun', realm: 'lianqi6' }], env: { night: true } });
for (const r of ['lianqi7', 'lianqi8', 'lianqi9']) sim(`温行之 Boss vs ${r}`, { player: build(r), enemies: [{ id: 'wen_xingzhi_boss' }], env: { night: true } });
sim('温行之 Boss vs lianqi8（提前揭穿）', { player: build('lianqi8'), enemies: [{ id: 'wen_xingzhi_boss' }], env: { night: true }, earlyReveal: true });
sim('温行之 Boss vs lianqi8 + 沈清梧同伴', { player: build('lianqi8'), companions: [{ id: 'shen_qingwu', name: '沈清梧', realm: 'lianqi8', element: '木', skills: ['qingyun_sanci', 'qingteng_fu'] }], enemies: [{ id: 'wen_xingzhi_boss' }], env: { night: true } });
