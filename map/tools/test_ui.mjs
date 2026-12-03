// 无头 Chrome 端到端测试 + 截图。用法：
//   node tools/test_ui.mjs [页面URL] [截图前缀]
//   例：URL=http://127.0.0.1:8124/map/index.html（story 分支数据挂在 ../data/story/）
//       URL=http://127.0.0.1:8125/map/index.html（无 story 数据 → 自动降级）
// 依赖：npm i playwright-core 与系统 google-chrome / chromium。
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const PAGE = process.argv[2] || process.env.URL || 'http://127.0.0.1:8124/map/index.html';
const PFX = process.argv[3] || '';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../screens/');
fs.mkdirSync(OUT, { recursive: true });
const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const results = []; let fail = 0;
const ok = (c, m) => { results.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; console.log(c ? 'ok  ' : 'FAIL', m); };
const wait = (ms) => page.waitForTimeout(ms);
const Y = (fn, ...a) => page.evaluate(fn, ...a);
const shot = (n) => page.screenshot({ path: OUT + PFX + n });
await page.goto(PAGE);
await page.waitForFunction(() => window.__yx && window.__scene && window.__scene.npcs, null, { timeout: 30000 });
await wait(600);
const source = await Y(() => __yx.state.storySource);
console.log('剧情数据来源：', source);

// ---------- 1. 故事触发：夜里走到后山石阶 (30,8) ----------
await Y(() => { __yx.setTime(1, 'night'); __yx.teleport(30, 10); }); await wait(300);
ok(!(await Y(() => __yx.isBlocking())), '触发前无 UI 阻塞');
await page.keyboard.down('w'); for (let i = 0; i < 20 && !(await Y(() => __yx.isBlocking())); i++) await wait(100); await page.keyboard.up('w'); await wait(300);
ok(await Y(() => __yx.isBlocking()), '走上 (30,8) 触发 1-1 开场');
ok((await Y(() => __yx.events.some((e) => e.type === 'scene' && e.id === '1-1'))), '事件 scene:1-1');
await shot('10_story_1-1_trigger.png');
let guard = 0;
while (guard++ < 30 && await Y(() => document.getElementById('dlg-choices').style.display !== 'flex')) { await Y(() => __yx.advance()); await wait(40); }
await wait(200); await shot('11_story_1-1_choices.png');
ok(await Y(() => document.getElementById('dlg-choices').children.length === 2), '1-1 出现两个选项');
await page.keyboard.press('1'); await wait(500);
// 选 1：心境 +5、沈清梧好感 +3 → 对话结束 → 教学战
await wait(900);
ok(await Y(() => document.getElementById('battle').style.display === 'block'), '1-1 结束后进入教学战（山道野狐）');
ok(await Y(() => __yx.state.xinjing === 55), '选项效果：心境 +5');
ok(await Y(() => __yx.state.affection.shen_qingwu === 33), '选项效果：沈清梧好感 +3');
const tutorialFS = await Y(() => document.querySelector('.bt-title').textContent);
ok(/偷袭/.test(tutorialFS), '教学战为偷袭（' + tutorialFS + '）');
await shot('12_battle_start_ambush.png');

// ---------- 2. 战斗：胜利 ----------
async function playUntilOver(prefer = ['qingyun_sanci', 'jinfeng_jue', 'basic']) {
  for (let i = 0; i < 60; i++) {
    if (await Y(() => document.getElementById('bt-ok'))) return;
    const clicked = await Y((pref) => {
      for (const id of pref) { const b = document.querySelector(`.bt-skills button[data-skill="${id}"]`); if (b && !b.disabled) { b.click(); return id; } } return null;
    }, prefer);
    await wait(120);
    if (!clicked) await wait(200);
  }
}
await playUntilOver(); await wait(200);
await shot('13_battle_log_win.png');
const winText = await Y(() => document.getElementById('bt-result').textContent);
ok(/胜利/.test(winText), '教学战胜利：' + winText.slice(0, 40));
const logText = await Y(() => document.getElementById('bt-log').textContent);
ok(/克制/.test(logText), '战报包含气机克制（金克木）');
await Y(() => document.getElementById('bt-ok').click()); await wait(400);
ok(await Y(() => __yx.state.xp > 0), '胜利获得修为');
ok(await Y(() => __yx.state.flags.n1_1_done === true), '节点 1-1 完成标记');
ok(!(await Y(() => __yx.isBlocking())), '战斗结束后解除阻塞');

