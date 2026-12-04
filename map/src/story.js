// 剧情数据适配：把番番的 data/story/*.json 转成地图用的格式（纯函数，可在 node 测试）。
// 地图自带一份降级数据（data/fallback/），story 数据不存在时照样能跑。
export const LOCMAP = {
  shoushan_shao: 'watch', houshan_shijie: 'steps', zhanglao_yuan: 'elder', cangshu_ge: 'library', yanwu_ping: 'plaza',
  zhifa_tang: 'enforce', dan_fang: 'pill', shan_tang: 'canteen', waimen_jusuo: 'dorm_room', waimen_jusuo_roof: 'dorm_roof',
  cangshu_ge_outside: 'library_out', cangshu_ge_2f: 'library_f2', shan_men: 'gate', wangyue_ya: 'moon_cliff', houshan_daokou: 'trail',
};
// 节点 loc → 地图地点 id（节点触发用入口格；waimen_jusuo 取居所门口）
export const NODE_LOCMAP = { ...LOCMAP, waimen_jusuo: 'dorm' };
export const flagOf = (nodeId) => 'n' + nodeId.replace('-', '_') + '_done';
export function convLoc(v, warn = () => {}) {
  if (v == null) return 'offmap';
  if (typeof v === 'string' && v.startsWith('offmap')) return 'offmap';
  if (!LOCMAP[v]) warn('未知地点 ' + v);
  return LOCMAP[v] || v;
}
export function convSlot(v, warn) {
  if (v == null || typeof v === 'string') return convLoc(v, warn);
  const loc = convLoc(v.loc, warn);
  const req = {};
  if (v.requires?.affinity != null) req.affectionMin = v.requires.affinity;
  if (v.fromDay != null) req.dayMin = v.fromDay;
  if (!Object.keys(req).length && !v.route) return loc;
  const o = { loc, via: v.route || [] };
  if (Object.keys(req).length) { o.requires = req; o.else = 'hidden'; }
  return o;
}
export function convWhen(w = {}, nodes = []) {
  const c = {}; const dayOfNode = (id) => nodes.find((n) => n.id === id)?.day;
  if (w.storyBetween) { c.dayMin = dayOfNode(w.storyBetween[0]); c.dayMax = dayOfNode(w.storyBetween[1]); }
  if (w.storyAfter) c.flag = flagOf(w.storyAfter);
  if (w.weather) c.weather = w.weather;
  if (w.everyNDays) c.dayEvery = [w.everyNDays, 0];
  if (w.affinity != null) c.affectionMin = w.affinity;
  if (w.moon) c.moon = w.moon;
  if (w.day != null) { c.dayMin = w.day; c.dayMax = w.day; }
  return c;
}
// storyNpcs: data/story/npcs.json；localNpcs: 地图自带 npcs.json（提供 sprite/speed/home）
export function adaptNpcs(storyNpcs, localNpcs, nodes, warn = () => {}) {
  const out = JSON.parse(JSON.stringify(localNpcs));
  out.priority = storyNpcs.priorityOrder || out.priority;
  for (const n of out.npcs) {
    const s = storyNpcs.npcs.find((x) => x.id === n.id); if (!s) continue;
    n.tables = s.schedules.map((sc) => ({
      id: sc.id, name: sc.id, priority: sc.priority, cond: convWhen(sc.when, nodes),
      slots: Object.fromEntries(Object.entries(sc.slots).map(([k, v]) => [k, convSlot(v, warn)])),
    }));
    n.romanceable = !!s.romanceable; n.storySource = true;
    if (s.tracking) n.tracking = s.tracking;
    if (s.scheduleTask) n.scheduleTask = s.scheduleTask;
  }
  return out;
}
// 脚本里 speaker id → 显示名
export function speakerName(id, npcs) {
  if (id === 'narrator') return '旁白';
  if (id === 'stage') return '';
  if (id === 'lin_wan') return '林晚';
  return npcs.find((n) => n.id === id)?.name || id;
}
export function sceneLines(scene, npcs) {
  return scene.lines.map((l) => ({ sp: l.speaker, s: speakerName(l.speaker, npcs), t: l.speaker === 'stage' ? `【${l.text}】` : l.text }));
}
