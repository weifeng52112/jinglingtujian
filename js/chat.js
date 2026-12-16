/* 图鉴 AI 问答界面 */
(function () {
  'use strict';

  var box = document.getElementById('chatBox');
  if (!box) return;

  var compact = box.getAttribute('data-variant') !== 'full';
  var busy = false;

  box.innerHTML =
    '<div class="chat-head">' +
    '<span class="dot" aria-hidden="true"></span>' +
    '<b>AI 图鉴助手</b>' +
    '<span class="chat-status" id="aiStatus">本地知识库</span>' +
    '<button class="chat-set" type="button" id="aiSetBtn">接入大模型</button>' +
    '</div>' +
    '<div class="chat-body" id="chatBody" role="log" aria-live="polite" aria-label="对话记录"></div>' +
    '<div class="chat-examples" id="chatExamples"></div>' +
    '<form class="chat-form" id="chatForm">' +
    '<label class="sr-only" for="chatInput">输入你的问题</label>' +
    '<input id="chatInput" type="text" autocomplete="off" placeholder="问点图鉴以外的，比如「 Mega 进化怎么用 」">' +
    '<button type="submit" aria-label="发送">发送</button>' +
    '</form>';

  var body = document.getElementById('chatBody');
  var form = document.getElementById('chatForm');
  var input = document.getElementById('chatInput');
  var examples = document.getElementById('chatExamples');
  var statusEl = document.getElementById('aiStatus');

  var EXAMPLES = [
    '皮卡丘怕什么属性',
    '看看我的队伍',
    '把皮卡丘加入对比',
    '对比里现在有谁'
  ];

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
  }); }

  function addMe(text) {
    var el = document.createElement('div');
    el.className = 'msg me';
    el.innerHTML = '<div class="txt">' + esc(text) + '</div>';
    body.appendChild(el);
    body.scrollTop = body.scrollHeight;
  }

  function addAI(data) {
    var el = document.createElement('div');
    el.className = 'msg ai' + (data.error ? ' err' : '');
    var html = '<div class="who">AI 图鉴助手</div><div class="txt">' + esc(data.text) + '</div>';
    if (data.sources && data.sources.length) {
      html += '<div class="src">' + data.sources.map(function (s) {
        return '<span>' + esc(s) + '</span>';
      }).join('') + '</div>';
    }
    if (data.link) {
      html += '<a class="msg-link" href="' + esc(data.link.href) + '">' + esc(data.link.label) + ' →</a>';
    }
    el.innerHTML = html;
    body.appendChild(el);
    body.scrollTop = body.scrollHeight;
  }

  function addTyping() {
    var el = document.createElement('div');
    el.className = 'msg ai typing';
    el.id = 'aiTyping';
    el.innerHTML = '<div class="who">AI 图鉴助手</div><div class="txt"><i></i><i></i><i></i></div>';
    body.appendChild(el);
    body.scrollTop = body.scrollHeight;
    return el;
  }

  function greet() {
    addAI({
      text: '我是图鉴助手。图鉴里的数据（属性、种族值、进化、特性）我直接算；设定、动画剧情、机制沿革我也能答。\n我还能查看和修改你的「我的队伍」「对比」「收藏」：比如「看看我的队伍」「把皮卡丘加入对战主力」「把皮卡丘等级改成 100」「对比里现在有谁」「把超梦加入对比」。\n试试下面这几个问题，或者直接说你要做什么。',
      sources: ['本地知识库', '我的队伍', '对比列表', '属性克制表']
    });
  }

  function run(q) {
    if (busy || !q) return;
    busy = true;
    addMe(q);
    input.value = '';
    var typing = addTyping();
    PokeAI.ask(q).then(function (res) {
      typing.remove();
      addAI(res);
    }).catch(function (err) {
      typing.remove();
      addAI({ text: '出了点问题：' + (err.message || '未知错误') + '\n请稍后再试。', sources: [], error: true });
    }).then(function () {
      busy = false;
      input.focus();
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    run(input.value.trim());
  });

  examples.innerHTML = EXAMPLES.map(function (q) {
    return '<button type="button" class="ex">' + esc(q) + '</button>';
  }).join('');
  examples.addEventListener('click', function (e) {
    var b = e.target.closest('button.ex');
    if (b) run(b.textContent.trim());
  });

  /* 设置面板 */
  var modal = null;
  function openSettings() {
    var cfg = PokeAI.llmConfig() || { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', key: '' };
    if (!modal) {
      modal = document.createElement('div');
      modal.className = 'modal';
      modal.innerHTML =
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="mTitle">' +
        '<h2 id="mTitle">接入大模型（可选）</h2>' +
        '<p>不填也能用：本地知识库覆盖属性、种族值、进化、特性、世代机制和动画设定。填了之后，没覆盖的问题会交给大模型回答。密钥只保存在这台电脑的浏览器里，不会上传到本站。</p>' +
        '<label>接口地址<input id="mBase" placeholder="https://api.deepseek.com/v1"></label>' +
        '<label>模型名<input id="mModel" placeholder="deepseek-chat"></label>' +
        '<label>API Key<input id="mKey" type="password" placeholder="sk-..."></label>' +
        '<div class="modal-actions">' +
        '<button type="button" class="btn" id="mClear">清除</button>' +
        '<button type="button" class="btn primary" id="mSave">保存</button>' +
        '<button type="button" class="btn" id="mClose">取消</button>' +
        '</div></div>';
      document.body.appendChild(modal);
      modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
      modal.querySelector('#mClose').addEventListener('click', close);
      modal.querySelector('#mSave').addEventListener('click', function () {
        var base = modal.querySelector('#mBase').value.trim();
        var model = modal.querySelector('#mModel').value.trim();
        var key = modal.querySelector('#mKey').value.trim();
        if (!base || !model || !key) { alert('三项都要填才能保存'); return; }
        PokeAI.saveLLM({ base: base, model: model, key: key });
        syncStatus();
        close();
      });
      modal.querySelector('#mClear').addEventListener('click', function () {
        PokeAI.saveLLM(null);
        syncStatus();
        close();
      });
    }
    function close() { modal.classList.remove('show'); }
    modal.querySelector('#mBase').value = cfg.base;
    modal.querySelector('#mModel').value = cfg.model;
    modal.querySelector('#mKey').value = cfg.key;
    modal.classList.add('show');
    setTimeout(function () { modal.querySelector('#mBase').focus(); }, 50);
    document.addEventListener('keydown', function escClose(e) {
      if (e.key === 'Escape') { close(); document.removeEventListener('keydown', escClose); }
    });
  }

  function syncStatus() {
    var cfg = PokeAI.llmConfig();
    if (cfg) {
      statusEl.textContent = '已接入 · ' + cfg.model;
      statusEl.classList.add('on');
    } else {
      statusEl.textContent = '本地知识库';
      statusEl.classList.remove('on');
    }
  }

  document.getElementById('aiSetBtn').addEventListener('click', openSettings);
  syncStatus();
  greet();

  /* 从其他页面带问题过来 */
  var params = new URLSearchParams(location.search);
  var preset = params.get('q');
  if (preset) setTimeout(function () { run(preset); }, 400);

  window.PDXChatAsk = run;
})();
