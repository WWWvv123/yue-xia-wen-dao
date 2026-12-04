// 4 向 A*。isWalkable(x,y) -> bool。返回 [{x,y}...]（含起点），失败返回 null。
export function aStar(W, H, isWalkable, from, to, cost) {   // cost(x,y)->单格代价(>=0.4)，可选；用来让 NPC 偏好小路
  if (from.x === to.x && from.y === to.y) return [{ x: from.x, y: from.y }];
  if (!isWalkable(to.x, to.y)) return null;
  const key = (x, y) => y * W + x;
  const g = new Map([[key(from.x, from.y), 0]]);
  const prev = new Map();
  const open = [{ x: from.x, y: from.y, f: 0 }];
  const closed = new Set();
  const MINC = cost ? 0.4 : 1;
  const h = (x, y) => (Math.abs(x - to.x) + Math.abs(y - to.y)) * MINC;
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    const ck = key(cur.x, cur.y);
    if (closed.has(ck)) continue;
    closed.add(ck);
    if (cur.x === to.x && cur.y === to.y) {
      const out = [{ x: cur.x, y: cur.y }];
      let k = ck;
      while (prev.has(k)) { k = prev.get(k); out.push({ x: k % W, y: (k / W) | 0 }); }
      return out.reverse();
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || !isWalkable(nx, ny)) continue;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      const ng = g.get(ck) + (cost ? cost(nx, ny) : 1);
      if (ng < (g.has(nk) ? g.get(nk) : Infinity)) {
        g.set(nk, ng); prev.set(nk, ck);
        open.push({ x: nx, y: ny, f: ng + h(nx, ny) });
      }
    }
  }
  return null;
}
