// 缓存版本号：map/index.html 里的 window.__V（由 tools/stamp_version.py 按文件内容生成）。
// 所有脚本 import、资源、JSON 请求都带 ?v=<版本>，更新后手机浏览器不会把旧文件和新文件混在一起用。
export const V = (u) => { const v = window.__V; return v ? u + (u.includes('?') ? '&' : '?') + 'v=' + v : u; };
