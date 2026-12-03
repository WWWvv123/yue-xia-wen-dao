#!/usr/bin/env python3
"""生成 1000 件（仅结算，不烘焙），检查每维当主维度 ≥15%。
若不足，只调部件库存比例，不改规则数值。报告写入 /workspace/nikki-std/attr_dist_report.txt
（若该目录存在；同时写入仓库 docs 旁的副本）。
"""
from __future__ import annotations
import json, os, sys, random
from collections import Counter
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
from attr import load_rules, assert_item_dims
from catalog import (
    tune_weights, apply_tuned, sample_batch, primary_rates,
    TYPE_WEIGHTS, THEME_MIX, catalog_public, CATALOG,
    dist_stats, targets_ok, DARK_RATE,
)

STD_REPORT = '/workspace/nikki-std/attr_dist_report.txt'
REPO_REPORT = os.path.join(ROOT, 'data', 'nikki', 'attr_dist_report.txt')

def hist_line(values, bins):
    counts, edges = np.histogram(values, bins=bins)
    lines = []
    for i, c in enumerate(counts):
        bar = '█' * (c * 40 // max(1, counts.max()))
        lines.append(f'  [{edges[i]:4.0f}, {edges[i+1]:4.0f})  {c:4d}  {bar}')
    return '\n'.join(lines)

def main():
    rules = load_rules()
    print('tuning…')
    weights, mix, history, items = tune_weights(target=0.15, n=1000, seed=20261203, max_rounds=24)
    apply_tuned(weights, mix, history[-1].get('dark') if history else None)
    st = dist_stats(items, rules)
    rates, cnt = st['rates'], st['counts']
    ok, reasons = targets_ok(st)
    # 硬断言：总分 ≤ 品质上限，主维领先 ≥ 2
    n_assert=0
    for i,it in enumerate(items):
        assert_item_dims(it['dims'], it.get('quality') or '普通', rules, label=f'sim[{i}] {it.get("name","")}')
        n_assert += 1
    st['assertions'] = {'n': n_assert, 'ok': True}
    print(f'assertions passed: {n_assert} items (total≤cap, primary−second≥2)')
    totals = [it['dims'] and sum(it['dims'].values()) for it in items]
    # per-dim values
    dim_vals = {d: [it['dims'][d] for it in items] for d in rules['dims']}
    tags = Counter()
    n_tags = 0
    for it in items:
        for t in it.get('tags') or []:
            tags[t] += 1
        n_tags += 1
    qi = Counter(it.get('qi') or '（空）' for it in items)
    quality = Counter(it.get('quality') for it in items)
    kinds = Counter(it.get('kind') for it in items)
    groups = Counter(it.get('group') for it in items)

    passed = all(r >= 0.15 for r in rates.values())
    start_rates = history[0]['rates']
    # weight deltas vs initial file defaults — we mutated TYPE_WEIGHTS in tune
    # history[0] used starting weights; later rounds may have changed them.
    lines = []
    lines.append('《月下问道》部件化五维分布报告')
    lines.append('规则来源：data/nikki/attr_rules.json（小胡桃权威规则，本脚本不改规则数值）')
    lines.append('抽样：1000 件（只结算不烘焙），seed=20261203')
    lines.append('')
    lines.append('一、主维度占比（门限：每维 ≥ 15%）')
    passed = ok
    lines.append(f'  结果：{"通过" if passed else "未通过"}' + (('；' + '；'.join(reasons)) if reasons else ''))
    for d in rules['dims']:
        lines.append(f'  {d}: {cnt[d]:4d} / 1000 = {rates[d]*100:5.1f}%')
    lines.append('')
    lines.append('  首轮（调整前）主维度占比：')
    for d in rules['dims']:
        lines.append(f'    {d}: {start_rates[d]*100:5.1f}%')
    if len(history) == 1 and passed:
        lines.append('  说明：默认库存类型权重 + 按拟主维度（清雅/华贵/飒爽/妩媚/素朴各 20%）主题抽样，')
        lines.append('  首轮即全部 ≥15%，无需再改库存比例。规则分值未改动。')
    else:
        lines.append(f'  说明：共调了 {len(history)-1} 轮库存类型权重与主题混合比（不改规则分值）。')
        lines.append('  最终主题混合：' + ', '.join(f'{k}={mix[k]:.3f}' for k in rules['dims']))
        lines.append('  最终类型权重：')
        for slot, tw in weights.items():
            lines.append('    ' + slot + ': ' + ', '.join(f'{a}={b:.2f}' for a,b in tw.items()))
    lines.append('')
    lines.append('一-b、修订后的分布门限（seed=20261203）')
    lines.append(f'  飒爽主维度：{st["rates"]["飒爽"]*100:.1f}%  （要求 ≥18%）')
    lines.append(f'  夜行标签：{st["tag_rates"]["夜行"]*100:.1f}%  （要求 8–15%）')
    lines.append(f'  宴会标签：{st["tag_rates"]["宴会"]*100:.1f}%  （要求 ≤25%）')
    lines.append(f'  无标签：{st["untagged"]}  （要求 0）')
    lines.append(f'  华贵=10：{st["hua10"]} / {st["n"]} = {st["hua10_rate"]*100:.1f}%  （要求 ≤6%）')
    if history:
        first=history[0]
        lines.append('  本轮调参：'+('首轮即全部达标，未改库存比例。' if len(history)==1 and ok else f'共 {len(history)} 轮（只调库存/主题混合/深色抽样，不改规则数值）。'))
    lines.append('')
    lines.append('二、总分分布（质量上限后：普通≤14，精良≤16，珍稀≤18）')
    lines.append(f'  min={min(totals)}  p50={np.median(totals):.0f}  mean={np.mean(totals):.2f}  max={max(totals)}')
    lines.append(hist_line(totals, bins=range(0, 21)))
    lines.append('  品质：' + ', '.join(f'{k}={quality[k]}' for k in ['普通','精良','珍稀']))
    lines.append('')
    lines.append('三、各维分数分布')
    for d in rules['dims']:
        vs = dim_vals[d]
        lines.append(f'  {d}: mean={np.mean(vs):.2f}  p50={np.median(vs):.0f}  min={min(vs)} max={max(vs)}')
        lines.append(hist_line(vs, bins=range(0, 12)))
    lines.append('')
    lines.append('四、场合标签分布（单件可 0–2 个；得票须 ≥ 总票 40%）')
    lines.append('  有标签件数中，各标签出现次数（一件可计两次）：')
    tagged = sum(1 for it in items if it.get('tags'))
    lines.append(f'  有至少一标签：{tagged} / 1000；无标签：{st["untagged"]}')
    for s in rules['styles']:
        lines.append(f'  {s}: {tags[s]:4d}  ({tags[s]/10:.1f}%)')
    lines.append('')
    lines.append('五、气机 / 部位')
    for k,v in qi.most_common():
        lines.append(f'  qi {k}: {v}')
    lines.append('  槽位：' + ', '.join(f'{k}={v}' for k,v in groups.most_common()))
    lines.append('  kind：' + ', '.join(f'{k}={v}' for k,v in kinds.most_common()))
    lines.append('')
    lines.append('五-b、硬断言（总分 ≤ 品质上限，主维 − 次高 ≥ 2）')
    lines.append(f'  结果：通过（{st.get("assertions",{}).get("n",0)} 件）')
    lines.append('')
    lines.append('六、方法')
    lines.append('  单件五维顺序：部件加总 clamp → 领先修正（循环至差≥2）→ 品质上限（只扣非主维）→ 不全≥5。染色不改五维。')
    lines.append('  主维度 = 五维最高者（并列时按 清雅>华贵>飒爽>妩媚>素朴 的稳定次序取先者）。')
    lines.append('')

    text = '\n'.join(lines) + '\n'
    for path in (REPO_REPORT, STD_REPORT):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        try:
            open(path, 'w', encoding='utf8').write(text)
            print('wrote', path)
        except Exception as e:
            print('skip', path, e)
    print(text)
    # optional chart
    try:
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.pyplot as plt
        fig, axes = plt.subplots(1, 3, figsize=(12, 3.6))
        axes[0].bar(list(rates.keys()), [rates[d]*100 for d in rates], color='#3E5A6A')
        axes[0].axhline(15, color='#C27575', ls='--', lw=1, label='15%')
        axes[0].set_title('primary dim %')
        axes[0].set_ylim(0, 40)
        axes[0].legend()
        axes[1].hist(totals, bins=range(0, 21), color='#A8B59A', edgecolor='#3C3D42')
        axes[1].set_title('total score')
        axes[2].bar(list(tags.keys()) or ['-'], [tags[s] for s in tags] or [0], color='#C27575')
        axes[2].set_title('style tags (counts)')
        fig.tight_layout()
        for folder in ('/workspace/nikki-std', os.path.join(ROOT, 'data', 'nikki')):
            if os.path.isdir(folder):
                fig.savefig(os.path.join(folder, 'attr_dist_chart.png'), dpi=120)
                print('chart', folder)
        plt.close()
    except Exception as e:
        print('no chart', e)
    return 0 if passed else 2

if __name__ == '__main__':
    sys.exit(main())
