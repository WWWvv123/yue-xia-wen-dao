# 资源与许可（ASSETS）

本目录**没有任何第三方素材**，不使用任何不可再分发的素材包（如「江湖」等）。

| 资源 | 来源 | 许可 |
|---|---|---|
| `assets/tiles/tileset.png`（16 种 32×32 瓦片） | `tools/gen_assets.py` 用 Pillow 程序绘制 | 自制，随仓库一同授权（建议 CC0） |
| `assets/sprites/{linwan,shen,su,ye,liu,wen,zhao}.png`（林晚/6 位外门 NPC 的 64×80 Q版行走图，4 向×3 帧） | `tools/gen_chibi.py` + `tools/chibi_lib.py` 用 Pillow 程序绘制；参数 `data/chibi_characters.json`；规范 `docs/立绘转Q版规范.md` | **自制，CC0**；无 AI 图、无第三方素材（仅借鉴《合欢宗女修传》「立绘→Q版」的做法思路，未使用其任何素材）。取代旧 32×40 小人（旧版可 `LEGACY_SPRITES=1 python3 tools/gen_assets.py` 重生成） |
| `assets/sprites/fox.png`（野狐） | `tools/gen_assets.py` 程序绘制 | 自制，CC0 |
| `assets/portraits/bust_*.png`、`tall_*.png`、`linwan_{body,acc}.png`、`portraits/hair/*`；`assets/chibi/*`（林晚分层小人 + 8 种发型前/后发片；表情差分 `bust_{id}_{mood}.png`、`linwan_body_{mood}.png`） | 同上（`gen_chibi.py` 程序绘制；发片为灰度图，运行时染色） | **自制，CC0**；`tall_*.png` 是程序绘制的简化立绘，仅作对照，不是正式立绘 |
| `data/chibi_characters.json`、`data/hair.json` | 手写数据；颜色/配饰取自「角色设定卡 v1」（PR #7，团队自己的设定文档，非第三方素材） | 自制，CC0（统一色板 12 色同 `data/nikki/palette.json`） |
| `assets/tiles/waimen.json` | 同上脚本生成的 Tiled 1.10 格式地图 | 自制，CC0 |
| `assets/wardrobe/layers/*.png`、`items.json` | 复制自 `/workspace/nikki-std`（月下做的暖暖式分层换装小样；图层为 AI 图像编辑重画，脸/头部像素来自仓库既有 base-female） | 项目内部素材，随《月下问道》主仓库的授权，**不是 CC0** |
| `vendor/phaser.min.js` | Phaser 3.88.2（npm 包 `phaser`） | MIT |
| 字体 | 不打包，使用系统 CJK 字体 | — |

`data/config/affinity.json`、`monsters.json` 复制自小胡桃的 `/workspace/yuexia-design/data/`（字段名未改）。
