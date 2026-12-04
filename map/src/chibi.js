// Q版小人 + 对话半身像 与 Phaser/DOM 的衔接（素材由 tools/gen_chibi.py 程序绘制；规范见 docs/立绘转Q版规范.md）。
import { V } from './ver.js?v=71888d3b3f';
export const FRAME_W = 64, FRAME_H = 80;          // 行走图每帧
export const SPR_SCALE = 0.72, SPR_OY = 77 / 80;  // 缩到约 1.6 格高；脚底在帧内 y=77
export const DIRS = ['down', 'left', 'right', 'up'];

// NPC 烘焙好的图集：线性过滤（Q版是平滑矢量风，不是像素风）+ 四向动画
export function mkAnims(scene, key) {
  DIRS.forEach((d, r) => scene.anims.create({ key: `${key}-${d}`, frames: [1, 0, 2, 0].map((c) => ({ key, frame: r * 3 + c })), frameRate: 8, repeat: -1 }));
}
export function setupNpcTextures(scene, keys) {
  for (const k of keys) { scene.textures.get(k).setFilter(Phaser.Textures.FilterMode.LINEAR); mkAnims(scene, k); }
}

// 林晚：身体层 + 按发型/发色染色的后发/前发 + 常驻配饰，合成一张 192×320 图集纹理；换发型时重建并切换
export function rebuildPlayerTex(scene, player, appearance) {
  const old = player.tex;
  // 合成自检没过（appearance.ok=false）：直接用预烘焙的默认小人（preload 里作为 linwan_fb 载入），绝不显示合成残片
  if (!appearance.ok) {
    const fb = scene.textures.exists('linwan_fb') && scene.textures.get('linwan_fb').frameTotal >= 12 ? 'linwan_fb' : null;   // 12 帧 + __BASE
    const key = fb || (scene.npcFallbackKey && scene.textures.exists(scene.npcFallbackKey) ? scene.npcFallbackKey : null);
    if (key) { scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR); if (!scene.anims.exists(`${key}-down`)) mkAnims(scene, key); player.tex = key; player.sprite.anims.stop(); player.sprite.setTexture(key, DIRS.indexOf(player.dir) * 3); }
    return;
  }
  const key = 'linwan_' + (scene.texN = (scene.texN || 0) + 1);
  scene.textures.addCanvas(key, appearance.chibiSheet());
  const t = scene.textures.get(key);
  for (let i = 0; i < 12; i++) t.add(i, 0, (i % 3) * FRAME_W, Math.floor(i / 3) * FRAME_H, FRAME_W, FRAME_H);
  t.setFilter(Phaser.Textures.FilterMode.LINEAR); mkAnims(scene, key);
  player.tex = key; player.sprite.anims.stop(); player.sprite.setTexture(key, DIRS.indexOf(player.dir) * 3);
  if (old && old !== key && old.startsWith('linwan_') && old !== 'linwan_fb') { DIRS.forEach((d) => scene.anims.remove(`${old}-${d}`)); scene.textures.remove(old); }
}

// 对话半身像：说话人显示自己的脸。NPC=烘焙图；林晚=appearance 合成（随发型/发色/发梢）。
// 表情差分：设定卡的表情键（neutral/smile/annoyed…）经 data/chibi_characters.json 的 expressions 映射到渲染表情，
// NPC 取 bust_{id}_{mood}.png，林晚换身体层 linwan_body_{mood}.png。剧情行可加 "expr":"smile"（缺省=默认表情）。
export async function loadChibiChars(url = '../data/chibi_characters.json') { return fetch(V(url)).then((r) => r.json()); }
export function moodOf(chars, sprite, key) {
  const c = chars && chars.characters[sprite]; if (!c || !key) return null;
  const m = c.expressions && c.expressions[key]; return m && m !== c.face.mood ? m : null;
}
export function npcBustCss(sprite, filter, mood) {
  return `width:210px;height:210px;background-image:url(${V(`assets/portraits/bust_${sprite}${mood ? '_' + mood : ''}.png`)});background-size:contain;background-position:center bottom;background-repeat:no-repeat;filter:${filter || 'none'}`;
}
export function mountLinBust(appearance, el, mood) { el.innerHTML = ''; el.appendChild(appearance.bustCanvas(null, null, undefined, mood)); }   // 自检不过时 bustCanvas 返回预烘焙半身像
