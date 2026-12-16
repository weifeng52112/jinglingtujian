# -*- coding: utf-8 -*-
"""根据 data/pokemon-full.json 生成 1025 个详情页、站点地图与 robots.txt。

用法：
    python3 tools/gen_pages.py                      # 生成相对路径页面
    python3 tools/gen_pages.py --base https://用户名.github.io/pokemon-dex
"""
import json, os, argparse, html

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data', 'pokemon-full.json')


def esc(s):
    return html.escape(str(s), quote=True)


def page_name(pid):
    return '%04d.html' % pid


TEMPLATE = """<!DOCTYPE html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#f4f5f7">
<link rel="icon" href="../assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="../css/style.css">
{canonical}
<meta property="og:type" content="article">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:site_name" content="宝可梦图鉴">
{ogimage}
<script type="application/ld+json">{ld}</script>
</head>
<body data-base="..">
<a class="skip" href="#main">跳到主要内容</a>

<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="../index.html?reset=1" aria-label="宝可梦图鉴首页">
      <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <circle cx="16" cy="16" r="14" fill="#fff" stroke="#16181d" stroke-width="2"></circle>
        <path d="M2 16h28" stroke="#16181d" stroke-width="2"></path>
        <circle cx="16" cy="16" r="5" fill="#fff" stroke="#16181d" stroke-width="2"></circle>
        <path d="M2 16a14 14 0 0 1 28 0z" fill="#d94b3a" opacity=".9"></path>
      </svg>
      <span>宝可梦图鉴</span>
    </a>

    <nav class="nav-links" aria-label="主导航">
      <a href="../index.html">首页</a>
      <a class="on" href="../dex.html">全国图鉴</a>
      <a href="../ai.html">AI 问答</a>
      <a href="../team.html">我的队伍</a>
    </nav>

    <div class="search" role="search">
      <label class="sr-only" for="q">搜索宝可梦</label>
      <input id="q" type="search" placeholder="搜索名称、编号或英文名" autocomplete="off" aria-describedby="searchHint">
      <span class="hint" id="searchHint">按 / 聚焦</span>
    </div>

    <div class="header-actions">
      <button class="icon-btn" id="favBtn" type="button" aria-label="查看收藏">
        <span aria-hidden="true">☆</span><span class="txt">收藏</span>
        <span class="badge" id="favCount" hidden>0</span>
      </button>
      <button class="icon-btn" id="compareBtn" type="button">
        <span aria-hidden="true">⇄</span><span class="txt">对比</span>
        <span class="badge" id="cmpCount" hidden>0</span>
      </button>
      <button class="icon-btn" id="themeBtn" type="button" aria-label="切换到深色模式">☾</button>
    </div>
  </div>
</header>

<main id="main" class="wrap detail">
  <nav class="crumbs" aria-label="面包屑">
    <a href="../dex.html">全国图鉴</a> <span aria-hidden="true">/</span> <span>{num} {name}</span>
  </nav>

  <article>
    <section class="hero" id="hero" aria-label="{name}基础信息"></section>
    <section class="panels">
      <div class="panel" id="statsPanel" aria-label="种族值"></div>
      <div class="panel" id="infoPanel" aria-label="特性与进化链"></div>
    </section>
    <nav class="pager" id="pager" aria-label="相邻宝可梦" hidden>
      {prev}{next}
    </nav>
  </article>
</main>

<footer class="site-footer">
  <span>数据来源：PokeAPI（pokeapi.co）· 精灵图：PokeAPI/sprites</span>
  <span>宝可梦版权归任天堂、Game Freak、The Pokémon Company 所有，本站仅用于课程学习。</span>
</footer>

<script type="application/json" id="pk-data">{json}</script>
<script src="../js/common.js" defer></script>
<script src="../js/detail.js" defer></script>
<script>
  document.addEventListener('DOMContentLoaded', function () {{
    var q = document.getElementById('q');
    if (q) q.addEventListener('keydown', function (e) {{
      if (e.key === 'Enter' && q.value.trim()) {{
        location.href = '../index.html?q=' + encodeURIComponent(q.value.trim());
      }}
    }});
    var fav = document.getElementById('favBtn');
    if (fav) fav.addEventListener('click', function () {{ location.href = '../index.html?fav=1'; }});
  }});
</script>
</body>
</html>
"""

