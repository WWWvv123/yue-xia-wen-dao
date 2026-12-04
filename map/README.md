# 《月下问道》· 青云宗外门 可走动地图原型

Phaser 3 + Tiled JSON 瓦片地图，纯静态，**离线可跑**（phaser 已本地打包，无 CDN）。
地图 60×45 格、每格 32px（1920×1440），镜头跟随林晚。布局、坐标、走位、触发点以番番《第一章地图布局_v1》为准，数值取自小胡桃 `data/config/*.json`。

## 运行

```bash
cd yuexia-map            # 仓库里是 map/
python3 -m http.server 8123
# 浏览器打开 http://127.0.0.1:8123/index.html
```
必须走 HTTP（`fetch` 读 JSON），直接双击打开 `file://` 不行。URL 参数：`?speed=6`（现实 1 秒=游戏分钟数）、`?zoom=1.5`、`?weather=rain`。

## 操作

| 键 | 作用 |
|---|---|
| WASD / 方向键 | 移动（有墙/建筑/树/悬崖碰撞） |
| 鼠标点地面 | A* 寻路走过去（按方向键取消） |
| E / 空格 / 回车 | 与身边 NPC 交谈、调查触发点、对话翻页 |
| 走到 NPC 身上 | 碰撞也会搭话（NPC 停着时） |
| C | 衣橱 / 立绘面板 |
| T 或「跳过时段」 | 晨→午→夜→次日晨 |
| Tab | 日程表（每个 NPC 当前命中的日程表与位置） |
| 顶栏按钮 | 下一天、切换天气（晴/雨）、解锁出口（调试）、暂停时钟 |

时钟：一天 05:00 开始；晨 05–11、午 11–18、夜 18–次日 05；默认现实 1 秒 = 6 游戏分钟（一整天约 4 分钟）。对话/衣橱打开时时钟暂停。

## 已实现

- 林晚（24 岁成年女性）移动、碰撞、相机跟随、点击寻路。
- 外门全部地点：山门、守山哨、长老院、藏书阁（含二楼）、演武坪、执法堂、丹房、膳堂、外门居所（含屋顶）、后山石阶、望月崖、后山道口，入口格坐标与布局文档一致。
- 6 个 NPC：沈清梧、苏小禾、刘长老、温行之、赵砚（守山哨），叶归尘按文档**本图不出现**（日程全为 offmap，数据保留）。
- 日程：`priority = 剧情 > 节日 > 好感 > 天气 > 默认` 作为数据；时段切换时 NPC 沿 A* 路径**走过去**（不瞬移）。已接入：默认表、雨天表、查案表（剧情）、赶集表（节日，每 5 日）、好感 3 心表、刘长老 1-10、温行之暴露表；沈清梧夜里好感 ≥120 才上屋顶，否则回居所休息；苏小禾午时走出山门离图，晨时从山门走回来。
- 温行之夜路（第 6 日起）：走 `(20,18)→(20,16)→(26,16)` 后墙小路进藏书阁二楼，不走主路；夜里靠近他（<2.5 格，穿「夜行」风格衣装<1.5 格）会被发现：好感 −30（夜行装 ×0.6），记录事件；在二楼与他对话 → 事件 `wen_caught`（提前进入 1-9 的钩子）。
- 对话：台词来自剧情 v2；好感按 affinity.json（−300..300，每 60 一颗心，阶段名）显示；每日每人首次对话涨好感 = 6 ×(1+魅力/100)×审美×场合×气机，日上限 30。
- 衣橱 + 立绘：直接用 nikki-std 的分层标准（560×1120 同画布图层，按 z 排序，无对位参数）；换装即时同步到对话框里林晚的半身立绘（NPC 立绘暂用放大的像素小人）。衣橱里列出各 NPC 对当前穿搭的审美/场合/气机系数与预计好感。
- 遇敌：明雷。仅「后山石阶」（x26–40,y5–11）**夜间**出现 3 只山道野狐（巡逻半径 3 格、视野 3 格、追击 4 秒、头顶「！」，取自 monsters.json）；白天/主路/室内无怪。碰到即触发钩子：`window` 事件 `yxwd:battle:enter`（并写日志/提示「进入回合制战斗」），**没有战斗**，野狐 3 秒免疫后继续巡逻。
- 出口：山门(30,42)需 `n1_4_done`，后山道口(52,4)需 `n1_6_done`，未解锁时靠近显示一句提示（不是空气墙）；解锁后只发 `map:exit` 事件，目标地图尚未制作。
- 触发点：巡夜铃停、断剑鞘、白色丝线、缺页书架、屋顶梯子、二楼锁门、望月崖（见 waimen.json 的 `triggers` 层与 dialogues.json 的 `events`）。

