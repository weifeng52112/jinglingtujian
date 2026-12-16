/* 我的队伍：队伍的增（新建）、删（删除）、改（改名/改等级/换成员） */
(function () {
  'use strict';

  var teams = PDX.teams;
  var MAX = teams.max;
  var TYPE_NAMES = {
    normal: '一般', fighting: '格斗', flying: '飞行', poison: '毒', ground: '地面', rock: '岩石',
    bug: '虫', ghost: '幽灵', steel: '钢', fire: '火', water: '水', grass: '草',
    electric: '电', psychic: '超能力', ice: '冰', dragon: '龙', dark: '恶', fairy: '妖精'
  };
  var index = [];
  var map = {};
  var chart = null;
  var currentId = null;
  var renaming = false;

  var sideList = document.getElementById('teamList');
  var mainEl = document.getElementById('teamMain');
  var dialog = document.getElementById('memberDialog');
  var mdInput = document.getElementById('mdInput');
  var mdResults = document.getElementById('mdResults');

  function esc(s) { return PDX.esc(s); }

  function pickCurrent() {
    var arr = teams.list();
    if (currentId && arr.some(function (t) { return t.id === currentId; })) return;
    currentId = arr.length ? arr[arr.length - 1].id : null;
  }

  /* ---------- 左侧队伍列表 ---------- */
  function renderSide() {
    var arr = teams.list();
    if (!arr.length) {
      sideList.innerHTML = '<li class="team-none">还没有队伍</li>';
      return;
    }
    sideList.innerHTML = arr.map(function (t) {
      return '<li><button type="button" class="team-item' + (t.id === currentId ? ' on' : '') + '" data-team="' + t.id + '">' +
        '<span class="ti-name">' + esc(t.name) + '</span>' +
        '<span class="ti-count">' + t.members.length + '/' + MAX + '</span></button></li>';
    }).join('');
  }

  /* ---------- 右侧当前队伍 ---------- */
  function typeChips(p) {
    return p.types.map(function (t, i) {
      return '<span class="type t-' + p.typeKeys[i] + '">' + t + '</span>';
    }).join('');
  }

  function slotHTML(member, slotIndex) {
    var p = member ? map[member.id] : null;
    if (!p) {
      return '<button type="button" class="slot empty-slot" data-add="' + slotIndex + '">' +
        '<span class="plus" aria-hidden="true">＋</span><span>添加宝可梦</span></button>';
    }
    return '<div class="slot filled">' +
      '<button class="slot-remove" type="button" data-remove="' + p.id + '" aria-label="把' + esc(p.name) + '移出队伍" title="移出队伍">✕</button>' +
      '<a class="slot-link" href="p/' + ('000' + p.id).slice(-4) + '.html">' +
      '<img src="' + PDX.sprite(p.id) + '" width="80" height="80" loading="lazy" alt="' + esc(p.name) + '">' +
      '<span class="slot-num">#' + ('000' + p.id).slice(-3) + '</span>' +
      '<strong class="slot-name">' + esc(p.name) + '</strong>' +
      '<span class="types">' + typeChips(p) + '</span>' +
      '</a>' +
      '<label class="slot-level">Lv.<input type="number" min="1" max="100" value="' + (member.level || 50) + '" data-level="' + p.id + '" aria-label="' + esc(p.name) + '的等级"></label>' +
      '</div>';
  }

  /* 队伍防御弱点：统计每个攻击属性对队伍中几只宝可梦造成 2 倍及以上伤害 */
  function weaknessHTML(team) {
    if (!chart) return '';
    var rows = Object.keys(TYPE_NAMES).map(function (atk) {
      var count = 0;
      var four = 0;
      team.members.forEach(function (m) {
        var p = map[m.id];
        if (!p) return;
        var mult = 1;
        p.typeKeys.forEach(function (def) {
          var row = chart[atk];
          mult *= (row && row[def] !== undefined) ? row[def] : 1;
        });
        if (mult >= 2) { count++; if (mult >= 4) four++; }
      });
      return { atk: atk, count: count, four: four };
    }).filter(function (r) { return r.count > 0; });
    rows.sort(function (a, b) { return b.count - a.count || b.four - a.four; });
    if (!rows.length) {
      return '<p class="team-analysis-empty">队伍里还没有成员，凑齐成员后这里会显示大家共同怕哪些属性。</p>';
    }
    return '<div class="weak-chips">' + rows.slice(0, 8).map(function (r) {
      return '<span class="weak-chip t-' + r.atk + '">' + TYPE_NAMES[r.atk] + ' ×' + r.count +
        (r.four ? '<i>含4倍</i>' : '') + '</span>';
    }).join('') + '</div>';
  }

  function renderMain() {
    pickCurrent();
    var t = currentId ? teams.get(currentId) : null;
    if (!t) {
      mainEl.innerHTML = '<div class="team-empty">' +
        '<div class="team-empty-icon" aria-hidden="true">＋</div>' +
        '<h2>还没有队伍</h2>' +
        '<p>点“新建队伍”创建第一支，之后可以从图鉴详情页把宝可梦加进来，也可以在这里直接搜索添加。</p>' +
        '<button class="btn primary" type="button" id="emptyNewBtn">＋ 新建队伍</button>' +
        '</div>';
      var b = document.getElementById('emptyNewBtn');
      if (b) b.addEventListener('click', newTeam);
      return;
    }

    var slots = '';
    for (var i = 0; i < MAX; i++) {
      slots += t.members[i] ? slotHTML(t.members[i], i) : slotHTML(null, i);
    }
    var total = t.members.reduce(function (s, m) { var p = map[m.id]; return s + (p ? p.total : 0); }, 0);

    var focusName = renaming;
    renaming = false;

    mainEl.innerHTML =
      '<div class="team-card">' +
        '<div class="team-card-head">' +
          '<div class="team-title">' +
            '<label class="sr-only" for="teamName">队伍名称</label>' +
            '<input id="teamName" class="team-name-input" type="text" maxlength="20" value="' + esc(t.name) + '" aria-label="队伍名称">' +
            '<span class="team-saved" id="teamSaved" hidden>已保存</span>' +
          '</div>' +
          '<div class="team-head-meta">' +
            '<span>' + t.members.length + ' / ' + MAX + ' 只</span>' +
            (t.members.length ? '<span>种族值总和 ' + total + '</span>' : '') +
            '<button class="btn danger-btn" type="button" id="delTeamBtn">删除队伍</button>' +
          '</div>' +
        '</div>' +
        '<div class="slots">' + slots + '</div>' +
        '<div class="team-analysis">' +
          '<h2>队伍怕什么属性 <span>按每只宝可梦的属性弱点统计，× 后面是被几只克制</span></h2>' +
          weaknessHTML(t) +
        '</div>' +
      '</div>';

    var nameInput = document.getElementById('teamName');
    if (focusName) { nameInput.focus(); nameInput.select(); }

    var timer = null;
    nameInput.addEventListener('input', function () {
      clearTimeout(timer);
      var v = nameInput.value;
      if (!v.trim()) return;
      timer = setTimeout(function () {
        var saved = teams.rename(t.id, v);
        if (saved) {
          nameInput.value = saved;
          renderSide();
          var tip = document.getElementById('teamSaved');
          if (tip) { tip.hidden = false; setTimeout(function () { if (tip) tip.hidden = true; }, 1200); }
        }
      }, 300);
    });
    nameInput.addEventListener('blur', function () {
      if (!nameInput.value.trim()) {
        nameInput.value = t.name;
        PDX.toast('队伍名称不能为空');
      }
    });
    nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') nameInput.blur();
    });

    document.getElementById('delTeamBtn').addEventListener('click', function () {
      if (!confirm('确定删除队伍“' + t.name + '”吗？队伍里的 ' + t.members.length + ' 只宝可梦不会被删除，只是从这支队伍里移除。')) return;
      teams.remove(t.id);
      currentId = null;
      PDX.toast('已删除队伍“' + t.name + '”');
      render();
    });
  }

  /* ---------- 操作 ---------- */
  function newTeam() {
    var t = teams.create(null);
    currentId = t.id;
    renaming = true;
    render();
    PDX.toast('已新建“' + t.name + '”，可以直接改名字');
  }

  /* ---------- 添加成员弹窗 ---------- */
  function openMemberDialog() {
    mdInput.value = '';
    renderMemberResults('');
    dialog.showModal();
    setTimeout(function () { mdInput.focus(); }, 30);
  }

  function renderMemberResults(term) {
    var t = currentId ? teams.get(currentId) : null;
    if (!t) return;
    var q = term.trim().toLowerCase();
    var full = t.members.length >= MAX;
    var has = {};
    t.members.forEach(function (m) { has[m.id] = true; });
    var list = index.filter(function (p) {
      if (!q) return true;
      return p.name.toLowerCase().indexOf(q) > -1 || p.en.toLowerCase().indexOf(q) > -1 ||
        String(p.id) === q || ('000' + p.id).slice(-3).indexOf(q) > -1;
    }).slice(0, 30);

    if (!list.length) {
      mdResults.innerHTML = '<p class="md-empty">没有找到“' + esc(term.trim()) + '”，换个名字或编号试试。</p>';
      return;
    }
    mdResults.innerHTML = list.map(function (p) {
      var inTeam = !!has[p.id];
      var disabled = inTeam || full;
      var label = inTeam ? '已在队伍' : (full ? '队伍已满' : '添加');
      return '<button type="button" class="md-row" data-add-id="' + p.id + '"' + (disabled ? ' disabled' : '') + '>' +
        '<img src="' + PDX.sprite(p.id) + '" width="36" height="36" alt="" loading="lazy">' +
        '<span class="md-num">#' + ('000' + p.id).slice(-3) + '</span>' +
        '<span class="md-name">' + esc(p.name) + '</span>' +
        '<span class="md-types">' + typeChips(p) + '</span>' +
        '<span class="md-act">' + label + '</span>' +
        '</button>';
    }).join('');
  }

  function bindDialog() {
    mdInput.addEventListener('input', function () { renderMemberResults(mdInput.value); });
    mdResults.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-add-id]');
      if (!b || b.disabled) return;
      var pid = Number(b.getAttribute('data-add-id'));
      var res = teams.addMember(currentId, pid);
      if (!res.ok) { PDX.toast(res.msg); return; }
      PDX.toast('已添加' + (map[pid] ? ' ' + map[pid].name : ''));
      dialog.close();
      render();
    });
    document.getElementById('mdClose').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
  }

  function bindMain() {
    mainEl.addEventListener('click', function (e) {
      var addBtn = e.target.closest('[data-add]');
      if (addBtn) { openMemberDialog(); return; }
      var rm = e.target.closest('[data-remove]');
      if (rm) {
        var pid = Number(rm.getAttribute('data-remove'));
        var t = currentId ? teams.get(currentId) : null;
        if (!t) return;
        teams.removeMember(currentId, pid);
        render();
        PDX.toast('已把' + (map[pid] ? ' ' + map[pid].name : '') + '移出队伍');
      }
    });
    mainEl.addEventListener('change', function (e) {
      var input = e.target.closest('input[data-level]');
      if (!input) return;
      var pid = Number(input.getAttribute('data-level'));
      var raw = Number(input.value);
      if (!Number.isInteger(raw) || raw < 1 || raw > 100) {
        PDX.toast('等级请填 1 到 100 的整数');
        var t = teams.get(currentId);
        var m = t && t.members.filter(function (x) { return x.id === pid; })[0];
        input.value = m ? (m.level || 50) : 50;
        return;
      }
      teams.setLevel(currentId, pid, raw);
      PDX.toast('等级已改为 Lv.' + raw);
    });
  }

  function render() {
    renderSide();
    renderMain();
  }

  document.getElementById('newTeamBtn').addEventListener('click', newTeam);
  sideList.addEventListener('click', function (e) {
    var b = e.target.closest('.team-item');
    if (!b) return;
    currentId = b.getAttribute('data-team');
    render();
  });


  /* ---------- 启动：加载索引、属性克制表 ---------- */
  renderSide();
  mainEl.innerHTML = '<div class="team-empty"><p>正在加载图鉴数据…</p></div>';
  bindDialog();
  bindMain();

  Promise.all([
    PDX.getIndex(),
    fetch('data/type-chart.json').then(function (r) { return r.json(); }).catch(function () { return null; })
  ]).then(function (res) {
    index = res[0];
    chart = res[1];
    index.forEach(function (p) { map[p.id] = p; });
    render();
  }).catch(function (err) {
    console.error(err);
    mainEl.innerHTML = '<div class="team-empty"><h2>图鉴数据加载失败</h2><p>请刷新页面重试。</p></div>';
  });
})();