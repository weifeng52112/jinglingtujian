/* 图鉴列表页 */
(function () {
  'use strict';

  var TYPES = [
    ['normal', '一般'], ['fighting', '格斗'], ['flying', '飞行'], ['poison', '毒'],
    ['ground', '地面'], ['rock', '岩石'], ['bug', '虫'], ['ghost', '幽灵'],
    ['steel', '钢'], ['fire', '火'], ['water', '水'], ['grass', '草'],
    ['electric', '电'], ['psychic', '超能力'], ['ice', '冰'], ['dragon', '龙'],
    ['dark', '恶'], ['fairy', '妖精']
  ];
  var PAGE = 60;

  var state = { gen: 'all', types: [], stat: 'all', legend: false, fav: false, shiny: false, q: '', ability: '' };
  var all = [];
  var filtered = [];
  var shown = 0;
  var observer = null;
  var searchTimer = null;
  var abilityTimer = null;
  var abilityData = null;   // 特性名 -> { normal:[id], hidden:[id] }
  var abilityIds = {};      // 当前特性筛选命中的宝可梦：id -> [{name, hidden}]
  var emptyStrong = document.getElementById('emptyStrong');
  var emptyTip = document.getElementById('emptyTip');

  var grid = document.getElementById('grid');
  var countEl = document.getElementById('count');
  var loadedEl = document.getElementById('loadedHint');
  var loadMore = document.getElementById('loadMore');
  var emptyEl = document.getElementById('empty');
  var favBtn = document.getElementById('favBtn');

  /* ---------- 状态持久化 ---------- */
  function saveState() {
    try {
      sessionStorage.setItem('pdx:state', JSON.stringify(state));
      sessionStorage.setItem('pdx:scroll', String(window.scrollY));
    } catch (e) {}
  }

  function restoreState() {
    try {
      var raw = sessionStorage.getItem('pdx:state');
      if (raw) {
        var saved = JSON.parse(raw);
        Object.keys(state).forEach(function (k) {
          if (saved[k] !== undefined) state[k] = saved[k];
        });
      }
    } catch (e) {}
  }

  /* ---------- 筛选 ---------- */
  function statMatch(p) {
    switch (state.stat) {
      case 'lt300': return p.total < 300;
      case '300': return p.total >= 300 && p.total < 400;
      case '400': return p.total >= 400 && p.total < 500;
      case 'gte500': return p.total >= 500;
      default: return true;
    }
  }

  function queryMatch(p) {
    if (!state.q) return true;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().indexOf(q) > -1 ||
      p.en.toLowerCase().indexOf(q) > -1 ||
      String(p.id).indexOf(q) > -1 ||
      ('000' + p.id).slice(-3).indexOf(q) > -1;
  }

  /* 特性筛选：输入完整名或部分字都能匹配，只要宝可梦的普通或隐藏特性之一命中 */
  function computeAbilityIndex() {
    abilityIds = {};
    var term = String(state.ability || '').trim().toLowerCase();
    if (!term || !abilityData) return;
    var found = false;
    Object.keys(abilityData).forEach(function (name) {
      if (name.toLowerCase().indexOf(term) === -1) return;
      found = true;
      var entry = abilityData[name];
      (entry.normal || []).forEach(function (id) {
        (abilityIds[id] = abilityIds[id] || []).push({ name: name, hidden: false });
      });
      (entry.hidden || []).forEach(function (id) {
        (abilityIds[id] = abilityIds[id] || []).push({ name: name, hidden: true });
      });
    });
    abilityIds.__termFound = found;
  }

  function match(p) {
    if (state.gen !== 'all' && String(p.gen) !== state.gen) return false;
    if (state.ability && !abilityIds[p.id]) return false;
    if (state.types.length && !state.types.every(function (t) { return p.typeKeys.indexOf(t) > -1; })) return false;
    if (!statMatch(p)) return false;
    if (state.legend && !p.legend && !p.myth) return false;
    if (state.fav && !PDX.store.isFav(p.id)) return false;
    if (!queryMatch(p)) return false;
    return true;
  }

  function apply() {
    computeAbilityIndex();
    filtered = all.filter(match);
    shown = 0;
    grid.innerHTML = '';
    emptyEl.hidden = filtered.length > 0;
    if (!filtered.length && abilityIds.__termFound === false) {
      emptyStrong.textContent = '没有找到包含“' + state.ability.trim() + '”的特性';
      emptyTip.textContent = '检查一下有没有打错字，或者输入部分名字试试，比如“威吓”“茂盛”。';
    } else if (!filtered.length && state.ability) {
      emptyStrong.textContent = '没有符合条件的宝可梦';
      emptyTip.textContent = '拥有该特性的宝可梦被其他筛选条件排除了，换个世代或属性试试。';
    } else {
      emptyStrong.textContent = '没有符合条件的宝可梦';
      emptyTip.textContent = '试试减少筛选条件，或者换个关键词。';
    }
    countEl.textContent = '共 ' + filtered.length + ' 条结果' +
      (state.q ? '（关键词：' + state.q + '）' : '') +
      (state.ability ? '（特性：' + state.ability + '）' : '');
    if (loadMore) loadMore.hidden = true;
    if (!filtered.length) {
      loadedEl.textContent = '';
      return;
    }
    renderChunk();
  }

  /* ---------- 渲染 ---------- */
  function cardHTML(p) {
    var shiny = state.shiny;
    return '<article class="card" data-id="' + p.id + '" data-legend="' + p.legend + '" data-myth="' + p.myth + '">' +
      '<label class="cmp"><input type="checkbox" data-cmp="' + p.id + '"' +
      (PDX.store.isCmp(p.id) ? ' checked' : '') + '><span class="sr-only">把' + PDX.esc(p.name) + '加入对比</span></label>' +
      '<a class="card-link" href="p/' + ('000' + p.id).slice(-4) + '.html">' +
      '<div class="sprite-wrap"><img width="96" height="96" loading="lazy" src="' + PDX.sprite(p.id, shiny) +
      '" alt="' + PDX.esc(p.name) + (shiny ? ' 闪光形态' : '') + ' 的精灵图"></div>' +
      '<span class="num">#' + ('000' + p.id).slice(-3) + '</span>' +
      '<h2 class="name">' + PDX.esc(p.name) + '</h2>' +
      '<div class="types">' + p.types.map(function (t, i) {
        return '<span class="type t-' + p.typeKeys[i] + '">' + t + '</span>';
      }).join('') + '</div>' +
      abilityTag(p) +
      '</a>' +
      '<button class="fav" type="button" data-fav="' + p.id + '" aria-pressed="' + PDX.store.isFav(p.id) +
      '" aria-label="收藏' + PDX.esc(p.name) + '" title="收藏">' +
      (PDX.store.isFav(p.id) ? '★' : '☆') + '</button>' +
      '</article>';
  }

  function abilityTag(p) {
    if (!state.ability || !abilityIds[p.id]) return '';
    var list = abilityIds[p.id].slice(0, 2).map(function (a) {
      return PDX.esc(a.name) + (a.hidden ? '<i>隐藏</i>' : '');
    }).join(' / ');
    return '<div class="card-ability" title="匹配到的特性">特性：' + list + '</div>';
  }

  function bindImages(scope) {
    scope.querySelectorAll('img').forEach(function (img) {
      if (img.complete && img.naturalWidth) img.classList.add('loaded');
      else img.addEventListener('load', function () { img.classList.add('loaded'); }, { once: true });
      img.addEventListener('error', function () {
        img.alt = img.alt + '（图片加载失败）';
        img.classList.add('loaded');
      }, { once: true });
    });
  }

  function renderChunk() {
    var frag = document.createElement('div');
    frag.innerHTML = filtered.slice(shown, shown + PAGE).map(cardHTML).join('');
    var nodes = Array.prototype.slice.call(frag.children);
    nodes.forEach(function (n) { grid.appendChild(n); });
    bindImages(grid);
    shown += nodes.length;
    grid.setAttribute('aria-busy', 'false');
    loadedEl.textContent = '已显示 ' + shown + ' / ' + filtered.length;
    loadMore.hidden = shown >= filtered.length;
  }

  function renderSkeleton() {
    var html = '';
    for (var i = 0; i < 12; i++) {
      html += '<div class="skeleton" aria-hidden="true"><div class="sk img"></div>' +
        '<div class="sk line short"></div><div class="sk line"></div></div>';
    }
    grid.innerHTML = html;
  }

  function syncShiny() {
    grid.querySelectorAll('.card').forEach(function (card) {
      var img = card.querySelector('img');
      var id = card.getAttribute('data-id');
      img.src = PDX.sprite(id, state.shiny);
      img.alt = img.alt.replace(/ 闪光形态/, '') + (state.shiny ? ' 闪光形态' : '');
    });
  }

  /* ---------- 控件 ---------- */
  function buildTypeChips() {
    var box = document.getElementById('typeChips');
    box.innerHTML = TYPES.map(function (t) {
      return '<button class="chip" type="button" data-type="' + t[0] + '" aria-pressed="false">' + t[1] + '</button>';
    }).join('');
    box.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-type]');
      if (!btn) return;
      var key = btn.getAttribute('data-type');
      var idx = state.types.indexOf(key);
      if (idx > -1) {
        state.types.splice(idx, 1);
        btn.setAttribute('aria-pressed', 'false');
        btn.classList.remove('t-' + key);
      } else {
        state.types.push(key);
        btn.setAttribute('aria-pressed', 'true');
        btn.classList.add('t-' + key);
      }
      saveState();
      apply();
    });
  }

  function syncControls() {
    document.getElementById('genSel').value = state.gen;
    document.querySelectorAll('#typeChips button').forEach(function (b) {
      var on = state.types.indexOf(b.getAttribute('data-type')) > -1;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('t-' + b.getAttribute('data-type'), on);
    });
    document.querySelectorAll('#statSeg button').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-stat') === state.stat ? 'true' : 'false');
    });
    document.getElementById('legendOnly').checked = state.legend;
    document.getElementById('favOnly').checked = state.fav;
    document.getElementById('shinyOnly').checked = state.shiny;
    favBtn.setAttribute('aria-pressed', state.fav ? 'true' : 'false');
    document.getElementById('q').value = state.q;
    var ab = document.getElementById('abilityInput');
    if (ab) ab.value = state.ability || '';
    var abClear = document.getElementById('abilityClear');
    if (abClear) abClear.hidden = !state.ability;
  }

  function bindControls() {
    document.getElementById('genSel').addEventListener('change', function (e) {
      state.gen = e.target.value;
      saveState();
      apply();
    });

    document.getElementById('statSeg').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-stat]');
      if (!btn) return;
      state.stat = btn.getAttribute('data-stat');
      document.querySelectorAll('#statSeg button').forEach(function (b) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      saveState();
      apply();
    });

    ['legendOnly', 'favOnly', 'shinyOnly'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function (e) {
        if (id === 'legendOnly') state.legend = e.target.checked;
        if (id === 'favOnly') { state.fav = e.target.checked; favBtn.setAttribute('aria-pressed', state.fav ? 'true' : 'false'); }
        if (id === 'shinyOnly') { state.shiny = e.target.checked; syncShiny(); }
        saveState();
        if (id !== 'shinyOnly') apply();
      });
    });

    favBtn.addEventListener('click', function () {
      state.fav = !state.fav;
      document.getElementById('favOnly').checked = state.fav;
      favBtn.setAttribute('aria-pressed', state.fav ? 'true' : 'false');
      saveState();
      apply();
      if (state.fav) window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    var abilityInput = document.getElementById('abilityInput');
    var abilityClear = document.getElementById('abilityClear');
    if (abilityInput) {
      abilityInput.addEventListener('input', function () {
        clearTimeout(abilityTimer);
        abilityTimer = setTimeout(function () {
          state.ability = abilityInput.value.trim();
          abilityClear.hidden = !state.ability;
          saveState();
          apply();
        }, 180);
      });
      abilityClear.addEventListener('click', function () {
        abilityInput.value = '';
        state.ability = '';
        abilityClear.hidden = true;
        saveState();
        apply();
        abilityInput.focus();
      });
    }

    document.getElementById('resetBtn').addEventListener('click', function () {
      state = { gen: 'all', types: [], stat: 'all', legend: false, fav: false, shiny: false, q: '', ability: '' };
      if (abilityInput) { abilityInput.value = ''; abilityClear.hidden = true; }
      saveState();
      syncControls();
      apply();
    });

    var toggle = document.getElementById('filterToggle');
    var filters = document.getElementById('filters');
    toggle.addEventListener('click', function () {
      var open = filters.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.getElementById('sheetDone').addEventListener('click', function () {
      filters.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && filters.classList.contains('open')) {
        filters.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });

    loadMore.addEventListener('click', renderChunk);

    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting && shown < filtered.length) renderChunk();
        });
      }, { rootMargin: '320px' });
      observer.observe(loadMore);
    }

    /* 卡片交互：收藏、对比、跳转前保存状态 */
    grid.addEventListener('click', function (e) {
      var fav = e.target.closest('[data-fav]');
      if (fav) {
        e.preventDefault();
        var id = Number(fav.getAttribute('data-fav'));
        var added = PDX.store.toggleFav(id);
        fav.setAttribute('aria-pressed', added ? 'true' : 'false');
        fav.textContent = added ? '★' : '☆';
        PDX.toast(added ? '已加入收藏' : '已取消收藏');
        if (state.fav) apply();
        return;
      }
      if (e.target.closest('a.card-link')) saveState();
      if (e.target.closest('.cmp')) saveState();
    });

    grid.addEventListener('change', function (e) {
      var box = e.target.closest('input[data-cmp]');
      if (!box) return;
      var id = Number(box.getAttribute('data-cmp'));
      var result = PDX.store.toggleCmp(id);
      if (!result.ok) {
        box.checked = false;
        PDX.toast('最多同时对比 4 只宝可梦');
      } else {
        PDX.toast(result.added ? '已加入对比' : '已移出对比');
      }
    });

    document.addEventListener('favchange', function () {
      grid.querySelectorAll('[data-fav]').forEach(function (b) {
        var on = PDX.store.isFav(Number(b.getAttribute('data-fav')));
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.textContent = on ? '★' : '☆';
      });
    });
    document.addEventListener('cmpchange', function () {
      grid.querySelectorAll('input[data-cmp]').forEach(function (b) {
        b.checked = PDX.store.isCmp(Number(b.getAttribute('data-cmp')));
      });
    });

    /* 搜索 */
    var q = document.getElementById('q');
    var suggest = document.getElementById('suggest');
    var sugItems = [];
    var active = -1;

    q.addEventListener('input', function () {
      state.q = q.value.trim();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        apply();
        renderSuggest();
      }, 180);
      if (!state.q) hideSuggest();
    });

    function renderSuggest() {
      var term = q.value.trim().toLowerCase();
      if (!term) return hideSuggest();
      sugItems = all.filter(function (p) {
        return p.name.toLowerCase().indexOf(term) > -1 ||
          p.en.toLowerCase().indexOf(term) > -1 ||
          String(p.id) === term || ('000' + p.id).slice(-3) === term;
      }).slice(0, 8);
      active = -1;
      if (!sugItems.length) return hideSuggest();
      suggest.innerHTML = sugItems.map(function (p, i) {
        return '<li role="option" id="sg' + i + '" data-i="' + i + '" aria-selected="false">' +
          '<img src="' + PDX.sprite(p.id) + '" width="28" height="28" alt="" loading="lazy">' +
          '<span>' + PDX.esc(p.name) + '</span>' +
          '<span class="s-id">#' + ('000' + p.id).slice(-3) + '</span>' +
          '<span class="s-id" style="margin-left:auto">' + p.types.join('·') + '</span></li>';
      }).join('');
      suggest.hidden = false;
      q.setAttribute('aria-expanded', 'true');
    }

    function hideSuggest() {
      suggest.hidden = true;
      q.setAttribute('aria-expanded', 'false');
      active = -1;
    }

    function go(p) {
      saveState();
      location.href = 'p/' + ('000' + p.id).slice(-4) + '.html';
    }

    suggest.addEventListener('click', function (e) {
      var li = e.target.closest('li[data-i]');
      if (li) go(sugItems[Number(li.getAttribute('data-i'))]);
    });

    q.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (suggest.hidden) return;
        e.preventDefault();
        active = e.key === 'ArrowDown'
          ? Math.min(active + 1, sugItems.length - 1)
          : Math.max(active - 1, 0);
        Array.prototype.forEach.call(suggest.children, function (li, i) {
          li.setAttribute('aria-selected', i === active ? 'true' : 'false');
        });
        q.setAttribute('aria-activedescendant', 'sg' + active);
      } else if (e.key === 'Enter') {
        if (active > -1 && sugItems[active]) { e.preventDefault(); go(sugItems[active]); }
        else if (sugItems.length) { e.preventDefault(); go(sugItems[0]); }
      } else if (e.key === 'Escape') {
        hideSuggest();
      }
    });

    document.addEventListener('click', function (e) {
      if (!e.target.closest('.search')) hideSuggest();
    });
  }

  /* ---------- 启动 ---------- */
  renderSkeleton();
  restoreState();
  var params = new URLSearchParams(location.search);
  if (params.get('q')) { state.q = params.get('q').trim(); sessionStorage.removeItem('pdx:scroll'); }
  if (params.get('ability')) { state.ability = params.get('ability').trim(); sessionStorage.removeItem('pdx:scroll'); }
  if (params.get('fav') === '1') state.fav = true;
  if (params.get('reset') === '1') {
    state = { gen: 'all', types: [], stat: 'all', legend: false, fav: false, shiny: false, q: '', ability: '' };
    try { sessionStorage.removeItem('pdx:state'); sessionStorage.removeItem('pdx:scroll'); } catch (e) {}
  }
  buildTypeChips();
  syncControls();
  bindControls();

  Promise.all([
    fetch('data/index.json').then(function (r) { return r.json(); }),
    fetch('data/abilities.json').then(function (r) { return r.json(); }).catch(function () { return null; })
  ])
    .then(function (res) {
      var data = res[0];
      abilityData = res[1];
      all = data;
      window.PDX_INDEX = data;
      document.getElementById('totalHint').textContent = data.length + ' 只宝可梦';
      var dl = document.getElementById('abilityList');
      if (dl && abilityData) {
        dl.innerHTML = Object.keys(abilityData).map(function (n) {
          return '<option value="' + PDX.esc(n) + '"></option>';
        }).join('');
      }
      apply();
      var savedScroll = Number(sessionStorage.getItem('pdx:scroll') || 0);
      if (savedScroll > 0) {
        requestAnimationFrame(function () { window.scrollTo(0, savedScroll); });
        sessionStorage.removeItem('pdx:scroll');
      }
    })
    .catch(function () {
      grid.innerHTML = '<div class="empty"><strong>图鉴数据加载失败</strong>请刷新页面重试，或检查 data/index.json 是否存在。</div>';
      countEl.textContent = '';
    });
})();
