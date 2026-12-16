/* 宝可梦详情页 */
(function () {
  'use strict';

  var COLORS = {
    normal: '#9aa0a6', fighting: '#c0392b', flying: '#6aa8e8', poison: '#8e44ad',
    ground: '#b08d3f', rock: '#a8934b', bug: '#7f9b1e', ghost: '#6c5a8e',
    steel: '#7f8c9b', fire: '#e25241', water: '#3a7fd5', grass: '#46a05a',
    electric: '#e0a72e', psychic: '#d9568a', ice: '#58bfd8', dragon: '#5a63d8',
    dark: '#57525f', fairy: '#d989b5'
  };
  var STAT_LABELS = ['HP', '攻击', '防御', '特攻', '特防', '速度'];

  var pk = null;
  var shiny = false;

  function page(id) { return PDX.base + 'p/' + ('000' + id).slice(-4) + '.html'; }

  function typeChips(p) {
    return p.types.map(function (t, i) {
      return '<span class="type t-' + p.typeKeys[i] + '">' + t + '</span>';
    }).join('');
  }

  /* 高清立绘优先，超时或失败回落到本地像素精灵图 */
  function loadArt(img, p) {
    var art = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' +
      (shiny ? 'shiny/' : '') + p.id + '.png';
    var local = PDX.sprite(p.id, shiny);
    var settled = false;
    img.style.imageRendering = 'auto';
    img.src = local;
    var timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      img.style.imageRendering = 'pixelated';
    }, 2600);
    var probe = new Image();
    probe.onload = function () {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.src = art;
    };
    probe.onerror = function () {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.style.imageRendering = 'pixelated';
    };
    probe.src = art;
  }

  function renderHero() {
    var hero = document.getElementById('hero');
    var primary = pk.typeKeys[0] || 'normal';
    hero.innerHTML =
      '<div class="hero-art" id="heroArt">' +
      '<img id="heroImg" width="240" height="240" alt="' + PDX.esc(pk.name) + (shiny ? ' 闪光形态' : '') + ' 的立绘">' +
      '<span class="shiny-tag" id="shinyTag">' + (shiny ? '闪光形态' : '普通形态') + '</span>' +
      '</div>' +
      '<div class="hero-info">' +
      '<span class="num">No.' + ('000' + pk.id).slice(-3) + ' · 第 ' + pk.gen + ' 世代</span>' +
      '<h1>' + PDX.esc(pk.name) + '</h1>' +
      '<div class="en">' + PDX.esc(pk.en) + (pk.genus ? ' · ' + PDX.esc(pk.genus) : '') + '</div>' +
      '<div class="types">' + typeChips(pk) + '</div>' +
      '<dl class="meta">' +
      '<div><dt>身高</dt><dd>' + pk.height + ' m</dd></div>' +
      '<div><dt>体重</dt><dd>' + pk.weight + ' kg</dd></div>' +
      '<div><dt>捕获率</dt><dd>' + pk.capture + '</dd></div>' +
      '<div><dt>种族值总和</dt><dd>' + pk.total + '</dd></div>' +
      '</dl>' +
      '<div class="actions">' +
      '<button class="btn primary" type="button" id="favToggle" aria-pressed="' + PDX.store.isFav(pk.id) + '">' +
      (PDX.store.isFav(pk.id) ? '★ 已收藏' : '☆ 收藏') + '</button>' +
      '<button class="btn" type="button" id="cmpToggle">⇄ 加入对比</button>' +
      '<button class="btn" type="button" id="shinyToggle" aria-pressed="' + shiny + '">闪光形态</button>' +
      '<button class="btn" type="button" id="teamToggle">＋ 加入队伍</button>' +
      '<a class="btn" href="' + PDX.base + 'ai.html?q=' + encodeURIComponent(pk.name + '怕什么属性') + '">✦ 问 AI</a>' +
      '</div>' +
      '</div>';
    hero.querySelector('.hero-art').style.setProperty('--type-color', COLORS[primary]);
    var art = hero.querySelector('.hero-art');
    art.style.background = 'radial-gradient(circle at 50% 40%, var(--surface-2) 0%, ' +
      COLORS[primary] + '22 100%)';
    loadArt(document.getElementById('heroImg'), pk);

    var favBtn = document.getElementById('favToggle');
    favBtn.addEventListener('click', function () {
      var added = PDX.store.toggleFav(pk.id);
      favBtn.setAttribute('aria-pressed', added ? 'true' : 'false');
      favBtn.textContent = added ? '★ 已收藏' : '☆ 收藏';
      PDX.toast(added ? '已加入收藏' : '已取消收藏');
    });

    var cmpBtn = document.getElementById('cmpToggle');
    var syncCmp = function () {
      cmpBtn.textContent = PDX.store.isCmp(pk.id) ? '✓ 已加入对比' : '⇄ 加入对比';
      cmpBtn.setAttribute('aria-pressed', PDX.store.isCmp(pk.id) ? 'true' : 'false');
    };
    syncCmp();
    cmpBtn.addEventListener('click', function () {
      var res = PDX.store.toggleCmp(pk.id);
      if (!res.ok) { PDX.toast('最多同时对比 4 只宝可梦'); return; }
      syncCmp();
      PDX.toast(res.added ? '已加入对比' : '已移出对比');
      if (res.added) PDX.openDrawer();
    });

    document.getElementById('teamToggle').addEventListener('click', function () {
      PDX.openTeamPicker(pk.id);
    });

    var shinyBtn = document.getElementById('shinyToggle');
    shinyBtn.addEventListener('click', function () {
      shiny = !shiny;
      shinyBtn.setAttribute('aria-pressed', shiny ? 'true' : 'false');
      document.getElementById('shinyTag').textContent = shiny ? '闪光形态' : '普通形态';
      document.getElementById('heroImg').alt = pk.name + (shiny ? ' 闪光形态' : '') + ' 的立绘';
      loadArt(document.getElementById('heroImg'), pk);
    });
  }

  function renderStats() {
    var panel = document.getElementById('statsPanel');
    var color = COLORS[pk.typeKeys[0]] || '#d94b3a';
    var max = 255;
    var total = 0;
    var rows = STAT_LABELS.map(function (label, i) {
      var v = pk.stats[i];
      total += v;
      return '<li><span>' + label + '</span>' +
        '<span class="bar"><i data-w="' + Math.min(100, Math.round(v / max * 100)) + '" style="background:' + color + '"></i></span>' +
        '<span class="val">' + v + '</span></li>';
    }).join('');
    panel.innerHTML = '<h2>种族值 <span>满值 255，总和 ' + pk.total + '</span></h2>' +
      '<ul class="stats">' + rows +
      '<li class="total"><span>总和</span><span class="bar"></span><span class="val">' + pk.total + '</span></li></ul>';
    requestAnimationFrame(function () {
      panel.querySelectorAll('.stats i').forEach(function (bar) {
        bar.style.width = bar.getAttribute('data-w') + '%';
      });
    });
  }

  function renderInfo() {
    var panel = document.getElementById('infoPanel');
    var abilities = pk.abilities.map(function (a) {
      return '<a class="ability" href="' + PDX.base + 'dex.html?ability=' + encodeURIComponent(a.name) + '"' +
        ' title="查看拥有“' + PDX.esc(a.name) + '”特性的宝可梦">' + PDX.esc(a.name) +
        (a.hidden ? '<small>隐藏特性</small>' : '') + '</a>';
    }).join('');

    var byId = {};
    pk.family.forEach(function (n) { byId[n.id] = n; });

    var path = [];
    var walker = byId[pk.id];
    while (walker && walker.from && byId[walker.from]) {
      walker = byId[walker.from];
      path.unshift(walker);
    }

    var kids = pk.family.filter(function (n) { return n.from === pk.id; });

    function node(n, self) {
      return '<a class="evo-node' + (self ? ' cur' : '') + '" href="' + page(n.id) + '"' +
        (self ? ' aria-current="page"' : '') + '>' +
        '<img src="' + PDX.sprite(n.id) + '" width="30" height="30" loading="lazy" alt="' + PDX.esc(n.name) + '">' +
        '<span>' + PDX.esc(n.name) + '</span></a>';
    }

    var parts = path.map(function (n) { return node(n, false); });
    if (parts.length) parts.push('<span class="evo-arrow" aria-hidden="true">→</span>');
    parts.push(node({ id: pk.id, name: pk.name }, true));
    if (kids.length) {
      parts.push('<span class="evo-arrow" aria-hidden="true">' + (kids.length > 1 ? '→' : '→') + '</span>');
      parts.push(kids.map(function (k) { return node(k, false); })
        .join('<span class="evo-or" aria-hidden="true">／</span>'));
    }

    panel.innerHTML =
      '<h2>特性</h2><div class="ability-list">' + abilities + '</div>' +
      '<h2>进化链 <span>点击可查看对应宝可梦</span></h2>' +
      (parts.length > 1
        ? '<div class="evo-flow">' + parts.join('') + '</div>'
        : '<p style="color:var(--muted);font-size:13px">这只宝可梦没有进化关系。</p>');
  }

  function renderPager() {
    var pager = document.getElementById('pager');
    var prev = document.getElementById('prevLink');
    var next = document.getElementById('nextLink');
    if (prev) prev.href = page(Number(prev.getAttribute('data-id'))) || '#';
    if (next) next.href = page(Number(next.getAttribute('data-id')));
    if (pager) pager.hidden = false;
  }

  function init() {
    var script = document.getElementById('pk-data');
    if (!script) return;
    pk = JSON.parse(script.textContent);
    document.title = ('000' + pk.id).slice(-4) + ' ' + pk.name + '｜属性、种族值、进化链 - 宝可梦图鉴';
    renderHero();
    renderStats();
    renderInfo();
    renderPager();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