## 数据格式

| 文件 | 内容 |
|---|---|
| `assets/tiles/waimen.json` | Tiled 格式。图层：`ground`、`objects`（碰撞：tileset 中带 `collides` 属性的 gid）、对象层 `locations`（点：id/kind/spots）、`triggers`（trigger：id/mode(auto\|interact)/cond JSON；exit：target/unlockFlag/lockedHint）、`zones`（encounter 矩形：period/enemy/count）、`spawns`。 |
| `data/npcs.json` | `priority` 优先级数组；每个 NPC 的 `tables[]`：`{id,name,priority,cond,slots:{morning,noon,night}}`。slot 为地点 id 或 `{loc,via:[[x,y]..],requires,else}`；特殊地点 `offmap`/`hidden`。cond 键：`flag/notFlag/dayMin/dayMax/dayEvery[模,余]/weather/moon/affectionMin`。性格/喜好/讨厌/气机/初始好感按 id 从 `data/config/affinity.json` 合并。 |
| `data/dialogues.json` | `npcs.<id>.contexts.<地点id\|default>` 为若干句 `{s,t}`；`hostile`；`events.<触发id>`：`lines/toast/log/setFlags`。 |
| `data/wardrobe_styles.json` | 每件衣服 `{dims 五维, tags 风格, qi}`（**占位值**，待并入 items.json）与 `_occasion`（地点→场合风格）。 |
| `data/config/affinity.json`、`monsters.json` | 小胡桃的配置，原样复制。 |
| `assets/wardrobe/` | nikki-std 的 `items.json` + `layers/*.png`。 |

重新生成地图/贴图：`python3 tools/gen_assets.py`（需要 Pillow；改地图改这个脚本，或把 waimen.json 拖进 Tiled 编辑，tileset 为 `tiles/tileset.png`）。
测试：`node tools/test_schedule.mjs`（日程优先级）；`npm i playwright-core && node tools/shoot.mjs`（无头 Chrome 跑一遍并截图到 `screens/`，同时写 `screens/report.json`）。

## 截图（screens/）

`01_overview_morning`（总览，晨）、`02_talk_shen_qingwu`（对话+好感+立绘）、`03_wardrobe`（衣橱）、`04_dialogue_portrait_cape`（换披风后的对话立绘）、`05_night_npcs_overview`（夜间 NPC 位置，含夜间野狐）、`05b_wen_back_wall_route`（温行之走后墙小路）、`06_monster_zone_night`、`07_battle_hook`、`08_locked_exit`。

## 接入主仓库（WWWvv123/yue-xia-wen-dao）

- 主仓库是单个巨大 `index.html` + `assets/`。本原型**不改根 `index.html`**：整个目录放在 `map/`，自带 `index.html`，所有路径相对，GitHub Pages 上即 `…/yue-xia-wen-dao/map/`。
- 分支 `feat/map-outer-sect`，PR 由 Muse/君主按规则合并；本地提交，未推送。
- 以后接入主游戏：① 主页加一个入口链接/按钮到 `map/`；② 或把 `src/` 作为模块，在主页的 `<div id="map-view">` 里挂 Phaser，监听 `yxwd:*` 事件（`battle:enter`、`map:exit`、`trigger`、`period`、`tail_spotted`、`wen_caught`）把战斗/剧情交给主游戏；③ 存档接口：`window.__yx.state`（flags、affection、t、weather）可序列化；穿搭存在 `localStorage['yxwd.outfit']`，与主游戏换装合并时以 nikki-std 图层标准为准。
- `assets/wardrobe/` 是 nikki-std 的副本（4.5MB），正式合并时应改为引用主仓库统一的分层资源，避免两份。

