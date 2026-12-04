// 地图存档（纯逻辑，无 DOM / Phaser）：当前地图、格坐标、朝向 + 游戏状态（日/时段在 t 里，flags 等）。
// 存到 localStorage[SAVE_KEY]，带版本号；读档时校验、修正，坏档返回 { ok:false, reason }。
export const SAVE_VERSION = 1;
export const SAVE_KEY = `yxwd.save.v${SAVE_VERSION}`;
export const FACINGS = ['down', 'left', 'right', 'up'];
// 存进档的状态字段（白名单；paused/frozen/warns/函数等运行时字段不存）
export const STATE_KEYS = ['t', 'weather', 'flags', 'affection', 'gainedToday', 'talkedDay', 'realm', 'xp', 'lingshi', 'xinjing', 'hpPct', 'items', 'followers', 'battles', 'nodesDone'];
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const TYPES = { t: 'number', weather: 'string', flags: 'object', affection: 'object', gainedToday: 'object', talkedDay: 'object', realm: 'string', xp: 'number', lingshi: 'number', xinjing: 'number', hpPct: 'number', items: 'array', followers: 'array', battles: 'number', nodesDone: 'array' };
const typeOk = (k, v) => { const t = TYPES[k]; return t === 'array' ? Array.isArray(v) : t === 'object' ? isObj(v) : typeof v === t && (t !== 'number' || Number.isFinite(v)); };

export function makeSave({ map, x, y, facing, state, day, period, now = Date.now() }) {
  const st = {}; for (const k of STATE_KEYS) if (state[k] !== undefined) st[k] = clone(state[k]);
  return { v: SAVE_VERSION, savedAt: now, map, pos: { x: Math.floor(x), y: Math.floor(y) }, facing: FACINGS.includes(facing) ? facing : 'down', day, period, state: st };
}

// maps: { id: {W,H,walkable?} }，用来校验地图 id 与坐标；fallback: { map, x, y, facing } 坐标非法时回落
export function validateSave(obj, { maps = null, fallback = null } = {}) {
  if (!isObj(obj)) return { ok: false, reason: '不是对象' };
  if (obj.v !== SAVE_VERSION) return { ok: false, reason: `版本不符（${obj.v}，需要 ${SAVE_VERSION}）` };
  if (typeof obj.map !== 'string' || !isObj(obj.pos) || !isObj(obj.state)) return { ok: false, reason: '缺字段' };
  const s = { ...obj, pos: { ...obj.pos }, state: {} }; const fixes = [];
  for (const k of STATE_KEYS) { if (k in obj.state) { if (typeOk(k, obj.state[k])) s.state[k] = clone(obj.state[k]); else fixes.push(`丢弃 ${k}`); } }
  if (s.state.hpPct != null) s.state.hpPct = Math.min(1, Math.max(0.05, s.state.hpPct));
  if (s.state.t != null && s.state.t < 0) { s.state.t = 0; fixes.push('t<0'); }
  if (!FACINGS.includes(s.facing)) { s.facing = 'down'; fixes.push('朝向'); }
  if (maps) {
    const m = maps[s.map];
    const bad = !m || !Number.isInteger(s.pos.x) || !Number.isInteger(s.pos.y) || s.pos.x < 0 || s.pos.y < 0 || s.pos.x >= m.W || s.pos.y >= m.H || (m.walkable && !m.walkable(s.pos.x, s.pos.y));
    if (bad) {
      if (!fallback) return { ok: false, reason: `地图/坐标无效（${s.map} ${s.pos.x},${s.pos.y}）` };
      fixes.push(`位置回落 ${s.map}(${s.pos.x},${s.pos.y}) → ${fallback.map}(${fallback.x},${fallback.y})`);
      s.map = fallback.map; s.pos = { x: fallback.x, y: fallback.y }; s.facing = fallback.facing || 'down';
    }
  }
  return { ok: true, save: s, fixes };
}

export function parseSave(str, opts) {
  if (str == null || str === '') return { ok: false, reason: '无存档' };
  let obj; try { obj = JSON.parse(str); } catch { return { ok: false, reason: 'JSON 损坏' }; }
  return validateSave(obj, opts);
}
// 把存档里的状态写回 state（只写白名单字段，深拷贝）
export function applySave(state, save) { for (const k of STATE_KEYS) if (k in save.state) state[k] = clone(save.state[k]); return state; }

export function writeSave(storage, save, key = SAVE_KEY) { try { storage.setItem(key, JSON.stringify(save)); return true; } catch { return false; } }
export function readSave(storage, opts, key = SAVE_KEY) { let s = null; try { s = storage.getItem(key); } catch { /* 隐私模式 */ } return parseSave(s, opts); }
export function clearSave(storage, key = SAVE_KEY) { try { storage.removeItem(key); } catch { /* */ } }
