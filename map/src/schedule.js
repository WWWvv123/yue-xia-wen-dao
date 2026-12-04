// 日程选取（纯函数，可在 node 里测试）。优先级顺序来自 npcs.json 的 priority 数组。
export const PERIODS = ['morning', 'noon', 'night'];
export const PERIOD_NAME = { morning: '晨', noon: '午', night: '夜' };
// 一天从 05:00 开始。晨 05–11，午 11–18，夜 18–次日 05。
export const DAY_START = 300;
export function dayOf(t) { return Math.floor((t - DAY_START) / 1440) + 1; }
export function minuteOfDay(t) { return ((t % 1440) + 1440) % 1440; }
export function periodOf(t) {
  const m = minuteOfDay(t);
  if (m >= 300 && m < 660) return 'morning';
  if (m >= 660 && m < 1080) return 'noon';
  return 'night';
}
// 跳到下一个时段的起点（绝对分钟）
export function nextPeriodStart(t) {
  const d = dayOf(t), base = (d - 1) * 1440;
  const p = periodOf(t);
  if (p === 'morning') return base + 660;
  if (p === 'noon') return base + 1080;
  return base + 1440 + 300;
}
export function moonPhase(day) { return day % 15 === 8 ? 'full' : 'other'; } // 原型占位：每 15 日一次满月

// ctx: {day, period, weather, moon, flags:{}, affection:{id:n}, npcId}
export function condMatches(c, ctx) {
  if (!c) return true;
  if (c.day != null && ctx.day !== c.day) return false;
  if (c.dayMin != null && ctx.day < c.dayMin) return false;
  if (c.dayMax != null && ctx.day > c.dayMax) return false;
  if (c.dayEvery && ctx.day % c.dayEvery[0] !== c.dayEvery[1]) return false;
  if (c.period && ctx.period !== c.period) return false;
  if (c.weather && ctx.weather !== c.weather) return false;
  if (c.moon && ctx.moon !== c.moon) return false;
  if (c.flag && !ctx.flags[c.flag]) return false;
  if (c.notFlag && ctx.flags[c.notFlag]) return false;
  if (c.affectionMin != null) {
    const [id, v] = Array.isArray(c.affectionMin) ? c.affectionMin : [ctx.npcId, c.affectionMin];
    if ((ctx.affection[id] ?? 0) < v) return false;
  }
  return true;
}
export function pickTable(npc, ctx, priority) {
  const rank = (t) => { const i = priority.indexOf(t.priority); return i < 0 ? 99 : i; };
  return npc.tables.filter((t) => condMatches(t.cond, ctx)).sort((a, b) => rank(a) - rank(b))[0];
}
// slot -> {loc, via}
export function resolveSlot(slot, ctx) {
  if (typeof slot === 'string') return { loc: slot, via: [] };
  if (slot.requires && !condMatches(slot.requires, ctx)) return resolveSlot(slot.else ?? 'hidden', ctx);
  return { loc: slot.loc, via: slot.via ?? [] };
}