## 已知限制

- 无战斗、无存档、无真正的相邻地图（青石镇/后山只是锁住的出口）；流程标记（n1_4_done 等）用调试按钮设置，没接主线。
- 没有「室内」场景：建筑只有门洞+一格室内，NPC 站在入口格；二楼用同一格表示；居所屋顶只是一格标记。
- 地图与角色都是程序绘制：瓦片/小人很朴素；遮挡简单（树/屋顶始终画在角色下层，没有"走到树后面被遮住"）。
- NPC 之间、NPC 与玩家无碰撞（可穿过）；NPC 立绘用小像素人放大代替；只有林晚有分层立绘；底模仍是旧美术，成年版底模待重绘。
- 衣装五维/风格/气机是占位；审美/场合/气机系数按 v2 公式实现，但「回落」「送礼」等未做。
- 天气/满月只是数据开关（满月=每 15 日第 8 日，占位），没有视觉特效（夜间/雨天只有色调叠加）。
- 野狐只有「看见→追→碰到→钩子」，无先手判定（偷袭/被偷袭），视野是圆形不是扇形。
- 已用无头 Chrome（swiftshader）验证；未在手机/触屏上测。

---

## 迭代 2：剧情数据 / 战斗 UI / 碰撞

**运行**（静态服务器根目录需能同时访问 `map/` 与 `data/story/`，即仓库根目录）：
`cd <repo> && python3 -m http.server 8000` → `http://localhost:8000/map/index.html`

### 剧情数据（`src/story.js` 适配层）
- 启动时尝试读取 `../data/story/{npcs,chapter1_nodes,chapter1_dialogue}.json`（番番 `feat/story-ch1`，**不拷贝进本分支**）；任一缺失或解析失败 → 自动降级到 `map/data/fallback/` 与 `map/data/npcs.json`，状态栏显示「剧情:story / fallback」。降级模式下浏览器控制台会有 `../data/story/*` 的 404（预期，不是 bug）。
- NPC id 与 `data/config/affinity.json` 一致（shen_qingwu / su_xiaohe / ye_guichen / liu_zhanglao / wen_xingzhi / zhao_yan）。story 的地点 id（如 `houshan_shijie`）经 `LOCMAP` 映射为地图 id；`when`（storyBetween/storyAfter/everyNDays/affinity）转换为 schedule.js 的条件。
- 节点引擎：按 `chapter1_nodes.json` 顺序，走到节点地点的入口格触发；1-1 夜里走上 (30,8)；1-2 第 2 日早晨长老院。支持 choices/after/effects、`variants`（1-7 fail/success）、`companionLines`（1-8）。未知说话人 id 使用降级头像/名字；`lin_wan`/旁白使用分层衣橱立绘。
- 1-1 结束后触发教学战（偷袭，山道野狐，`monsters.json: firstBattleAmbush`）。

### 战斗（只做 UI/场景；规则全在小胡桃的 `src/battle-core.js`，未修改）
- `src/battle-ui.js`：DOM 浮层，敌我卡片（气血/灵气条、状态）、技能按钮（含灵气消耗/冷却/五行）、战报、结算；快捷键 1–9 / F 逃跑 / 空格继续。
- 先手：由接触方向决定——从怪物正面接触 = 玩家先手，从侧面/背后 = 被偷袭（`ambushed`），玩家主动撞上背对的怪 = 偷袭成功（`ambush`）。逃跑成功后怪物 3 秒内不追。
- 战败：黑屏 → 外门居所 (30,34) 醒来，灵石 −10%、心境 −5，时间推进到下一时段；气血恢复比例按时段结算。
- 怪物击败后该时段不再出现，下一夜重生。
- 邀请同行：F 键（好感 ≥120 即 ≥2 心且可攻略者），同伴加入战斗（`data/loadout.json`）。

### 碰撞
NPC 与玩家、NPC 与 NPC 之间有简单的占位避让（等待 → 重新寻路 → 6 秒后穿过）。不是完整的群体寻路。