// ---------- 3. 逃跑 ----------
await Y(() => { __yx.setTime(2, 'night'); }); await wait(300);
const fleeSeed = await Y(async () => {
  const B = __yx.B, st = __yx.state;
  for (let s = 1; s < 300; s++) {
    const b = B.createBattle(__yx.battleCfg, { player: { name: '林晚', realm: st.realm, skills: ['qingyun_sanci'], weapon: { id: 'jian1' } }, enemies: [{ id: 'shandao_yehu' }], firstStrike: 'front', env: { night: true }, rng: B.mulberry32(s) });
    B.runUntilInput(b); if (!B.needsInput(b)) continue; B.playerAction(b, { type: 'flee' }); if (b.over === 'flee') return s;
  } return null;
});
ok(fleeSeed != null, '找到逃跑可成功的种子 ' + fleeSeed);
await Y((s) => { window.__fleeP = __yx.startFight({ monsterId: 'shandao_yehu', firstStrike: 'front', seed: s }); }, fleeSeed); await wait(900);
await Y(() => document.querySelector('.bt-skills button[data-skill="flee"]').click()); await wait(300);
const fleeText = await Y(() => document.getElementById('bt-result').textContent);
await shot('14_battle_flee.png');
ok(/逃跑成功/.test(fleeText), '逃跑成功：' + fleeText.slice(0, 30));
await Y(() => document.getElementById('bt-ok').click()); await wait(300);
ok((await Y(() => __yx.events.filter((e) => e.type === 'battle:end').pop().result)) === 'flee', 'battle:end 事件 result=flee');

// ---------- 4. 战败 → 居所醒来 ----------
await Y(() => { __yx.setTime(2, 'night'); __yx.teleport(30, 10); __yx.state.lingshi = 100; __yx.state.xinjing = 50; }); await wait(300);
const loseSeed = await Y(() => {
  const B = __yx.B;
  for (let s = 1; s < 300; s++) {
    const b = B.createBattle(__yx.battleCfg, { player: { name: '林晚', realm: 'lianqi3', skills: ['qingyun_sanci'], weapon: { id: 'jian1' }, hpPct: 0.05 }, enemies: [{ id: 'shandao_yehu' }], firstStrike: 'ambushed', env: { night: true }, rng: B.mulberry32(s) });
    let g = 0; while (!b.over && g++ < 50) { B.runUntilInput(b); if (B.needsInput(b)) B.playerAction(b, { type: 'skill', skillId: 'basic' }); }
    if (b.over === 'lose') return s;
  } return null;
});
ok(loseSeed != null, '找到战败种子 ' + loseSeed);
const periodBefore = await Y(() => __yx.state.t);
await Y((s) => { __yx.startFight({ monsterId: 'shandao_yehu', firstStrike: 'ambushed', seed: s, playerHpPct: 0.05 }); }, loseSeed); await wait(900);
await shot('15_battle_start_ambushed_lowhp.png');
await playUntilOver(['basic']); await wait(200);
await shot('16_battle_lose.png');
ok(/战败/.test(await Y(() => document.getElementById('bt-result').textContent)), '战败结算');
await Y(() => document.getElementById('bt-ok').click()); await wait(700);
await shot('17_defeat_wake_fade.png');
await wait(2000);
await shot('18_defeat_wake_dorm.png');
const after = await Y(() => ({ tile: __yx.playerTile(), ling: __yx.state.lingshi, xin: __yx.state.xinjing, t: __yx.state.t, hp: __yx.state.hpPct, ev: __yx.events.filter((e) => e.type === 'defeat_wake').length }));
ok(after.tile[0] === 30 && after.tile[1] === 34, '战败后在外门居所醒来 ' + after.tile);
ok(after.ling === 90 && after.xin === 45, `灵石 −10%（${after.ling}），心境 −5（${after.xin}）`);
ok(after.t > periodBefore, '时间推进到下一个时段');
ok(after.ev === 1, '记录 defeat_wake 事件');

// ---------- 5. 怪物重生：下一个时段 ----------
await Y(() => { __yx.setTime(3, 'night'); __yx.teleport(35, 14); }); await wait(300);
const n0 = await Y(() => __yx.foxes().length);
await Y(() => __yx.contactFox(0, 'front')); await wait(900);
await playUntilOver(['qingyun_sanci', 'jinfeng_jue', 'basic']);
await Y(() => document.getElementById('bt-ok').click()); await wait(400);
const n1 = await Y(() => __yx.foxes().length);
ok(n0 === 2 && n1 === 1, `击败后原地不再出现（${n0}→${n1}）`);
await Y(() => { __yx.setTime(4, 'noon'); }); await wait(200);
ok((await Y(() => __yx.foxes().length)) === 0, '白天没有怪');
await Y(() => { __yx.setTime(4, 'night'); }); await wait(200);
ok((await Y(() => __yx.foxes().length)) === 2, '下个夜晚重生');

// ---------- 6. 同伴参战（≥2 心） ----------
await Y(() => { __yx.state.affection.shen_qingwu = 130; __yx.setTime(5, 'morning'); }); await wait(300);
await Y(() => { __yx.snapNpcs(); const t = __yx.npcInfo().find((n) => n.id === 'shen_qingwu').tile; __yx.teleport(t[0], t[1] + 1); }); await wait(300);
await Y(() => __yx.toggleFollow()); await wait(200);
ok(await Y(() => __yx.state.followers.includes('shen_qingwu')), '好感 ≥2 心的沈清梧可邀请同行');
await Y(() => { __yx.setTime(5, 'night'); __yx.teleport(35, 14); }); await wait(500);
await Y(() => __yx.contactFox(0, 'front')); await wait(900);
const allyCards = await Y(() => [...document.querySelectorAll('.bt-card.ally b')].map((x) => x.textContent));
ok(allyCards.includes('沈清梧') && allyCards.includes('林晚'), '同伴加入战斗：' + allyCards.join('、'));
await shot('19_battle_with_companion.png');
await playUntilOver(['qingyun_sanci', 'jinfeng_jue', 'basic']);
await shot('20_battle_companion_log.png');
await Y(() => document.getElementById('bt-ok').click()); await wait(400);
await Y(() => __yx.toggleFollow());

