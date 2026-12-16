/* 图鉴问答引擎：先算数据，再答常识，最后可选接大模型 */
(function () {
  'use strict';

  var BASE = document.body.getAttribute('data-base') || './';
  if (BASE.charAt(BASE.length - 1) !== '/') BASE += '/';

  var TYPE_CN = {
    normal: '一般', fighting: '格斗', flying: '飞行', poison: '毒', ground: '地面',
    rock: '岩石', bug: '虫', ghost: '幽灵', steel: '钢', fire: '火', water: '水',
    grass: '草', electric: '电', psychic: '超能力', ice: '冰', dragon: '龙',
    dark: '恶', fairy: '妖精'
  };
  var STAT_NAME = ['HP', '攻击', '防御', '特攻', '特防', '速度'];
  var ALIAS = { '皮神': 25, '老喷': 6, '蒜头王八': 1, '肥大': 149, '忍蛙': 658, '超梦': 150 };
  var LLM_KEY = 'pdx:llm';

  var idx = null, chart = null, kb = null, loadingPromise = null;

  function load() {
    if (loadingPromise) return loadingPromise;
    loadingPromise = Promise.all([
      fetch(BASE + 'data/index.json').then(function (r) { return r.json(); }),
      fetch(BASE + 'data/type-chart.json').then(function (r) { return r.json(); }),
      fetch(BASE + 'data/knowledge.json').then(function (r) { return r.json(); })
    ]).then(function (res) {
      idx = res[0];
      chart = res[1];
      kb = res[2].entries;
      window.PDX_INDEX = idx;
      return true;
    }).catch(function (e) {
      loadingPromise = null;
      throw new Error('图鉴数据加载失败');
    });
    return loadingPromise;
  }

  function norm(s) {
    return (s || '').toLowerCase().replace(/\s+/g, '');
  }

  function findPokemon(q) {
    var text = norm(q);
    var best = null;
    idx.forEach(function (p) {
      var name = p.name.toLowerCase();
      if (name.length >= 2 && text.indexOf(name) > -1) {
        if (!best || name.length > best.name.length) best = p;
      }
      if (p.en && text.indexOf(p.en.toLowerCase()) > -1) {
        var en = p.en.toLowerCase().replace(/\s+/g, '');
        if (!best) best = p;
      }
    });
    Object.keys(ALIAS).forEach(function (a) {
      if (text.indexOf(a) > -1) {
        var target = idx.filter(function (p) { return p.id === ALIAS[a]; })[0];
        if (target) best = target;
      }
    });
    if (!best) {
      var m = text.match(/#?(\d{1,4})/);
      if (m) {
        var id = parseInt(m[1], 10);
        best = idx.filter(function (p) { return p.id === id; })[0] || null;
      }
    }
    return best;
  }

  function findAllPokemon(q) {
    var text = norm(q);
    var hits = [];
    idx.forEach(function (p) {
      if (text.indexOf(p.name.toLowerCase()) > -1) hits.push({ p: p, at: text.indexOf(p.name.toLowerCase()) });
    });
    // 去掉被更长名字包含的匹配，例如「仙子伊布」里的「伊布」
    hits = hits.filter(function (h) {
      return !hits.some(function (o) {
        return o !== h && o.p.id !== h.p.id && o.at <= h.at && o.at + o.p.name.length >= h.at + h.p.name.length;
      });
    });
    return hits.map(function (h) { return h.p; });
  }

  var fullCache = {};
  function getFull(p) {
    if (p.family && p.abilities) return Promise.resolve(p);
    if (fullCache[p.id]) return Promise.resolve(fullCache[p.id]);
    var url = BASE + 'p/' + ('000' + p.id).slice(-4) + '.html';
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('详情页读取失败');
      return r.text();
    }).then(function (html) {
      var m = html.match(/<script type="application\/json" id="pk-data">([\s\S]*?)<\/script>/);
      if (!m) throw new Error('详情数据解析失败');
      var rec = JSON.parse(m[1]);
      fullCache[p.id] = rec;
      return rec;
    });
  }

  function multipliers(p) {
    var out = { 4: [], 2: [], 1: [], 0.5: [], 0.25: [], 0: [] };
    Object.keys(TYPE_CN).forEach(function (key) {
      var f = 1;
      p.typeKeys.forEach(function (d) { f *= (chart[key][d] === undefined ? 1 : chart[key][d]); });
      if (out[f]) out[f].push(key);
    });
    return out;
  }

  function cnList(keys) {
    return keys.map(function (k) { return TYPE_CN[k]; }).join('、');
  }

  function answerWeakness(p) {
    var m = multipliers(p);
    var lines = [];
    lines.push(p.name + '是' + p.types.join('／') + '属性。按属性克制表算下来：');
    if (m[4].length) lines.push('4 倍弱点：' + cnList(m[4]));
    if (m[2].length) lines.push('2 倍弱点：' + cnList(m[2]));
    if (m[0.5].length) lines.push('0.5 倍抵抗：' + cnList(m[0.5]));
    if (m[0.25].length) lines.push('0.25 倍抵抗：' + cnList(m[0.25]));
    if (m[0].length) lines.push('完全免疫：' + cnList(m[0]));
    var weak = m[2].concat(m[4]);
    if (weak.length) {
      lines.push('所以对战里最需要提防的是' + cnList(weak) + '属性的招式。');
    } else {
      lines.push('这只宝可梦没有 2 倍以上的弱点，防御面比较稳。');
    }
    return {
      text: lines.join('\n'),
      sources: ['属性克制表', p.name + ' · 属性', '全国图鉴 #' + ('000' + p.id).slice(-4)],
      link: { href: 'p/' + ('000' + p.id).slice(-4) + '.html', label: '查看' + p.name + '的完整资料' }
    };
  }

  function answerStats(p) {
    var lines = [];
    lines.push(p.name + '的种族值：');
    STAT_NAME.forEach(function (n, i) { lines.push(n + ' ' + p.stats[i]); });
    lines.push('六项合计 ' + p.total + '。');
    var maxKey = 0;
    p.stats.forEach(function (v, i) { if (v > p.stats[maxKey]) maxKey = i; });
    var minKey = 0;
    p.stats.forEach(function (v, i) { if (v < p.stats[minKey]) minKey = i; });
    lines.push('最突出的是' + STAT_NAME[maxKey] + '（' + p.stats[maxKey] + '），最弱的是' + STAT_NAME[minKey] + '（' + p.stats[minKey] + '）。');
    return {
      text: lines.join('\n'),
      sources: ['全国图鉴 #' + ('000' + p.id).slice(-4), '种族值数据'],
      link: { href: 'p/' + ('000' + p.id).slice(-4) + '.html', label: '打开种族值图表' }
    };
  }

  function familyText(p) {
    var byId = {};
    p.family.forEach(function (n) { byId[n.id] = n; });
    var roots = p.family.filter(function (n) { return !n.from; });
    var lines = [];
    function walk(node, depth) {
      lines.push((depth ? new Array(depth).join('  ') + '→ ' : '') + node.name + (node.id === p.id ? '（当前）' : ''));
      p.family.filter(function (n) { return n.from === node.id; }).forEach(function (child) {
        walk(child, depth + 1);
      });
    }
    if (roots.length) roots.forEach(function (r) { walk(r, 0); });
    return lines.join('\n');
  }

  function answerEvolution(p) {
    var lines = [p.name + '所在的进化家族：', familyText(p)];
    if (p.family.length <= 1) lines.push('这只宝可梦没有进化关系。');
    return {
      text: lines.join('\n'),
      sources: ['进化链数据', '全国图鉴 #' + ('000' + p.id).slice(-4)],
      link: { href: 'p/' + ('000' + p.id).slice(-4) + '.html', label: '查看可点击的进化链' }
    };
  }

  function answerAbility(p) {
    var lines = [p.name + '的特性：'];
    p.abilities.forEach(function (a) {
      lines.push(a.name + (a.hidden ? '（隐藏特性）' : ''));
    });
    lines.push('隐藏特性一般要通过特殊途径获得，不能用特性胶囊直接切换。');
    return {
      text: lines.join('\n'),
      sources: ['特性数据', '隐藏特性说明'],
      link: { href: 'p/' + ('000' + p.id).slice(-4) + '.html', label: '查看详情' }
    };
  }

  function answerCompare(a, b) {
    var lines = [a.name + ' vs ' + b.name];
    STAT_NAME.forEach(function (n, i) {
      var diff = a.stats[i] - b.stats[i];
      lines.push(n + '：' + a.stats[i] + ' / ' + b.stats[i] + (diff === 0 ? '（持平）' : (diff > 0 ? '（' + a.name + '高 ' + diff + '）' : '（' + b.name + '高 ' + -diff + '）')));
    });
    lines.push('总和：' + a.total + ' / ' + b.total + (a.total === b.total ? '（持平）' : (a.total > b.total ? '（' + a.name + '高 ' + (a.total - b.total) + '）' : '（' + b.name + '高 ' + (b.total - a.total) + '）')));
    return {
      text: lines.join('\n'),
      sources: ['种族值数据', '属性：' + a.types.join('／') + ' vs ' + b.types.join('／')],
      link: { href: 'dex.html', label: '把这两只加入对比面板' }
    };
  }

  function answerSummary(p) {
    var lines = [];
    lines.push(p.name + '（No.' + ('000' + p.id).slice(-4) + '，第 ' + p.gen + ' 世代）');
    lines.push('属性：' + p.types.join('／') + '｜身高 ' + p.height + ' m｜体重 ' + p.weight + ' kg');
    lines.push('种族值总和 ' + p.total + '，速度 ' + p.stats[5] + '，特性 ' + p.abilities.map(function (a) { return a.name; }).join('、') + '。');
    var m = multipliers(p);
    var weak = m[2].concat(m[4]);
    if (weak.length) lines.push('主要弱点是' + cnList(weak) + '。');
    lines.push('想知道更多，可以问「' + p.name + '怕什么」「' + p.name + '种族值」「' + p.name + '怎么进化」。');
    return {
      text: lines.join('\n'),
      sources: ['全国图鉴 #' + ('000' + p.id).slice(-4)],
      link: { href: 'p/' + ('000' + p.id).slice(-4) + '.html', label: '打开' + p.name + '详情页' }
    };
  }

  function knowledgeScore(entry, q) {
    var text = norm(q);
    var score = 0;
    if (text.indexOf(norm(entry.title)) > -1) score += 6;
    entry.keywords.forEach(function (k) {
      var key = norm(k);
      if (key && text.indexOf(key) > -1) score += key.length;
    });
    return score;
  }

  function answerKnowledge(q) {
    var best = null, bestScore = 0;
    var second = null, secondScore = 0;
    kb.forEach(function (e) {
      var s = knowledgeScore(e, q);
      if (s > bestScore) { second = best; secondScore = bestScore; best = e; bestScore = s; }
      else if (s > secondScore) { second = e; secondScore = s; }
    });
    if (!best || bestScore < 3) return null;
    var extra = (second && (bestScore - secondScore) <= 2 && secondScore >= 3) ? '\n\n相关：' + second.title + '——' + second.text : '';
    return {
      text: best.title + '\n' + best.text + extra,
      sources: [best.ref],
      matched: bestScore
    };
  }

/* ================= 站点数据：我的队伍、对比、收藏 ================= */
  function hasPDX() { return !!(window.PDX && window.PDX.store && window.PDX.teams); }
  function byId(id) {
    for (var i = 0; i < idx.length; i++) if (idx[i].id === id) return idx[i];
    return null;
  }
  function multOf(atk, p) {
    var f = 1;
    p.typeKeys.forEach(function (d) { var row = chart[atk]; f *= (row && row[d] !== undefined) ? row[d] : 1; });
    return f;
  }
  function weakTypes(p) {
    var out = [];
    Object.keys(TYPE_CN).forEach(function (a) { var f = multOf(a, p); if (f >= 2) out.push({ t: a, f: f }); });
    return out;
  }
  function cnNum(s) {
    var map = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    if (map[s]) return map[s];
    if (s.length === 2 && s[0] === '十' && map[s[1]]) return 10 + map[s[1]];
    return NaN;
  }
  function teamNames(arr) {
    return arr.map(function (t) { return '「' + t.name + '」'; }).join('、');
  }
  function findTeam(text, arr) {
    var best = null;
    arr.forEach(function (t) {
      var n = norm(t.name);
      if (n && text.indexOf(n) > -1 && (!best || n.length > norm(best.name).length)) best = t;
    });
    if (best) return best;
    var m = text.match(/第\s*([一二三四五六七八九十\d]+)\s*(?:支|个|队)/);
    if (m) {
      var k = cnNum(m[1]);
      if (k >= 1 && k <= arr.length) return arr[k - 1];
    }
    return null;
  }
  function quoteName(s) { return '「' + s + '」'; }
  function siteReply(text, sources, link) {
    return { text: text, sources: sources || ['我的队伍', '浏览器本地数据'], link: link };
  }
  function weakCount(picks) {
    var cnt = {};
    picks.forEach(function (p) {
      weakTypes(p).forEach(function (w) {
        var e = cnt[w.t] = cnt[w.t] || { n: 0, four: [] };
        e.n++;
        if (w.f >= 4) e.four.push(p.name);
      });
    });
    return Object.keys(cnt).map(function (t) { return { t: t, n: cnt[t].n, four: cnt[t].four }; })
      .sort(function (a, b) { return b.n - a.n || b.four.length - a.four.length; });
  }

  /* 队伍建议：根据弱点、速度、物特攻分布给出具体到宝可梦名字的建议 */
  function teamTips(team) {
    var members = team.members.map(function (m) { return byId(m.id); }).filter(Boolean);
    if (!members.length) return ['队伍还是空的，可以先把常用的宝可梦加进来，我再帮你看弱点。'];
    var tips = [];
    var inTeam = {};
    members.forEach(function (p) { inTeam[p.id] = true; });
    var ranked = weakCount(members);
    ranked.forEach(function (w) {
      if (tips.length >= 3) return;
      if (w.n < 2 && !(w.n === 1 && w.four.length)) return;
      var cand = idx.filter(function (p) { return !inTeam[p.id] && !p.legend && !p.myth && multOf(w.t, p) <= 0.5; })
        .sort(function (a, b) { return multOf(w.t, a) - multOf(w.t, b) || b.total - a.total; })
        .slice(0, 3);
      if (!cand.length) return;
      tips.push(TYPE_CN[w.t] + '弱点有 ' + w.n + ' 只' + (w.four.length ? '（' + w.four.join('、') + ' 还是 4 倍）' : '') +
        '，建议补一只抗' + TYPE_CN[w.t] + '的：' +
        cand.map(function (p) {
          var f = multOf(w.t, p);
          return p.name + '（' + p.types.join('/') + '，' + (f === 0 ? '免疫' : (f <= 0.25 ? '0.25 倍抵抗' : '0.5 倍抵抗')) + '）';
        }).join('、') + '。');
    });
    var spec = members.filter(function (p) { return p.stats[3] > p.stats[1]; }).length;
    if (spec === 0) {
      var sp = idx.filter(function (p) { return !inTeam[p.id] && p.stats[3] - p.stats[1] >= 30 && p.total >= 480 && !p.legend && !p.myth; })
        .sort(function (a, b) { return b.total - a.total; }).slice(0, 3);
      if (sp.length) tips.push('现有成员都是物攻更高，遇到高防御的对手会吃亏，可以补一只特攻手，比如 ' + sp.map(function (p) { return p.name; }).join('、') + '。');
    }
    var maxSpd = Math.max.apply(null, members.map(function (p) { return p.stats[5]; }));
    if (maxSpd < 100 && members.length >= 3) {
      var fa = idx.filter(function (p) { return !inTeam[p.id] && p.stats[5] >= 110 && p.total >= 480 && !p.legend && !p.myth; })
        .sort(function (a, b) { return b.stats[5] - a.stats[5]; }).slice(0, 3);
      if (fa.length) tips.push('队里最快的是 ' + maxSpd + '，整体偏慢，想抢先后手可以补 ' + fa.map(function (p) { return p.name + '（速度 ' + p.stats[5] + '）'; }).join('、') + '。');
    }
    if (members.length < 6) tips.push('队伍还差 ' + (6 - members.length) + ' 个位置，补齐 6 只后容错会高很多。');
    if (!tips.length) tips.push('队伍结构比较均衡，弱点没有集中在一处，保持现状就可以。');
    return tips.slice(0, 5);
  }

  function teamReport(team) {
    var rows = team.members.map(function (m) { var p = byId(m.id); return p ? { p: p, level: m.level || 50 } : null; }).filter(Boolean);
    var lines = ['【' + team.name + '】' + team.members.length + ' / 6 只'];
    if (!rows.length) {
      lines.push('队伍还是空的。可以说「把皮卡丘加入' + team.name + '」。');
      return siteReply(lines.join('\n'), ['我的队伍'], { href: 'team.html', label: '打开我的队伍' });
    }
    lines.push('成员：' + rows.map(function (x) { return x.p.name + ' Lv.' + x.level + '（' + x.p.types.join('/') + '）'; }).join('、'));
    var ranked = weakCount(rows.map(function (x) { return x.p; }));
    if (ranked.length) {
      lines.push('怕的属性：' + ranked.slice(0, 5).map(function (w) {
        return TYPE_CN[w.t] + ' ×' + w.n + (w.four.length ? '（' + w.four.join('、') + ' 4 倍）' : '');
      }).join('、'));
    } else {
      lines.push('这只队伍暂时没有被 2 倍克制的属性。');
    }
    var avg = Math.round(rows.reduce(function (s, x) { return s + x.p.total; }, 0) / rows.length);
    var fastest = rows.slice().sort(function (a, b) { return b.p.stats[5] - a.p.stats[5]; })[0];
    var strongest = rows.slice().sort(function (a, b) {
      return Math.max(b.p.stats[1], b.p.stats[3]) - Math.max(a.p.stats[1], a.p.stats[3]);
    })[0];
    lines.push('平均种族值 ' + avg + '；最快的是 ' + fastest.p.name + '（速度 ' + fastest.p.stats[5] + '）；输出最高的是 ' +
      strongest.p.name + '（攻击 ' + strongest.p.stats[1] + '／特攻 ' + strongest.p.stats[3] + '）。');
    lines.push('建议：');
    teamTips(team).forEach(function (t, i) { lines.push((i + 1) + '. ' + t); });
    lines.push('想改的话直接说，比如「把皮卡丘加入' + team.name + '」「把皮卡丘等级改成 100」「把皮卡丘移出' + team.name + '」。');
    return siteReply(lines.join('\n'), ['我的队伍', '属性克制表', '全国图鉴 ' + rows.length + ' 只'], { href: 'team.html', label: '打开我的队伍' });
  }

  function compareReport() {
    var picks = PDX.store.cmp().map(byId).filter(Boolean);
    if (!picks.length) {
      return siteReply('对比列表现在是空的。\n在列表页勾选卡片左上角的方框可以加进来，也可以直接对我说「把皮卡丘加入对比」。',
        ['对比列表'], { href: 'dex.html', label: '去图鉴页挑宝可梦' });
    }
    var lines = ['对比列表里现在有 ' + picks.length + ' 只：' +
      picks.map(function (p) { return p.name + '（' + p.types.join('/') + '）'; }).join('、') + '。'];
    if (picks.length === 1) {
      var one = picks[0];
      lines.push(one.name + '：种族值总和 ' + one.total + '，六项 ' + one.stats.join('/') + '。');
      lines.push('再放一只进来（比如「把喷火龙加入对比」），我就能帮你逐项比较。');
      lines.push('增删对比成员直接说：「把超梦加入对比」「把皮卡丘移出对比」「清空对比」。');
      return siteReply(lines.join('\n'), ['对比列表', '种族值数据'], { href: 'dex.html', label: '打开图鉴对比面板' });
    }
    STAT_NAME.forEach(function (n, i) {
      var best = Math.max.apply(null, picks.map(function (p) { return p.stats[i]; }));
      var who = picks.filter(function (p) { return p.stats[i] === best; }).map(function (p) { return p.name; }).join('、');
      lines.push(n + '最高：' + who + ' ' + best);
    });
    var totalBest = Math.max.apply(null, picks.map(function (p) { return p.total; }));
    lines.push('种族值总和最高：' + picks.filter(function (p) { return p.total === totalBest; }).map(function (p) { return p.name; }).join('、') + ' ' + totalBest + '。');
    if (picks.length >= 2) {
      var overlap = weakCount(picks).filter(function (w) { return w.n >= 2; });
      if (overlap.length) {
        lines.push('共同弱点：' + overlap.slice(0, 4).map(function (w) { return TYPE_CN[w.t] + ' ×' + w.n; }).join('、') + '，这几只不适合同时上场挡同一个属性。');
      } else {
        lines.push('这几只的弱点没有重叠，互相补位还不错。');
      }
    } else {
      lines.push('再放一只进来（比如「把喷火龙加入对比」），我就能帮你逐项比较。');
    }
    lines.push('增删对比成员直接说：「把超梦加入对比」「把皮卡丘移出对比」「清空对比」。');
    return siteReply(lines.join('\n'), ['对比列表', '种族值数据', '属性克制表'], { href: 'dex.html', label: '打开图鉴对比面板' });
  }

  /* 判断一句话是不是在说站点里的队伍／对比／收藏 */
  function isSiteIntent(text, pairCount) {
    if (/队伍|配队|阵容|队里|我的队|战队/.test(text)) return true;
    if (/(改成|改到|调到|设为|设置成|升到|升级到|变成).{0,8}\d|等级.{0,4}(改|调|设|升)/.test(text)) return true;
    if (hasPDX() && PDX.teams.list().some(function (t) { var n = norm(t.name); return n && text.indexOf(n) > -1; })) return true;
    if (/对比/.test(text)) {
      if (/对比列表|对比面板|对比里|对比中|我的对比|查看对比|清空对比|对比建议|对比分析|对比一下(?!.*和)|帮我看看对比|看看对比|分析对比|对比有|加入对比|加进对比|移出对比|移出.*对比|移除.*对比|加.*对比/.test(text)) return true;
      if (pairCount < 2 && /对比/.test(text)) return true;
    }
    if (/收藏/.test(text) && /我的收藏|收藏了|收藏列表|收藏里|清空收藏|取消收藏|移出收藏|看看收藏|^(收藏|帮我收藏|给我收藏)|把.{1,10}收藏|给.{1,10}收藏/.test(text)) return true;
    return false;
  }

  function siteIntent(q, text, p, pair) {
    if (!hasPDX()) return null;
    var TM = PDX.teams;
    var store = PDX.store;

    /* ---------- 对比 ---------- */
    if (/对比/.test(text) && !/队伍|配队|阵容|队里|我的队/.test(text)) {
      if (/清空|清除全部|全部移出|取消全部/.test(text)) {
        store.setCmp([]);
        return siteReply('已经清空对比列表。', ['对比列表'], { href: 'dex.html', label: '去图鉴页重新挑选' });
      }
      var targets = pair.length ? pair : (p ? [p] : []);
      if (/加入|加进|加到|放进|放到|添加到|加个|加一只/.test(text) && !/移出|移除|去掉|删除/.test(text)) {
        if (!targets.length) return siteReply('要把哪只加入对比？比如「把皮卡丘加入对比」。');
        var cur = store.cmp();
        var added = [], skipped = [], full = [];
        targets.forEach(function (t) {
          if (cur.indexOf(t.id) > -1) { skipped.push(t.name + '已经在对比里'); return; }
          if (cur.length >= 4) { full.push(t.name); return; }
          cur.push(t.id); added.push(t.name);
        });
        if (added.length) store.setCmp(cur);
        var out = [];
        if (added.length) out.push('已把 ' + added.join('、') + ' 加入对比，现在共 ' + cur.length + ' / 4 只。');
        if (skipped.length) out.push(skipped.join('；') + '。');
        if (full.length) out.push('对比最多 4 只，' + full.join('、') + ' 没加进去，先移出一只再加。');
        out.push('想听分析就说「对比里这几只怎么样」。');
        return siteReply(out.join('\n'), ['对比列表'], { href: 'dex.html', label: '去图鉴页看对比' });
      }
      if (/移出|移除|去掉|删除|取消|踢出/.test(text)) {
        if (!targets.length) return siteReply('要把哪只移出对比？比如「把皮卡丘移出对比」。');
        var cur2 = store.cmp();
        var removed = [], notIn = [];
        targets.forEach(function (t) {
          var i = cur2.indexOf(t.id);
          if (i > -1) { cur2.splice(i, 1); removed.push(t.name); } else notIn.push(t.name);
        });
        if (removed.length) store.setCmp(cur2);
        var out2 = [];
        if (removed.length) out2.push('已把 ' + removed.join('、') + ' 移出对比，现在还剩 ' + cur2.length + ' 只。');
        if (notIn.length) out2.push(notIn.join('、') + ' 本来就不在对比里。');
        return siteReply(out2.join('\n'), ['对比列表'], { href: 'dex.html', label: '去图鉴页看对比' });
      }
      return compareReport();
    }

    /* ---------- 收藏 ---------- */
    if (/收藏/.test(text)) {
      if (/清空|清除全部/.test(text)) {
        store.setFav([]);
        return siteReply('已经把收藏清空了。', ['收藏列表'], { href: 'dex.html', label: '去图鉴页重新收藏' });
      }
      if (p && /取消收藏|移出收藏|去掉收藏|不要收藏/.test(text)) {
        var favs = store.fav();
        var idxF = favs.indexOf(p.id);
        if (idxF === -1) return siteReply(p.name + ' 不在收藏里。', ['收藏列表']);
        favs.splice(idxF, 1); store.setFav(favs);
        return siteReply('已把 ' + p.name + ' 移出收藏，现在收藏了 ' + favs.length + ' 只。', ['收藏列表']);
      }
      if (p && !/哪些|有什么|列表|清空|取消|移出|去掉|多少/.test(text)) {
        var favs2 = store.fav();
        if (favs2.indexOf(p.id) > -1) return siteReply(p.name + ' 已经在收藏里了。', ['收藏列表']);
        favs2.push(p.id); store.setFav(favs2);
        return siteReply('已收藏 ' + p.name + '，现在收藏了 ' + favs2.length + ' 只。', ['收藏列表']);
      }
      var favPicks = store.fav().map(byId).filter(Boolean);
      if (!favPicks.length) {
        return siteReply('你还什么都没有收藏。在列表页点卡片右上角的星标，或者对我说「收藏皮卡丘」。', ['收藏列表']);
      }
      return siteReply('你收藏了 ' + favPicks.length + ' 只：\n' + favPicks.map(function (x) {
        return x.name + '（' + x.types.join('/') + '，种族值 ' + x.total + '）';
      }).join('\n'), ['收藏列表'], { href: 'dex.html?fav=1', label: '在图鉴页只看收藏' });
    }

    /* ---------- 我的队伍 ---------- */
    var teams = TM.list();
    var teamWord = /队伍|配队|阵容|队里|我的队|战队/.test(text) ||
      teams.some(function (t) { var n = norm(t.name); return n && text.indexOf(n) > -1; });
    var lvVerb = /(改成|改到|调到|设为|设置成|设置为|升到|升级到|变成)/.test(text);
    if (!teamWord && !lvVerb) return null;

    /* 1. 新建队伍 */
    if (/新建|创建|建一?[支个]?新?队|新开一?[支个]?队/.test(text) && !/新建.*(宝可梦|精灵)/.test(text)) {
      var nm = '';
      var mm = text.match(/(?:叫做|叫|名为|名字是|名字叫|命名为|队名是?)\s*[「“"'']?([^」”"'，,。！!？?\s]+)/);
      if (mm) nm = mm[1];
      var created = TM.create(nm || null);
      return siteReply('已新建队伍' + quoteName(created.name) + '，目前 ' + created.members.length + ' / 6 只。\n接下来可以说「把皮卡丘加入' + created.name + '」。',
        ['我的队伍'], { href: 'team.html', label: '打开我的队伍' });
    }

    /* 2. 队伍改名 */
    if (/改名|改名叫|改名为|改叫|换个名字|名字改/.test(text)) {
      var oldT = findTeam(text, teams);
      var nn = text.match(/(?:改名为|改名叫|改叫|换个名字叫|名字改为|名字改成|改成)\s*[「“"'']?([^」”"'，,。！!？?\s]+)/);
      if (!teams.length) return siteReply('你还没有队伍，先对我说「新建一支队伍叫通关队」。');
      if (!oldT) return siteReply('要把哪支队伍改名？现在的队伍有 ' + teamNames(teams) + '，比如「把' + teams[0].name + '改名为神兽队」。');
      if (!nn || !nn[1]) return siteReply('要改成什么名字？比如「把' + oldT.name + '改名为神兽队」。');
      var saved = TM.rename(oldT.id, nn[1]);
      return siteReply('已把队伍改名为' + quoteName(saved) + '。', ['我的队伍'], { href: 'team.html', label: '打开我的队伍' });
    }

    /* 3. 删除队伍 */
    if (/删掉|删除|解散|不要这支|取消这支/.test(text) && !pair.length && !p) {
      if (!teams.length) return siteReply('你还没有队伍，没有可以删除的。');
      var delT = findTeam(text, teams);
      if (!delT && teams.length === 1) delT = teams[0];
      if (!delT) return siteReply('要删除哪支队伍？现在的队伍有 ' + teamNames(teams) + '，比如「删除队伍' + teams[0].name + '」。');
      TM.remove(delT.id);
      return siteReply('已删除队伍' + quoteName(delT.name) + '。' + (teams.length > 1 ? '还剩 ' + (teams.length - 1) + ' 支。' : '现在没有队伍了。'),
        ['我的队伍'], { href: 'team.html', label: '打开我的队伍' });
    }

    /* 4. 改等级 */
    var lvMatch = null;
    if (lvVerb && (p || pair.length)) {
      lvMatch = text.match(/(?:改成|改到|调到|设为|设置成|设置为|升到|升级到|变成)\s*(\d{1,3})/) ||
        text.match(/等级\s*(?:改为|改成|调到|到)\s*(\d{1,3})/) ||
        text.match(/(\d{1,3})\s*级/);
    }
    if (lvMatch && (p || pair.length)) {
      var mon = p || pair[0];
      var lv = parseInt(lvMatch[1], 10);
      if (lv < 1 || lv > 100) return siteReply('等级要在 1 到 100 之间。');
      var tLv = findTeam(text, teams);
      if (!tLv) tLv = teams.filter(function (t) { return t.members.some(function (m) { return m.id === mon.id; }); })[0];
      if (!tLv) return siteReply((teams.length ? mon.name + ' 不在任何一支队伍里' : '你还没有队伍') + '，先把' + mon.name + '加进队伍再说。');
      var inTeamLv = tLv.members.some(function (m) { return m.id === mon.id; });
      if (!inTeamLv) return siteReply(mon.name + ' 不在' + quoteName(tLv.name) + '里。');
      TM.setLevel(tLv.id, mon.id, lv);
      return siteReply('已把' + quoteName(tLv.name) + '里 ' + mon.name + ' 的等级改为 Lv.' + lv + '。', ['我的队伍'], { href: 'team.html', label: '打开我的队伍' });
    }

    /* 5. 移出成员 */
    if (/移出|移除|踢出|去掉|删除|删掉|拿掉|换下/.test(text) && (p || pair.length)) {
      if (!teams.length) return siteReply('你还没有队伍。');
      var rmList = pair.length ? pair : [p];
      var tRm = findTeam(text, teams);
      var done = [], miss = [];
      rmList.forEach(function (mon) {
        var pool = tRm ? [tRm] : teams.filter(function (t) { return t.members.some(function (m) { return m.id === mon.id; }); });
        if (!pool.length) { miss.push(mon.name + ' 不在' + (tRm ? quoteName(tRm.name) : '任何队伍') + '里'); return; }
        pool.forEach(function (t) { TM.removeMember(t.id, mon.id); done.push(mon.name + ' 已移出' + quoteName(t.name)); });
      });
      if (!done.length) return siteReply(miss.join('；') + '。');
      return siteReply(done.concat(miss).join('\n'), ['我的队伍'], { href: 'team.html', label: '打开我的队伍' });
    }

    /* 6. 加入成员 */
    if (/加入|加到|放进|放到|添加到|加进|加个|加一只|拉进/.test(text) && (p || pair.length)) {
      var addList = pair.length ? pair : [p];
      var tAdd = findTeam(text, teams);
      var creating = /新队伍|新的队伍|新建|新建一?支|建一?支/.test(text);
      if (!tAdd && !creating) {
        if (teams.length === 1) tAdd = teams[0];
        else if (teams.length === 0) { tAdd = TM.create(null); creating = true; }
      }
      if (!tAdd) {
        return siteReply('你有 ' + teams.length + ' 支队伍：' + teamNames(teams) + '。\n要把 ' + addList.map(function (x) { return x.name; }).join('、') +
          ' 加到哪一支？在句子里写上队名就行，比如「把' + addList[0].name + '加入' + teams[0].name + '」，或者直接说「把' + addList[0].name + '放进新队伍」。');
      }
      var addedNames = [], msgs = [];
      addList.forEach(function (mon) {
        var res = TM.addMember(tAdd.id, mon.id);
        if (res.ok) addedNames.push(mon.name); else msgs.push(mon.name + '：' + res.msg);
      });
      var cur = TM.get(tAdd.id) || tAdd;
      var tail = msgs.length ? '\n' + msgs.join('\n') : '';
      var first = '';
      if (creating && !addedNames.length) first = '已新建队伍' + quoteName(cur.name) + '。';
      if (addedNames.length) {
        first = (creating ? '已新建队伍' + quoteName(cur.name) + '，并' : '') + '把 ' + addedNames.join('、') + ' 加入' + quoteName(cur.name) +
          '，现在 ' + cur.members.length + ' / 6 只。';
      }
      tail += '\n队伍现在有：' + cur.members.map(function (m) { var x = byId(m.id); return (x ? x.name : '#' + m.id) + ' Lv.' + (m.level || 50); }).join('、') + '。';
      tail += '\n想看队伍分析就说「' + cur.name + '怎么样」。';
      return siteReply(first ? first + tail : tail.replace(/^\n/, ''), ['我的队伍'], { href: 'team.html', label: '打开我的队伍' });
    }

    /* 7. 查看 / 分析 */
    var wantAdvice = /建议|分析|怎么样|咋样|弱点|怕什么|厉害吗|强吗|改进|优化|评价|看看|查看|怎么样|点评/.test(text);
    var tShow = findTeam(text, teams);
    if (!tShow && teams.length === 1) tShow = teams[0];
    if (tShow && (wantAdvice || /有什么|有哪些|成员|谁|里面|里|几只|多少|队里/.test(text))) {
      return teamReport(tShow);
    }
    if (!teams.length) {
      return siteReply('你还没有自己的队伍。\n可以说「新建一支队伍叫对战主力」，或者说「把皮卡丘加入我的队伍」，我帮你建一支再加进去。',
        ['我的队伍'], { href: 'team.html', label: '打开我的队伍' });
    }
    if (tShow) return teamReport(tShow);
    /* 没指定哪支：列出全部 */
    var lines = ['我的队伍（' + teams.length + ' 支）：'];
    teams.forEach(function (t, i) {
      var ns = t.members.map(function (m) { var x = byId(m.id); return x ? x.name + ' Lv.' + (m.level || 50) : '#' + m.id; });
      lines.push((i + 1) + '. ' + t.name + '（' + t.members.length + '/6）：' + (ns.length ? ns.join('、') : '空队伍'));
    });
    lines.push('想看分析就说「' + teams[teams.length - 1].name + '怎么样」；想操作可以说「把皮卡丘加入' + teams[teams.length - 1].name + '」「删除队伍' + teams[teams.length - 1].name + '」。');
    return siteReply(lines.join('\n'), ['我的队伍'], { href: 'team.html', label: '打开我的队伍' });
  }

  /* 给大模型的站点数据快照，让它回答时能结合用户的队伍、对比、收藏 */
  function siteSnapshot() {
    if (!hasPDX()) return '';
    var parts = [];
    var teams = PDX.teams.list();
    if (teams.length) {
      parts.push('用户的队伍：' + teams.map(function (t) {
        return '「' + t.name + '」(' + t.members.length + '/6)[' + t.members.map(function (m) {
          var x = byId(m.id);
          return (x ? x.name + ' ' + x.types.join('/') + ' 种族值' + x.total : '#' + m.id) + ' Lv.' + (m.level || 50);
        }).join('，') + ']';
      }).join('；'));
    } else {
      parts.push('用户的队伍：暂无');
    }
    var cmp = PDX.store.cmp().map(byId).filter(Boolean);
    parts.push('用户对比列表：' + (cmp.length ? cmp.map(function (p) { return p.name + '(' + p.types.join('/') + '，种族值' + p.total + '，六项 ' + p.stats.join('/') + ')'; }).join('、') : '空'));
    var fav = PDX.store.fav().map(byId).filter(Boolean);
    parts.push('用户收藏：' + (fav.length ? fav.map(function (p) { return p.name; }).join('、') : '空'));
    return parts.join('\n');
  }

  function llmConfig() {
    try {
      var raw = localStorage.getItem(LLM_KEY);
      if (!raw) return null;
      var cfg = JSON.parse(raw);
      if (cfg && cfg.base && cfg.key && cfg.model) return cfg;
    } catch (e) {}
    return null;
  }

  function askLLM(question, context) {
    var cfg = llmConfig();
    if (!cfg) return Promise.reject(new Error('未配置大模型'));
    var body = {
      model: cfg.model,
      temperature: 0.6,
      messages: [
        {
          role: 'system',
          content: '你是宝可梦图鉴的助手，用简体中文回答，控制在 250 字以内。只回答宝可梦相关的问题；' +
            '不确定的设定要明确说「不确定」，不要编造数据。你拿得到用户在网页里的队伍、对比列表和收藏，回答队伍或对比相关的问题时要引用这些真实数据，并给出具体建议。' +
            '下面是与问题相关的资料，可优先采用：\n' + (context || '无')
        },
        { role: 'user', content: question }
      ]
    };
    var url = cfg.base.replace(/\/+$/, '');
    if (!/\/chat\/completions$/.test(url)) url += '/chat/completions';
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (data) {
        if (!r.ok) throw new Error((data.error && data.error.message) || ('HTTP ' + r.status));
        var msg = data.choices && data.choices[0] && data.choices[0].message;
        if (!msg || !msg.content) throw new Error('接口没有返回内容');
        return { text: msg.content.trim(), sources: ['大模型生成', '结合本地图鉴资料'] };
      });
    });
  }

  function localContext(p, q) {
    var parts = [];
    if (p) {
      parts.push('图鉴数据：' + p.name + '，' + p.types.join('／') + '属性，种族值总和 ' + p.total +
        '，六项为 ' + p.stats.join('/') + '，特性 ' + p.abilities.map(function (a) { return a.name; }).join('、') +
        '，世代 ' + p.gen + '。');
    }
    var k = answerKnowledge(q);
    if (k) parts.push('常识资料：' + k.text.replace(/相关：[\s\S]*$/, ''));
    var snap = siteSnapshot();
    if (snap) parts.push('用户在网页里的数据（他是想听你结合这些数据回答）：\n' + snap);
    return parts.join('\n');
  }

  function ask(question) {
    var q = (question || '').trim();
    if (!q) return Promise.reject(new Error('请输入问题'));
    return load().then(function () {
      var p = findPokemon(q);
      var pair = findAllPokemon(q);
      var text = norm(q);

      /* 先看是不是在说网页里的队伍、对比、收藏：能直接查、直接改 */
      if (isSiteIntent(text, pair.length)) {
        var site = siteIntent(q, text, p, pair);
        if (site) return site;
      }

      if (pair.length >= 2 && /谁快|谁强|谁更|对比|比较|比一比|哪个好/.test(text)) {
        return answerCompare(pair[0], pair[1]);
      }
      var k = answerKnowledge(q);
      if (k && k.matched >= 6) return k;
      if (p) {
        if (/怕|弱点|克制|抵抗|免疫|打不|效果|相性/.test(text) && !/进化/.test(text)) return answerWeakness(p);
        if (/种族值|速度|攻击|防御|特攻|特防|血量|总和|多快|数值/.test(text)) return answerStats(p);
        if (/进化|几段|变成|退化/.test(text)) return getFull(p).then(answerEvolution);
        if (/特性/.test(text)) return getFull(p).then(answerAbility);
      }
      if (k) return k;
      if (p) return getFull(p).then(answerSummary);

      var cfg = llmConfig();
      if (cfg) {
        return askLLM(q, localContext(p, q)).catch(function (err) {
          return {
            text: '大模型调用失败：' + err.message + '\n可以换个问法，或者问我属性克制、种族值、进化、特性、世代、Mega、太晶化这些内容。',
            sources: ['本地知识库'],
            error: true
          };
        });
      }
      return {
        text: '这个问题我暂时没有把握，怕给你编错。\n我比较确定的范围是：属性克制与弱点、种族值、进化链、特性、世代差异、Mega／太晶化、培育与对战常识，还有动画里的经典设定。\n换个问法试试，比如「皮卡丘怕什么」「伊布有几种进化」「太晶化怎么算克制」。',
        sources: ['本地知识库'],
        fallback: true
      };
    });
  }

  window.PokeAI = {
    load: load,
    ask: ask,
    llmConfig: llmConfig,
    saveLLM: function (cfg) {
      if (cfg) localStorage.setItem(LLM_KEY, JSON.stringify(cfg));
      else localStorage.removeItem(LLM_KEY);
    }
  };
})();
