# 战斗核心 battle-core（小胡桃）

`map/src/battle-core.js` 是纯逻辑的回合制战斗模块，不依赖 Phaser，接 `main.js` 里的 `battle:enter` 事件用。

- 数值来自 `map/data/config/` 下的 realms / elements / skills / weapons / monsters.json。
- 主要接口：`createBattle(cfg, opts)`、`needsInput`、`availableSkills`、`playerAction`、`runUntilInput`、`settle`。
- `opts.firstStrike`：`ambush`（偷袭，敌人首回合不能动）、`front`（按身法排）、`ambushed`（被偷袭）。
- Boss 和剧情战不能逃；逃跑成功后 3 秒免追；输了按 monsters.json 的 defeat 规则结算。

测试：`node map/tools/test_battle.mjs`（16 条）。平衡模拟：`node map/tools/sim_battle.mjs`。

平衡调整（按模拟结果）：温行之 HP 1020→760、攻击 50→42；精英倍率 HP 1.2→2.2、攻击→1.15。
练气8 单人约 68% 胜率、8–9 回合；提前揭穿或带同伴约 95–100%、6–7 回合。
