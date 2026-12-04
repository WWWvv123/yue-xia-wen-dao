// 手机端适配：触屏检测、虚拟摇杆、触屏按钮、防滚动/防缩放。
// 只在触屏 / 粗指针 / 小屏上显示控件；桌面键鼠操作完全不受影响。
// 调试：?touch=1 强制开启触屏界面，?touch=0 强制关闭。
const q = new URLSearchParams(location.search);
const force = q.get('touch');
const mqs = [matchMedia('(pointer: coarse)'), matchMedia('(max-width: 700px)')];
export const isTouch = () => (force === '1' ? true : force === '0' ? false : mqs.some((m) => m.matches));
export const dpr = () => Math.min(2, Math.max(1, window.devicePixelRatio || 1));

// 摇杆输出：x、y ∈ [-1, 1]（已去死区）；active 表示手指按着
export const joy = { x: 0, y: 0, active: false };

const syncClass = () => {
  const t = isTouch();
  document.body.classList.toggle('touch', t);
  if (!t) { joy.x = joy.y = 0; joy.active = false; }
};

function initGuards() {
  // 禁止页面滚动 / 下拉刷新 / 双指缩放 / 长按菜单；可滚动面板（.scroll-ok）除外
  const scrollOk = (el) => el && el.closest && el.closest('.scroll-ok, .bt-log, #dialog .tx, #wd-stats');
  document.addEventListener('touchmove', (e) => { if (!scrollOk(e.target)) e.preventDefault(); }, { passive: false });
  document.addEventListener('touchstart', (e) => { if (e.touches.length > 1 && !scrollOk(e.target)) e.preventDefault(); }, { passive: false });
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => { if (isTouch()) e.preventDefault(); });
  document.addEventListener('dblclick', (e) => { if (isTouch() && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) e.preventDefault(); });
  window.scrollTo(0, 0);
  window.addEventListener('scroll', () => window.scrollTo(0, 0));
}

function initJoystick() {
  const base = document.getElementById('joy'), knob = document.getElementById('joy-knob');
  const R = 46, DEAD = 0.18;
  let pid = null, cx = 0, cy = 0;
  const reset = () => { pid = null; joy.x = joy.y = 0; joy.active = false; knob.style.transform = 'translate(0,0)'; base.classList.remove('on'); };
  const move = (e) => {
    let dx = e.clientX - cx, dy = e.clientY - cy; const l = Math.hypot(dx, dy);
    if (l > R) { dx = dx / l * R; dy = dy / l * R; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    const m = Math.hypot(dx, dy) / R;
    if (m < DEAD) { joy.x = joy.y = 0; joy.active = false; } else { joy.x = dx / R; joy.y = dy / R; joy.active = true; }
  };
  base.addEventListener('pointerdown', (e) => {
    if (pid !== null) return; pid = e.pointerId; base.setPointerCapture(pid); e.preventDefault();
    const r = base.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; base.classList.add('on'); move(e);
  });
  base.addEventListener('pointermove', (e) => { if (e.pointerId === pid) { e.preventDefault(); move(e); } });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) base.addEventListener(ev, (e) => { if (e.pointerId === pid) reset(); });
  window.addEventListener('blur', reset);
  window.addEventListener('yxwd:ui-blocked', reset);
}

// handlers: { act, follow, wardrobe, menu }
export function initTouch(h) {
  initGuards(); initJoystick(); syncClass();
  for (const m of mqs) m.addEventListener?.('change', syncClass);
  window.addEventListener('resize', syncClass); window.addEventListener('orientationchange', syncClass);
  const on = (id, fn) => document.getElementById(id).addEventListener('click', (e) => { e.preventDefault(); fn(); });
  on('t-act', h.act); on('t-follow', h.follow); on('t-wardrobe', h.wardrobe); on('t-menu', h.menu);
}
