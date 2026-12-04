// 多地图（外门 + 室内）的纯逻辑：解析 Tiled JSON、门/入口/交互点查询、传送目标。无 Phaser 依赖，可在 node 里测试。
export const TS = 32;
export const OUTER = 'outer';
export const FACINGS = ['down', 'left', 'right', 'up'];
const prop = (o, n) => (o.properties || []).find((p) => p.name === n)?.value;
const tileOfObj = (o) => ({ x: Math.floor(o.x / TS), y: Math.floor(o.y / TS) });
const layerOf = (j, n) => j.layers.find((l) => l.name === n);

// 碰撞网格：tileset 中带 collides 属性的 gid 出现在 objects 层即不可走
export function gridOf(json) {
  const W = json.width, H = json.height;
  const coll = new Set(json.tilesets[0].tiles.filter((t) => (t.properties || []).some((p) => p.name === 'collides' && p.value)).map((t) => t.id + json.tilesets[0].firstgid));
  const blocked = layerOf(json, 'objects').data.map((g) => coll.has(g));
  return { W, H, blocked, walkable: (x, y) => x >= 0 && y >= 0 && x < W && y < H && !blocked[y * W + x] };
}

// 室内地图：spawns / doors / interact 三个对象层
export function parseInterior(json) {
  const g = gridOf(json);
  const objs = (n) => layerOf(json, n)?.objects || [];
  const spawns = {};
  for (const o of objs('spawns')) spawns[prop(o, 'id') || o.name] = { ...tileOfObj(o), facing: prop(o, 'facing') || 'down' };
  const doors = objs('doors').map((o) => {
    const x0 = Math.floor(o.x / TS), y0 = Math.floor(o.y / TS), w = Math.max(1, Math.round(o.width / TS)), h = Math.max(1, Math.round(o.height / TS));
    const tiles = []; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) tiles.push([x, y]);
    return { id: prop(o, 'id'), name: o.name, tiles, to: prop(o, 'to'), spawn: prop(o, 'spawn'), toX: prop(o, 'toX'), toY: prop(o, 'toY'), facing: prop(o, 'facing') };
  });
  const interacts = objs('interact').map((o) => ({ ...tileOfObj(o), id: prop(o, 'id'), name: o.name, kind: prop(o, 'kind'), text: prop(o, 'text') || '' }));
  return { id: prop(json, 'id'), name: prop(json, 'name'), loc: prop(json, 'loc'), ...g, spawns, doors, interacts };
}

export const doorAt = (doors, x, y) => doors.find((d) => d.tiles.some(([a, b]) => a === x && b === y)) || null;
export const onAnyDoor = (doors, x, y) => !!doorAt(doors, x, y);

// 室内门 → 目标 { map, x, y, facing }
export function resolveDoor(door, maps) {
  if (door.to === OUTER) return { map: OUTER, x: door.toX, y: door.toY, facing: door.facing || 'down' };
  const m = maps[door.to]; const s = m?.spawns[door.spawn];
  if (!s) throw new Error(`门 ${door.id} 指向不存在的 ${door.to}/${door.spawn}`);
  return { map: door.to, x: s.x, y: s.y, facing: s.facing };
}

// 外门入口：玩家所在格是 door 或 threshold 时返回入口
const eq = (p, x, y) => p[0] === x && p[1] === y;
export const entranceAt = (ents, x, y) => ents.find((e) => eq(e.door, x, y) || eq(e.threshold, x, y)) || null;
export const entranceByFootprint = (ents, x, y) => ents.find((e) => x >= e.footprint[0] && x <= e.footprint[2] && y >= e.footprint[1] && y <= e.footprint[3]) || null;
export function enterTarget(ent, maps) {
  const s = maps[ent.to]?.spawns[ent.spawn];
  if (!s) throw new Error(`入口 ${ent.id} 指向不存在的 ${ent.to}/${ent.spawn}`);
  return { map: ent.to, x: s.x, y: s.y, facing: s.facing };
}
// 是否应当进门：站在入口格上、朝上、并且"向上被挡住"（顶到屋檐或门内有人），或者是点击建筑走过来的
export function shouldEnter(ent, { x, y, dir, pushBlockedUp, arrivedByClick }) {
  if (!ent || !(eq(ent.door, x, y) || eq(ent.threshold, x, y))) return false;
  if (arrivedByClick) return true;
  return dir === 'up' && !!pushBlockedUp;
}

// 最近的交互点（以格为单位，玩家像素坐标；脚底在格内 y+24）
export function nearestInteract(list, px, py, maxTiles = 1.5) {
  let best = null, bd = maxTiles * TS;
  for (const it of list) { const d = Math.hypot(it.x * TS + 16 - px, it.y * TS + 16 - py); if (d < bd) { bd = d; best = it; } }
  return best;
}