PAGE_LINK = ('<a id="{id}" data-id="{pid}" href="{href}">{arrow} #{num} {name}</a>')

DESC = ('{name}是{types}属性的{genus}，身高 {h} m，体重 {w} kg，种族值总和 {total}。'
        '查看{name}的特性、六项种族值分布、进化链与闪光形态。')


def build(records, base):
    by_id = {r['id']: r for r in records}
    out_dir = os.path.join(ROOT, 'p')
    os.makedirs(out_dir, exist_ok=True)

    for r in records:
        pid = r['id']
        num = '%04d' % pid
        title = '%s %s｜属性、种族值和进化链 - 宝可梦图鉴' % (num, r['name'])
        desc = DESC.format(name=r['name'], types='／'.join(r['types']), genus=r['genus'] or '宝可梦',
                           h=r['height'], w=r['weight'], total=r['total'])
        canonical = '<link rel="canonical" href="%s/p/%s">' % (base, page_name(pid)) if base else ''
        ogimage = ('<meta property="og:image" content="%s/assets/sprites/%d.png">' % (base, pid)) if base else ''
        ld = json.dumps({
            '@context': 'https://schema.org',
            '@type': 'Thing',
            'name': r['name'],
            'alternateName': r['en'],
            'description': desc,
        }, ensure_ascii=False)
        ld = ld.replace('<', '\\u003c')

        prev_html = next_html = ''
        if pid - 1 in by_id:
            p = by_id[pid - 1]
            prev_html = PAGE_LINK.format(id='prevLink', pid=p['id'], arrow='← ', num='%04d' % p['id'],
                                         name=esc(p['name']), href=page_name(p['id']))
        if pid + 1 in by_id:
            n = by_id[pid + 1]
            next_html = PAGE_LINK.format(id='nextLink', pid=n['id'], arrow='', num='%04d' % n['id'],
                                         name=esc(n['name']), href=page_name(n['id']))
            next_html = next_html.replace('</a>', ' →</a>')

        body = TEMPLATE.format(title=esc(title), desc=esc(desc), canonical=canonical, ogimage=ogimage, ld=ld,
                               num=num, name=esc(r['name']), prev=prev_html, next=next_html,
                               json=json.dumps(r, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c'))
        with open(os.path.join(out_dir, page_name(pid)), 'w', encoding='utf-8') as f:
            f.write(body)

    if base:
        urls = ['%s/index.html' % base, '%s/dex.html' % base, '%s/ai.html' % base, '%s/team.html' % base] + ['%s/p/%s' % (base, page_name(r['id'])) for r in records]
        sm = ['<?xml version="1.0" encoding="UTF-8"?>',
              '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
        for u in urls:
            sm.append('  <url><loc>%s</loc><changefreq>monthly</changefreq><priority>%s</priority></url>'
                      % (esc(u), '0.9' if u.endswith('index.html') else '0.7'))
        sm.append('</urlset>')
        with open(os.path.join(ROOT, 'sitemap.xml'), 'w', encoding='utf-8') as f:
            f.write('\n'.join(sm))
        with open(os.path.join(ROOT, 'robots.txt'), 'w', encoding='utf-8') as f:
            f.write('User-agent: *\nAllow: /\n\nSitemap: %s/sitemap.xml\n' % base)
    print('生成详情页 %d 个%s' % (len(records), '，并写入 sitemap.xml / robots.txt' if base else ''))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default='', help='站点根地址，如 https://name.github.io/pokemon-dex')
    args = ap.parse_args()
    with open(DATA, encoding='utf-8') as f:
        records = json.load(f)
    build(records, args.base.rstrip('/'))