### 测试
- `node tools/test_schedule.mjs`（10 项）、`node tools/test_battle.mjs`（小胡桃，16 项）
- `node tools/test_ui.mjs [URL] [前缀]`：无头 Chrome 端到端（剧情触发 → 教学战胜利/克制、逃跑、战败醒来、怪物重生、同伴参战、NPC 不穿人、温行之后墙路线、1-2 选项、控制台错误）。story 模式与降级模式均通过。截图见 `screens/10_*`–`22_*`。

### 已知限制
- 离屏节点（1-6 青石镇、1-8 剑冢）无地图实体，自动完成为占位，剧情只能通过调试下拉「播放节点」查看。
- 1-9 Boss 在藏书阁二楼格触发，未强制要求夜间/第 6 日后；Boss 战的战前对白按 story 文本播放。
- 教学战理论上可败（败则按战败流程）。
- NPC 立绘是放大后的小精灵，不是正式立绘；衣橱立绘仅林晚。
- 碰撞为近似实现；极端拥堵时 NPC 会在 6 秒后穿过。

## 迭代 3：可进入的室内场景 + 地图存档（小胡桃，`feat/interiors`）

和外门图在**同一个 MapScene** 里：外门图层照旧，5 张室内图层预先建好、默认隐藏；进门只切换"当前地图"（显示哪组图层、玩家用哪张碰撞网格、相机边界）。NPC 日程、怪物、剧情节点仍在外门坐标里跑，人在室内时 NPC/野狐隐藏，同行的同伴在门外等，出门时站到门口下方。

### 地图

| id | 名称 | 尺寸 | 出生点 | 门 | 交互点（`interact` 层：id / kind） |
|---|---|---|---|---|---|
| `library_f1` | 藏书阁·一楼 | 18×13 | `from_outer` (8,11)↑，`from_f2` (15,2)↓ | 出口 (8,12) → 外门 (28,15)；楼梯 (15,1)(16,1) → 二楼 | library_desk/desk、missing_pages/bookshelf、shelf_f1、scroll_rack |
| `library_f2` | 藏书阁·二楼 | 18×12 | `from_f1` (15,2)↓ | 楼梯 (15,1)(16,1) → 一楼（二楼没有对外的门） | sealed_case/sealed（禁书柜）、reading_table、shelf_f2、railing |
| `dorm` | 外门居所·林晚的房间 | 14×11 | `from_outer` (6,9)↑，`bed` (2,2) | 出口 (6,10) → 外门 (30,34) | bed/bed（气血回满）、wardrobe/wardrobe（打开衣橱）、writing_desk、tea_table |
| `elder` | 长老院 | 16×12 | `from_outer` (8,10)↑ | 出口 (8,11) → 外门 (8,14) | elder_desk/desk、incense、painting、elder_scrolls |
| `canteen` | 膳堂 | 18×12 | `from_outer` (8,10)↑ | 出口 (8,11) → 外门 (10,34) | food_counter/food（气血 +30%）、notice、dining_table |

文件：`assets/tiles/interiors/<id>.json`（Tiled，图层 `ground`、`objects`（碰撞：tileset 里带 `collides` 的 gid）、对象层 `spawns`（id/facing）、`doors`（矩形；`to`=地图 id 或 `outer`，`spawn` 或 `toX/toY/facing`）、`interact`（点；id/kind/text））。tileset `assets/tiles/interior.png`（32 格 × 32px，程序绘制，配色沿用外门）。改图改 `tools/gen_interiors.py` 里的 ASCII 布局后 `python3 tools/gen_interiors.py`（脚本自带可达性自检）；**不会改 waimen.json / tileset.png**。

交互：E 查看，弹一句文字（复用现有对话框）；同时发 `yxwd:interact {map,id,kind}` 事件并设 `flags.seen_<map>_<id>`，剧情/UI 以后可以按 id 接。

### 外门入口（`data/interiors.json` 的 `entrances`）

