// 室内地图数据自检：门/出生点/交互点、入口与外门图一致、可达性。node tools/test_interiors.mjs
import fs from 'fs';
import * as M from '../src/maps.js';
import { aStar } from '../src/pathfind.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
const R = new URL('../', import.meta.url).pathname;
const J = (p) => JSON.parse(fs.readFileSync(R + p, 'utf8'));
const reg = J('data/interiors.json');
const outer = M.gridOf(J('assets/tiles/waimen.json'));
const maps = {}; for (const [id, m] of Object.entries(reg.maps)) maps[id] = M.parseInterior(J(m.file));
const reach = (g, a, b) => !!aStar(g.W, g.H, g.walkable, { x: a[0], y: a[1] }, { x: b[0], y: b[1] });

ok(['library_f1', 'library_f2', 'dorm', 'elder', 'canteen'].every((k) => maps[k]), '五张室内图都已登记');
for (const [id, m] of Object.entries(maps)) {
  ok(m.id === id && m.name, `${id}：地图属性 id/name（${m.name}）`);
  const sp = Object.entries(m.spawns);
  ok(sp.length && sp.every(([, s]) => m.walkable(s.x, s.y) && !M.onAnyDoor(m.doors, s.x, s.y)), `${id}：出生点可走且不压在门上`);
  const s0 = [sp[0][1].x, sp[0][1].y];
  ok(m.doors.length && m.doors.every((d) => d.tiles.every(([x, y]) => m.walkable(x, y) && reach(m, s0, [x, y]))), `${id}：所有门可达`);
  ok(m.interacts.length >= 3 && m.interacts.every((it) => it.id && it.kind && [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => m.walkable(it.x + dx, it.y + dy) && reach(m, s0, [it.x + dx, it.y + dy]))), `${id}：≥3 个交互点且都能走到旁边`);
  for (const d of m.doors) {
    const t = M.resolveDoor(d, maps);
    if (t.map === M.OUTER) ok(reg.entrances.some((e) => e.to === id && e.door[0] === t.x && e.door[1] === t.y) && outer.walkable(t.x, t.y), `${id}/${d.id}：出门回到外门入口格 (${t.x},${t.y})`);
    else ok(maps[t.map].walkable(t.x, t.y) && !M.onAnyDoor(maps[t.map].doors, t.x, t.y), `${id}/${d.id} → ${t.map}(${t.x},${t.y})`);
  }
}
const f1u = maps.library_f1.doors.find((d) => d.to === 'library_f2'), f2d = maps.library_f2.doors.find((d) => d.to === 'library_f1');
ok(f1u && f2d && JSON.stringify(f1u.tiles) === JSON.stringify(f2d.tiles), '藏书阁楼梯：一楼上楼与二楼下楼同一位置');
ok(!maps.library_f2.doors.some((d) => d.to === M.OUTER), '二楼只能走楼梯，不能直接出门');
for (const e of reg.entrances) {
  ok(outer.walkable(...e.door) && outer.walkable(...e.threshold), `入口 ${e.name}：door${JSON.stringify(e.door)} / threshold${JSON.stringify(e.threshold)} 在外门图可走`);
  ok(!outer.walkable(e.threshold[0], e.threshold[1] - 1), `入口 ${e.name}：threshold 上方是屋檐（顶住即进门）`);
  ok(reach(outer, [50, 14], e.door), `入口 ${e.name}：从出生点可达`);
  const t = M.enterTarget(e, maps); ok(maps[t.map].walkable(t.x, t.y), `入口 ${e.name} → ${t.map}(${t.x},${t.y}) ${t.facing}`);
  ok(M.entranceByFootprint(reg.entrances, e.footprint[0], e.footprint[1]) === e, `入口 ${e.name}：点击建筑占地可识别`);
}
const lib = reg.entrances[0];
ok(M.shouldEnter(lib, { x: 28, y: 14, dir: 'up', pushBlockedUp: true }), 'shouldEnter：threshold 向上顶住 → 进');
ok(!M.shouldEnter(lib, { x: 28, y: 14, dir: 'left', pushBlockedUp: false }), 'shouldEnter：在 threshold 横走 → 不进（居所门内一排 NPC 仍可走到）');
ok(!M.shouldEnter(lib, { x: 28, y: 15, dir: 'up', pushBlockedUp: false }), 'shouldEnter：门口正常往上走 → 先不进');
ok(M.shouldEnter(lib, { x: 28, y: 15, dir: 'up', pushBlockedUp: true }), 'shouldEnter：门口往上被人挡住 → 进');
ok(M.shouldEnter(lib, { x: 28, y: 15, dir: 'down', arrivedByClick: true }), 'shouldEnter：点击建筑走到门口 → 进');
ok(!M.shouldEnter(lib, { x: 20, y: 20, dir: 'up', pushBlockedUp: true }), 'shouldEnter：不在入口格 → 不进');
const near = M.nearestInteract(maps.dorm.interacts, 2 * 32 + 16, 2 * 32 + 16);
ok(near && near.id === 'bed', 'nearestInteract：床边按 E 是「床」');
ok(M.nearestInteract(maps.dorm.interacts, 7 * 32 + 16, 6 * 32 + 24) === null, 'nearestInteract：房间中间没有交互点');
