# 战斗核心 battle-core（小胡桃）

`map/src/battle-core.js` 是纯逻辑的回合制战斗模块，不依赖 Phaser，接 `main.js` 里的 `battle:enter` 事件用。

- 数值来自 `map/data/config/` 下的 realms / elements / skills / weapons / monsters.json。
- 主要接口：`createBattle(cfg, opts)`、`needsInput`、`availableSkills`、`playerAction`、`runUntilInput`、`settle`。
- `opts.firstStrike`：`ambush`（偷袭，敌人首回合不能动）、`front`（按身法排）、`ambushed`（被偷袭）。
- Boss 和剧情战不能逃；逃跑成功后 3 秒免追；输了按 monsters.json 的 defeat 规则结算。

测试：`node map/tools/test_battle.mjs`（16 条）。平衡模拟：`node map/tools/sim_battle.mjs`。

平衡调整（按模拟结果）：温行之 HP 1020→760、攻击 50→42；精英倍率 HP 1.2→2.2、攻击→1.15。
练气8 单人约 68% 胜率、8–9 回合；提前揭穿或带同伴约 95–100%、6–7 回合。

## 剧情 / 首领战触发 battle-gate

`map/src/battle-gate.js` 会读 `data/story/chapter1_nodes.json` 里的 `trigger`，接口是 `checkTrigger(node, ctx)`、`findTriggerable(nodes, ctx)` 和 `bossBattleOpts(node, ctx)`。
1-9 只在夜里触发。正常要第 13 天起，并且 1-8 已经完成；如果 `flags.wen_exposed` 为真，第 6 天起就能提前触发，不需要 1-8，这时会带上 `earlyReveal`。
测试：`node map/tools/test_battle_gate.mjs [nodes.json 路径]`，共 10 条。
