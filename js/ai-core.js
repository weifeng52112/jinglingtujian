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
          content: '你是宝可梦图鉴的助手，用简体中文回答，控制在 200 字以内。只回答宝可梦相关的问题；' +
            '不确定的设定要明确说「不确定」，不要编造数据。下面是与问题相关的资料，可优先采用：\n' + (context || '无')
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
    return parts.join('\n');
  }

  function ask(question) {
    var q = (question || '').trim();
    if (!q) return Promise.reject(new Error('请输入问题'));
    return load().then(function () {
      var p = findPokemon(q);
      var pair = findAllPokemon(q);
      var text = norm(q);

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