| 建筑 | 门口格 door | 门内一格 threshold | 进入后 |
|---|---|---|---|
| 藏书阁 | (28,15) | (28,14) | library_f1 (8,11) |
| 外门居所 | (30,34) | (30,33) | dorm (6,9) |
| 长老院 | (8,14) | (8,13) | elder (8,10) |
| 膳堂 | (10,34) | (10,33) | canteen (8,10) |

进门规则：站在 threshold 向上走顶到屋檐，或站在 door 向上被人挡住（夜里温行之站在藏书阁 (28,14) 时）；点击建筑本体会自动走到门口进门。**只踩上 threshold 不会进门**，所以居所门内那一排（受害者房 (28,33)/(29,33)/(32,33)、屋顶梯子 (31,33)）和藏书阁二楼锁门 (28,14) 的旧触发都还在。出门：踩到室内的出口格，回到外门的 door 格、面朝下。切图后要先松开方向键才能继续走（防止按住键又走回去）。剧情节点的触发格都在门口（半径 1），进门前就会先触发。

### 存档

- `localStorage['yxwd.save.v1']`，纯逻辑在 `src/save.js`（`makeSave / parseSave / validateSave / applySave / readSave / writeSave / clearSave`）。
- **每次切图自动存档**；启动时有存档就读档（位置、朝向、状态）。坏档/旧版本号会被忽略（控制台 warn），地图 id 未知、坐标越界或站在墙里会回落到外门出生点。
- 格式：
```json
{ "v": 1, "savedAt": 1764800000000, "map": "dorm", "pos": { "x": 6, "y": 9 }, "facing": "up", "day": 3, "period": "night",
  "state": { "t": 4020, "weather": "sunny", "flags": {}, "affection": {}, "gainedToday": {}, "talkedDay": {}, "realm": "...", "xp": 0,
             "lingshi": 100, "xinjing": 50, "hpPct": 1, "items": [], "followers": [], "battles": 0, "nodesDone": [] } }
```
  日和时段都由 `state.t` 决定，`day/period` 只是方便看。穿搭仍在 `localStorage['yxwd.outfit']`（衣橱原有）。
- URL 参数：`?newgame=1` 清档开新局，`?nosave=1` 不读也不写档。调试：`__yx.save() / readSave() / loadSave() / clearSave() / mapId() / enter('dorm')`。

### 测试
- `node tools/test_save.mjs`（22 项）、`node tools/test_interiors.mjs`（57 项，门/出生点/交互点/入口与外门一致/可达性/进门规则）；`npm test` 跑全部 node 测试。
- `node tools/test_interiors_ui.mjs [URL] [截图目录]`：无头 Chrome 走一遍 4 个入口、楼梯、出门、交互、刷新读档、点击进门、`?nosave/?newgame`，检查控制台无错误。截图见 `screens/interiors/`。

### 已知限制
- 室内暂时不放 NPC（刘长老在长老院、温行之夜里在二楼都还是外门门口的位置）；以后可以按 NPC 的 `locId` 把人放进对应室内图。
- 1-9 首领战、二楼锁门等剧情仍在外门门口格触发，没有搬进二楼。
- 战败醒来仍在外门居所门口 (30,34)，不是房间里的床上。

## 缓存版本号（改了 map 下的代码 / 资源后必须做）
手机浏览器会缓存脚本和图片，更新后可能新旧文件混用。所有 script / import / 资源请求都带 `?v=<版本>`：

```bash
python3 map/tools/stamp_version.py          # 重新计算版本号并写入 map/index.html、map/src/*.js 的 import、根 index.html 的入口链接
python3 map/tools/stamp_version.py --check  # 只检查是否最新
```
版本号是 map/src、map/assets、map/data、map/vendor、mobile.css、根 data/ 的内容哈希。新增 fetch / 加载资源时请用 `src/ver.js` 的 `V(url)` 包一层。

## 林晚小人合成与兜底
林晚的小人/半身像在 `src/appearance.js` 里用纯 JS 像素运算合成（不依赖 canvas 的多层 drawImage / multiply），合成后自检；自检不过的设备改用预烘焙的默认小人（`assets/chibi/fallback/`，由 `tools/bake_fallback.mjs` 生成，改默认发型或底模后要重烘焙）。回归测试：`node tools/test_mobile_chibi.mjs`。
