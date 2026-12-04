// 剧情节点 / 首领战触发判定（纯逻辑）。读番番 data/story/chapter1_nodes.json 里每个节点的 trigger 字段。
// ctx: { day, period:'morning'|'noon'|'night', tile:[x,y], loc, done:Set|Array<nodeId>, flags:{} }
// 返回 { ok, early, reason }，reason 给调试/提示用。

const EARLY = {
  // 1-9：跟踪揭穿温行之（flags.wen_exposed）后，第 6 日起夜里可提前触发，不需要 1-8 已完成
  '1-9': { flag: 'wen_exposed', dayMin: 6 },
};
const near = (a, b, r) => Math.abs(a[0] - b[0]) <= r && Math.abs(a[1] - b[1]) <= r;

export function checkTrigger(node, ctx, { radius = 1 } = {}) {
  const t = node.trigger;
  if (!t) return { ok: false, reason: '节点没有 trigger' };
  const done = ctx.done instanceof Set ? ctx.done : new Set(ctx.done || []);
  if (done.has(node.id)) return { ok: false, reason: '已完成' };
  if (t.slot && ctx.period !== t.slot) return { ok: false, reason: `需在${t.slot}` };
  if (t.tile && ctx.tile && !near(ctx.tile, t.tile, radius)) return { ok: false, reason: '不在触发格' };
  if (t.loc && ctx.loc && !t.tile && ctx.loc !== t.loc) return { ok: false, reason: '不在触发地点' };
  const e = EARLY[node.id];
  const early = !!(e && ctx.flags?.[e.flag] && ctx.day >= e.dayMin);
  if (!early) {
    if (t.dayMin != null && ctx.day < t.dayMin) return { ok: false, reason: `第 ${t.dayMin} 日起` };
    const miss = (node.requires || []).filter((r) => !done.has(r));
    if (miss.length) return { ok: false, reason: `缺前置 ${miss.join(',')}` };
  }
  return { ok: true, early, reason: early ? '提前揭穿' : '正常触发' };
}

// 当前位置/时间能触发的第一个节点
export function findTriggerable(nodes, ctx, opts) {
  for (const n of nodes) { const r = checkTrigger(n, ctx, opts); if (r.ok) return { node: n, ...r }; }
  return null;
}

// 进首领战前的参数：提前揭穿时 earlyReveal=true（battle-core 会扣 Boss 20% 气血）
export function bossBattleOpts(node, ctx) {
  const r = checkTrigger(node, ctx);
  if (!r.ok || !node.effects?.boss) return null;
  return { monsterId: `${node.effects.boss}_boss`, firstStrike: 'front', earlyReveal: !!ctx.flags?.wen_exposed, realmCap: node.effects.realmCap, early: r.early };
}
