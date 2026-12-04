import * as SV from '../src/save.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const state = { t: 3 * 1440 + 1200, weather: 'rain', flags: { n1_1_done: true }, affection: { shen_qingwu: 40 }, gainedToday: {}, talkedDay: { shen_qingwu: 4 }, realm: 'lianqi_2', xp: 12, lingshi: 90, xinjing: 45, hpPct: 0.6, items: ['断剑鞘'], followers: [], battles: 2, nodesDone: ['1-1'], paused: true, frozen: false, outfitTags: () => [] };
const maps = { outer: { W: 60, H: 45, walkable: (x, y) => !(x === 0 && y === 0) }, dorm: { W: 14, H: 11 } };
const fb = { map: 'outer', x: 50, y: 14, facing: 'down' };

ok(SV.SAVE_KEY === 'yxwd.save.v1' && SV.SAVE_VERSION === 1, '存档 key 带版本号 yxwd.save.v1');
const s = SV.makeSave({ map: 'dorm', x: 6, y: 9, facing: 'up', state, day: 4, period: 'night', now: 123 });
ok(s.v === 1 && s.map === 'dorm' && s.pos.x === 6 && s.pos.y === 9 && s.facing === 'up' && s.day === 4 && s.period === 'night' && s.savedAt === 123, 'makeSave：地图/坐标/朝向/日/时段');
ok(!('paused' in s.state) && !('frozen' in s.state) && !('outfitTags' in s.state), '运行时字段（paused/frozen/函数）不进档');
state.flags.later = true; ok(!s.state.flags.later, 'makeSave 深拷贝（之后改 state 不影响存档）'); delete state.flags.later;

const st = mem(); ok(SV.writeSave(st, s), 'writeSave 成功'); ok(st.m.has('yxwd.save.v1'), '写到版本化 key');
const r = SV.readSave(st, { maps, fallback: fb });
ok(r.ok && JSON.stringify(r.save) === JSON.stringify(s), 'readSave 往返一致');
const tgt = { t: 0, flags: {}, paused: false, keep: 'x' }; SV.applySave(tgt, r.save);
ok(tgt.t === state.t && tgt.flags.n1_1_done && tgt.items[0] === '断剑鞘' && tgt.nodesDone[0] === '1-1' && tgt.weather === 'rain', 'applySave 写回 t/flags/items/nodesDone/weather');
ok(tgt.paused === false && tgt.keep === 'x', 'applySave 不碰白名单外字段');
tgt.items.push('x'); ok(r.save.state.items.length === 1, 'applySave 深拷贝');

ok(!SV.readSave(mem()).ok && SV.readSave(mem()).reason === '无存档', '没有存档 → ok:false 无存档');
ok(SV.parseSave('{bad').reason === 'JSON 损坏', '坏 JSON → JSON 损坏');
ok(!SV.parseSave(JSON.stringify({ ...s, v: 0 })).ok, '旧版本号拒绝');
ok(!SV.parseSave(JSON.stringify({ v: 1, map: 'dorm' })).ok, '缺字段拒绝');
const u = SV.parseSave(JSON.stringify({ ...s, map: 'nowhere' }), { maps, fallback: fb });
ok(u.ok && u.save.map === 'outer' && u.save.pos.x === 50 && u.fixes.length, '未知地图 → 回落到外门出生点');
ok(!SV.parseSave(JSON.stringify({ ...s, map: 'nowhere' }), { maps }).ok, '未知地图且无回落 → 拒绝');
const oob = SV.parseSave(JSON.stringify({ ...s, pos: { x: 99, y: 3 } }), { maps, fallback: fb });
ok(oob.ok && oob.save.map === 'outer', '越界坐标 → 回落');
const wall = SV.parseSave(JSON.stringify({ ...s, map: 'outer', pos: { x: 0, y: 0 } }), { maps, fallback: fb });
ok(wall.ok && wall.save.pos.x === 50, '站在墙里 → 回落');
const typ = SV.parseSave(JSON.stringify({ ...s, state: { ...s.state, flags: 'oops', hpPct: 7, t: -5 } }), { maps, fallback: fb });
ok(typ.ok && !('flags' in typ.save.state) && typ.save.state.hpPct === 1 && typ.save.state.t === 0, '类型错误字段丢弃、hpPct 夹到 [0.05,1]、t≥0');
ok(SV.parseSave(JSON.stringify({ ...s, facing: 'north' })).save.facing === 'down', '非法朝向 → down');
SV.clearSave(st); ok(!st.m.has('yxwd.save.v1'), 'clearSave 删除');
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); }, removeItem() {} };
ok(SV.writeSave(broken, s) === false && SV.readSave(broken).ok === false, 'localStorage 不可用时不抛错');
