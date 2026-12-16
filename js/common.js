/* 公共逻辑：主题、收藏、对比、提示 */
(function () {
  'use strict';

  var KEY_THEME = 'pdx:theme';
  var KEY_FAV = 'pdx:fav';
  var KEY_CMP = 'pdx:cmp';
  var KEY_TEAMS = 'pdx:teams';
  var TEAM_MAX = 6;
  var BASE = document.body.getAttribute('data-base') || './';
  if (BASE.charAt(BASE.length - 1) !== '/') BASE += '/';

  function read(key, def) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : def;
    } catch (e) {
      return def;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }

  var store = {
    fav: function () { return read(KEY_FAV, []); },
    isFav: function (id) { return store.fav().indexOf(id) > -1; },
    setFav: function (ids) {
      write(KEY_FAV, ids);
      document.dispatchEvent(new CustomEvent('favchange', { detail: ids }));
    },
    toggleFav: function (id) {
      var list = store.fav();
      var i = list.indexOf(id);
      if (i > -1) list.splice(i, 1); else list.push(id);
      store.setFav(list);
      return i === -1;
    },
    cmp: function () { return read(KEY_CMP, []); },
    isCmp: function (id) { return store.cmp().indexOf(id) > -1; },
    setCmp: function (ids) {
      write(KEY_CMP, ids);
      document.dispatchEvent(new CustomEvent('cmpchange', { detail: ids }));
    },
    toggleCmp: function (id) {
      var list = store.cmp();
      var i = list.indexOf(id);
      if (i > -1) {
        list.splice(i, 1);
        store.setCmp(list);
        return { ok: true, added: false };
      }
      if (list.length >= 4) return { ok: false, added: false };
      list.push(id);
      store.setCmp(list);
      return { ok: true, added: true };
    }
  };

  /* 主题 */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    var btn = document.getElementById('themeBtn');
    if (btn) {
      btn.setAttribute('aria-label', theme === 'dark' ? '切换到浅色模式' : '切换到深色模式');
      btn.innerHTML = theme === 'dark'
        ? '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.6"/><g stroke="currentColor" stroke-width="1.6"><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/><line x1="4.5" y1="4.5" x2="6.6" y2="6.6"/><line x1="17.4" y1="17.4" x2="19.5" y2="19.5"/><line x1="4.5" y1="19.5" x2="6.6" y2="17.4"/><line x1="17.4" y1="6.6" x2="19.5" y2="4.5"/></g></svg>'
        : '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
    }
  }

  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(KEY_THEME); } catch (e) {}
    var theme = saved || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    applyTheme(theme);
    var btn = document.getElementById('themeBtn');
    if (btn) {
      btn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem(KEY_THEME, next); } catch (e) {}
        applyTheme(next);
      });
    }
  }

  /* 轻提示 */
  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:70;' +
        'background:var(--text);color:var(--bg);padding:9px 18px;border-radius:999px;font-size:13px;' +
        'box-shadow:0 8px 24px rgba(0,0,0,.18);opacity:0;transition:opacity .2s ease;pointer-events:none';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.opacity = '0'; }, 1800);
  }

  /* 徽标 */
  function updateBadges() {
    var favBadge = document.getElementById('favCount');
    var cmpBadge = document.getElementById('cmpCount');
    if (favBadge) {
      favBadge.textContent = store.fav().length;
      favBadge.hidden = store.fav().length === 0;
    }
    if (cmpBadge) {
      cmpBadge.textContent = store.cmp().length;
      cmpBadge.hidden = store.cmp().length === 0;
    }
  }

  /* 数据索引：列表页已加载则复用，详情页首次打开对比时才拉取 */
  var indexPromise = null;
  function getIndex() {
    if (window.PDX_INDEX) return Promise.resolve(window.PDX_INDEX);
    if (!indexPromise) {
      indexPromise = fetch(BASE + 'data/index.json')
        .then(function (r) { return r.json(); })
        .then(function (data) { window.PDX_INDEX = data; return data; })
        .catch(function () { indexPromise = null; throw new Error('索引加载失败'); });
    }
    return indexPromise;
  }

  /* 对比抽屉 */
  var drawerEl = null;
  function ensureDrawer() {
    if (drawerEl) return drawerEl;
    drawerEl = document.createElement('aside');
    drawerEl.className = 'drawer';
    drawerEl.id = 'compareDrawer';
    drawerEl.hidden = true;
    drawerEl.setAttribute('aria-label', '宝可梦对比');
    drawerEl.innerHTML =
      '<div class="drawer-inner">' +
      '<div class="drawer-head"><h2>宝可梦对比 <span id="cmpTitle" style="color:var(--muted);font-size:12px;font-weight:400"></span></h2>' +
      '<button class="drawer-close" type="button" id="cmpClose">收起</button></div>' +
      '<div id="cmpBody"></div></div>';
    document.body.appendChild(drawerEl);
    drawerEl.querySelector('#cmpClose').addEventListener('click', function () { closeDrawer(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !drawerEl.hidden) closeDrawer();
    });
    return drawerEl;
  }

  function closeDrawer() {
    if (!drawerEl) return;
    drawerEl.classList.remove('open');
    setTimeout(function () { if (!drawerEl.classList.contains('open')) drawerEl.hidden = true; }, 260);
  }

  function openDrawer() {
    var el = ensureDrawer();
    el.hidden = false;
    requestAnimationFrame(function () { el.classList.add('open'); });
    renderCompare();
  }

  function renderCompare() {
    var body = document.getElementById('cmpBody');
    if (!body) return;
    var ids = store.cmp();
    var title = document.getElementById('cmpTitle');
    if (title) title.textContent = ids.length ? '已选 ' + ids.length + '/4' : '';
    if (!ids.length) {
      body.innerHTML = '<p class="cmp-empty">还没有选择宝可梦。在卡片左上角勾选，最多同时对比 4 只。</p>';
      return;
    }
    getIndex().then(function (index) {
      var map = {};
      index.forEach(function (p) { map[p.id] = p; });
      var picks = ids.map(function (id) { return map[id]; }).filter(Boolean);
      var labels = ['HP', '攻击', '防御', '特攻', '特防', '速度'];
      var rows = labels.map(function (label, i) {
        var best = Math.max.apply(null, picks.map(function (p) { return p.stats[i]; }));
        return '<tr><th scope="row">' + label + '</th>' + picks.map(function (p) {
          return '<td' + (p.stats[i] === best && picks.length > 1 ? ' style="font-weight:700"' : '') + '>' +
            p.stats[i] + '</td>';
        }).join('') + '</tr>';
      }).join('');
      var totalBest = Math.max.apply(null, picks.map(function (p) { return p.total; }));
      body.innerHTML =
        '<div style="overflow:auto"><table class="cmp-table">' +
        '<thead><tr><th scope="col">对比项</th>' + picks.map(function (p) {
          return '<th scope="col"><a href="' + BASE + 'p/' + ('000' + p.id).slice(-4) + '.html">' +
            '<img loading="lazy" src="' + BASE + 'assets/sprites/' + p.id + '.png" alt="' + p.name + '">' +
            '<div>' + p.name + '</div></a></th>';
        }).join('') + '</tr></thead><tbody>' +
        '<tr><th scope="row">属性</th>' + picks.map(function (p) {
          return '<td>' + p.types.map(function (t, i) {
            return '<span class="type t-' + p.typeKeys[i] + '">' + t + '</span>';
          }).join(' ') + '</td>';
        }).join('') + '</tr>' +
        rows +
        '<tr><th scope="row">总和</th>' + picks.map(function (p) {
          return '<td' + (p.total === totalBest && picks.length > 1 ? ' style="font-weight:700"' : '') + '>' + p.total + '</td>';
        }).join('') + '</tr>' +
        '<tr><th scope="row">身高</th>' + picks.map(function (p) { return '<td>' + p.height + ' m</td>'; }).join('') + '</tr>' +
        '<tr><th scope="row">体重</th>' + picks.map(function (p) { return '<td>' + p.weight + ' kg</td>'; }).join('') + '</tr>' +
        '</tbody></table></div>';
    }).catch(function () {
      body.innerHTML = '<p class="cmp-empty">对比数据加载失败，请检查网络后重试。</p>';
    });
  }

  document.addEventListener('cmpchange', function () {
    updateBadges();
    if (drawerEl && !drawerEl.hidden) renderCompare();
  });
  document.addEventListener('favchange', updateBadges);


  /* ---------- 个人队伍 ---------- */
  function newTeamId() { return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }

  var teams = {
    max: TEAM_MAX,
    list: function () {
      var t = read(KEY_TEAMS, []);
      if (!Array.isArray(t)) return [];
      return t.filter(function (x) { return x && x.id && Array.isArray(x.members); });
    },
    save: function (arr) {
      write(KEY_TEAMS, arr);
      document.dispatchEvent(new CustomEvent('teamchange', { detail: arr }));
    },
    get: function (id) {
      var found = teams.list().filter(function (t) { return t.id === id; })[0];
      return found || null;
    },
    create: function (name, pid) {
      var arr = teams.list();
      var t = {
        id: newTeamId(),
        name: (name || '').trim() || ('我的队伍 ' + (arr.length + 1)),
        members: pid ? [{ id: pid, level: 50 }] : []
      };
      arr.push(t);
      teams.save(arr);
      return t;
    },
    rename: function (id, name) {
      var arr = teams.list();
      var t = arr.filter(function (x) { return x.id === id; })[0];
      if (!t) return false;
      var n = (name || '').trim();
      if (!n) return false;
      t.name = n.slice(0, 20);
      teams.save(arr);
      return t.name;
    },
    remove: function (id) {
      var arr = teams.list();
      var next = arr.filter(function (t) { return t.id !== id; });
      teams.save(next);
    },
    addMember: function (teamId, pid) {
      var arr = teams.list();
      var t = arr.filter(function (x) { return x.id === teamId; })[0];
      if (!t) return { ok: false, msg: '队伍不存在' };
      if (t.members.length >= TEAM_MAX) return { ok: false, msg: '队伍已满 ' + TEAM_MAX + ' 只' };
      var dup = t.members.some(function (m) { return m.id === pid; });
      if (dup) return { ok: false, msg: '这只宝可梦已经在队伍里了' };
      t.members.push({ id: pid, level: 50 });
      teams.save(arr);
      return { ok: true, team: t };
    },
    removeMember: function (teamId, pid) {
      var arr = teams.list();
      var t = arr.filter(function (x) { return x.id === teamId; })[0];
      if (!t) return;
      t.members = t.members.filter(function (m) { return m.id !== pid; });
      teams.save(arr);
    },
    setLevel: function (teamId, pid, level) {
      var arr = teams.list();
      var t = arr.filter(function (x) { return x.id === teamId; })[0];
      if (!t) return;
      t.members.forEach(function (m) { if (m.id === pid) m.level = level; });
      teams.save(arr);
    }
  };

  /* 详情页“加入队伍”弹窗：列出已有队伍，可新建一个并直接加入 */
  var pickerEl = null;
  function closePicker() {
    if (pickerEl) { pickerEl.classList.remove('show'); }
  }

  function openTeamPicker(pid) {
    if (!pickerEl) {
      pickerEl = document.createElement('div');
      pickerEl.className = 'modal';
      pickerEl.id = 'teamPicker';
      pickerEl.innerHTML =
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="tpTitle">' +
        '<h2 id="tpTitle">加入队伍</h2>' +
        '<p id="tpSub">选择一支队伍，把这只宝可梦放进去（每队最多 6 只）。</p>' +
        '<div class="tp-list" id="tpList"></div>' +
        '<div class="modal-actions">' +
        '<button class="btn" type="button" id="tpNew">＋ 新建队伍并加入</button>' +
        '<button class="btn primary" type="button" id="tpClose">关闭</button>' +
        '</div></div>';
      document.body.appendChild(pickerEl);
      pickerEl.addEventListener('click', function (e) { if (e.target === pickerEl) closePicker(); });
      pickerEl.querySelector('#tpClose').addEventListener('click', closePicker);
      pickerEl.querySelector('#tpNew').addEventListener('click', function () {
        if (!pickerEl._pid) return;
        var t = teams.create(null, pickerEl._pid);
        PDX.toast('已新建“' + t.name + '”并加入');
        closePicker();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && pickerEl.classList.contains('show')) closePicker();
      });
    }
    pickerEl._pid = pid;
    getIndex().then(function (index) {
      var p = index.filter(function (x) { return x.id === pid; })[0];
      pickerEl.querySelector('#tpSub').textContent = p
        ? '把' + p.name + '放进哪支队伍？（每队最多 6 只）'
        : '选择一支队伍（每队最多 6 只）。';
    }).catch(function () {});
    renderPickerList();
    pickerEl.classList.add('show');
  }

  function renderPickerList() {
    if (!pickerEl) return;
    var box = pickerEl.querySelector('#tpList');
    var pid = pickerEl._pid;
    var arr = teams.list();
    if (!arr.length) {
      box.innerHTML = '<p class="tp-empty">还没有队伍，点下面“新建队伍并加入”就能创建第一支。</p>';
      return;
    }
    box.innerHTML = arr.map(function (t) {
      var full = t.members.length >= TEAM_MAX;
      var has = t.members.some(function (m) { return m.id === pid; });
      var label = has ? '已加入' : (full ? '已满' : '加入');
      return '<div class="tp-row">' +
        '<span class="tp-name">' + PDX.esc(t.name) + '</span>' +
        '<span class="tp-count">' + t.members.length + ' / ' + TEAM_MAX + '</span>' +
        '<button class="btn' + (has || full ? '' : ' primary') + '" type="button" data-tp-team="' + t.id + '"' +
        (has || full ? ' disabled' : '') + '>' + label + '</button>' +
        '</div>';
    }).join('');
    box.querySelectorAll('button[data-tp-team]').forEach(function (b) {
      b.addEventListener('click', function () {
        var res = teams.addMember(b.getAttribute('data-tp-team'), pid);
        if (!res.ok) { PDX.toast(res.msg); return; }
        PDX.toast('已加入“' + res.team.name + '”');
        closePicker();
      });
    });
  }

  /* 公共 UI 初始化 */
  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    updateBadges();
    var cmpBtn = document.getElementById('compareBtn');
    if (cmpBtn) cmpBtn.addEventListener('click', openDrawer);

    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && document.activeElement !== document.getElementById('q')) {
        var q = document.getElementById('q');
        if (q) { e.preventDefault(); q.focus(); }
      }
    });
  });

  window.PDX = {
    store: store, toast: toast, getIndex: getIndex, openDrawer: openDrawer,
    teams: teams, openTeamPicker: openTeamPicker,
    sprite: function (id, shiny) {
      return BASE + 'assets/sprites/' + (shiny ? 'shiny/' : '') + id + '.png';
    },
    base: BASE,
    esc: function (s) {
      return String(s).replace(/[&<>"']/g, function (c) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
      });
    }
  };
})();
