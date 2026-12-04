// 回合制战斗界面（DOM 覆盖层）。逻辑全部在 battle-core.js（小胡桃），这里只负责显示和输入。
import * as B from './battle-core.js?v=71888d3b3f';

const $ = (id) => document.getElementById(id);
const hpBar = (v, max, cls) => `<div class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, (v / max) * 100))}%"></i><span>${Math.max(0, Math.round(v))}/${max}</span></div>`;
const STATUS_NAME = { stun: '定身', defDown: '破防', burn: '灼烧', slow: '减速', seal: '封印', xinmo: '心魔', speedUp: '身法↑', dodgeNext: '闪避', regen: '回春' };

// b: createBattle 返回的对象；返回 Promise<settle结果>
export function runBattleUI(b, { title = '战斗', realmName = (id) => id } = {}) {
  const root = $('battle'); root.style.display = 'block';
  let target = null, logLen = 0, lastRound = 0, resolveFn;
  const done = new Promise((r) => (resolveFn = r));
  root.innerHTML = `<div class="bt-box"><div class="bt-title"></div><div class="bt-enemies"></div><div class="bt-log" id="bt-log"></div>
    <div class="bt-allies"></div><div class="bt-skills"></div><div class="bt-result" id="bt-result"></div></div>`;
  const q = (s) => root.querySelector(s);
  const card = (u, isEnemy) => {
    const st = (u.statuses || []).map((s) => STATUS_NAME[s.id] || s.id).join(' ');
    const shield = u.shield ? ` 盾${Math.round(u.shield)}` : '';
    return `<div class="bt-card ${isEnemy ? 'enemy' : 'ally'} ${u.alive ? '' : 'dead'} ${isEnemy && target === u.id ? 'sel' : ''}" data-id="${u.id}">
      <b>${u.name}</b> <small>${realmName(u.realm)}${u.element ? ' · ' + u.element : ''}${u.isPlayer ? '' : ''}</small>
      ${hpBar(u.hp, u.maxHp, 'hp')}${hpBar(u.mp, u.maxMp, 'mp')}<small class="st">${st}${shield}</small></div>`;
  };
  function render() {
    const en = b.units.filter((u) => u.side === 'enemy'), al = b.units.filter((u) => u.side === 'ally');
    if (!en.some((e) => e.id === target && e.alive)) target = en.find((e) => e.alive)?.id ?? null;
    q('.bt-title').textContent = `${title} · 第 ${b.round} 回合` + (b.firstStrike === 'ambush' ? ' · 偷袭' : b.firstStrike === 'ambushed' ? ' · 被偷袭' : '');
    q('.bt-enemies').innerHTML = en.map((u) => card(u, true)).join('');
    q('.bt-allies').innerHTML = al.map((u) => card(u, false)).join('');
    const lg = $('bt-log'); for (; logLen < b.log.length; logLen++) {
      const e = b.log[logLen]; if (e.round !== lastRound) { lastRound = e.round; lg.insertAdjacentHTML('beforeend', `<div class="rd">—— 第 ${e.round} 回合 ——</div>`); }
      lg.insertAdjacentHTML('beforeend', `<div>${e.text}</div>`);
    } lg.scrollTop = lg.scrollHeight;
    const sk = q('.bt-skills'); sk.innerHTML = '';
    if (b.over) { finish(); return; }
    if (!B.needsInput(b)) return;
    B.availableSkills(b).forEach((a, i) => {
      const btn = document.createElement('button'); btn.disabled = !a.usable; btn.dataset.skill = a.skill.id;
      btn.innerHTML = `<span class="k">${i + 1}</span> ${a.skill.name}<small> 灵${a.cost}${a.skill.cooldown ? ' 冷' + a.skill.cooldown : ''}${a.skill.element ? ' ' + a.skill.element : ''}${a.reason ? ' · ' + a.reason : ''}</small>`;
      btn.title = a.skill.effect || ''; btn.onclick = () => act({ type: 'skill', skillId: a.skill.id, target });
      sk.appendChild(btn);
    });
    const fl = document.createElement('button'); fl.dataset.skill = 'flee'; fl.innerHTML = `<span class="k">F</span> 逃跑<small>${b.story ? ' · 此战不可逃' : ''}</small>`; fl.disabled = b.story;
    fl.onclick = () => act({ type: 'flee' }); sk.appendChild(fl);
  }
  function act(a) { if (!B.needsInput(b)) return; B.playerAction(b, a); B.runUntilInput(b); render(); }
  root.onclick = (e) => { const c = e.target.closest('.bt-card.enemy'); if (c && !b.over) { target = c.dataset.id; render(); } };
  const onKey = (e) => {
    if (root.style.display === 'none' || b.over) return;
    if (e.key.toLowerCase() === 'f') { const f = q('[data-skill="flee"]'); if (f && !f.disabled) f.click(); return; }
    const n = +e.key; if (n >= 1 && n <= 9) { const btn = q('.bt-skills').querySelectorAll('button')[n - 1]; if (btn && !btn.disabled) btn.click(); }
  };
  window.addEventListener('keydown', onKey);
  function finish() {
    window.removeEventListener('keydown', onKey);
    const res = B.settle(b);
    const msg = res.result === 'win' ? `胜利！修为 +${res.xp}${res.drops?.length ? '，获得 ' + res.drops.join('、') : ''}（${res.rounds} 回合，剩余气血 ${res.hpLeft}）`
      : res.result === 'flee' ? `逃跑成功。怪物 ${res.graceSec} 秒内不会再追。` : `战败……将在外门居所醒来，推进到下一个时段；灵石 −${Math.round(res.lingshiLoss * 100)}%，心境 ${res.xinjing}。`;
    const r = $('bt-result'); r.style.display = 'block'; r.className = 'bt-result ' + res.result;
    r.innerHTML = `<div>${msg}</div><button id="bt-ok">${document.body.classList.contains('touch') ? '继续' : '继续 (空格)'}</button>`;
    const go = () => { window.removeEventListener('keydown', onSpace); root.style.display = 'none'; root.innerHTML = ''; resolveFn({ res, battle: b }); };
    const onSpace = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); go(); } };
    $('bt-ok').onclick = go; setTimeout(() => window.addEventListener('keydown', onSpace), 150);
  }
  B.runUntilInput(b); render();
  return done;
}