// ---------- 7. NPC 不穿人 ----------
await Y(() => { __yx.state.affection.shen_qingwu = 30; __yx.setTime(6, 'morning'); }); await wait(300); await Y(() => __yx.snapNpcs());
await Y(() => { __yx.teleport(8, 17); __yx.setTime(6, 'noon'); }); await wait(100);
let minPlayer = 1e9, minPair = 1e9;
for (let i = 0; i < 160; i++) {
  const ps = await Y(() => __yx.npcPx()); const pl = ps.find((p) => p[0] === 'player');
  for (let a = 0; a < ps.length; a++) for (let b = a + 1; b < ps.length; b++) {
    const d = Math.hypot(ps[a][1] - ps[b][1], ps[a][2] - ps[b][2]);
    if (ps[a][0] === 'player' || ps[b][0] === 'player') minPlayer = Math.min(minPlayer, d); else minPair = Math.min(minPair, d);
  }
  await wait(50);
}
const liu = (await Y(() => __yx.npcInfo())).find((n) => n.id === 'liu_zhanglao');
ok(liu.loc !== 'elder', '刘长老正午离开长老院走动（' + liu.loc + '）');
console.log('最小距离 玩家-NPC', minPlayer.toFixed(1), 'NPC-NPC', minPair.toFixed(1));
ok(minPlayer >= 12, `NPC 没有穿过玩家（最近 ${minPlayer.toFixed(1)}px）`);
ok(minPair >= 12, `NPC 之间没有重叠（最近 ${minPair.toFixed(1)}px）`);

// ---------- 8. 温行之夜路走后墙小路 ----------
await Y(() => { __yx.setTime(8, 'noon'); }); await wait(200); await Y(() => __yx.snapNpcs());
await Y(() => { __yx.state.paused = true; __yx.teleport(2, 2); __yx.setTime(8, 'night'); });
const trail = [];
for (let i = 0; i < 500; i++) { const w = (await Y(() => __yx.npcInfo())).find((n) => n.id === 'wen_xingzhi'); trail.push(w.tile.join(',')); if (w.walking === 0 && i > 5) break; await wait(80); }
const onBackWall = trail.filter((t) => t.split(',')[1] === '16' && +t.split(',')[0] >= 20 && +t.split(',')[0] <= 26).length;
ok(onBackWall >= 5, `温行之走后墙小路 (20,16)→(26,16)（${onBackWall} 格）`);
ok(trail[trail.length - 1] === '28,14', '最终到藏书阁二楼 (28,14)');
await Y(() => { __yx.state.paused = false; });

// ---------- 9. 1-2：断剑鞘（选项 + after） ----------
await Y(() => { __yx.setTime(2, 'morning'); __yx.teleport(8, 16); window.__xj0 = __yx.state.xinjing; }); await wait(300);
await page.keyboard.down('w'); for (let i = 0; i < 20 && !(await Y(() => __yx.isBlocking())); i++) await wait(100); await page.keyboard.up('w'); await wait(300);
const ev12 = await Y(() => __yx.events.some((e) => e.type === 'scene' && e.id === '1-2'));
ok(ev12, '走进长老院触发 1-2');
if (ev12) {
  await shot('21_story_1-2.png');
  let g2 = 0; while (g2++ < 20 && await Y(() => document.getElementById('dlg-choices').style.display !== 'flex')) { await Y(() => __yx.advance()); await wait(40); }
  await page.keyboard.press('2'); await wait(300); await shot('22_story_1-2_after_choice.png');
  ok(await Y(() => document.getElementById('dlg-text').textContent.includes('晚儿')), '选「什么也没捡到」播放 after 对白');
  ok(await Y(() => __yx.state.xinjing - window.__xj0 === -5), '心境 −5');
  for (let i = 0; i < 6; i++) { await Y(() => __yx.advance()); await wait(40); }
  ok(await Y(() => __yx.state.items.includes('断剑鞘')), '保留断剑鞘');
}

const real = errs.filter((e) => !/GL Driver|GPU stall/.test(e));
const expected404 = source === 'fallback' ? real.filter((e) => /404/.test(e)) : [];
const unexpected = real.filter((e) => !expected404.includes(e));
ok(unexpected.length === 0, `控制台无错误（${unexpected.length}；降级模式预期的 story 404：${expected404.length}）`);
if (unexpected.length) console.log(unexpected);
fs.writeFileSync(OUT + PFX + 'ui_test_report.txt', `source=${source}\n` + results.join('\n') + '\n' + unexpected.join('\n'));
await browser.close();
console.log(fail ? `\n${fail} 项失败` : '\n全部通过');
process.exit(fail ? 1 : 0);
