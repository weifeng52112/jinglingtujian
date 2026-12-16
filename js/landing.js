/* 落地页交互 */
(function () {
  'use strict';
  var q = document.getElementById('landingQ');
  var chat = document.getElementById('chatBox');
  if (!q) return;

  function ask(text) {
    if (!text) { var input = document.getElementById('chatInput'); if (input) input.focus(); return; }
    var fn = window.PDXChatAsk;
    if (fn) fn(text);
    if (chat) chat.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function toDex() {
    var v = q.value.trim();
    location.href = 'dex.html' + (v ? '?q=' + encodeURIComponent(v) : '');
  }

  document.getElementById('goDex').addEventListener('click', toDex);
  document.getElementById('goAsk').addEventListener('click', function () { ask(q.value.trim()); });

  q.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    var v = q.value.trim();
    if (!v) return;
    if (/[?？]|为什么|怎么|多少|什么|几种|谁|吗$|队伍|对比|收藏|加入|移出|清空/.test(v)) ask(v);
    else toDex();
  });

  document.getElementById('quickChips').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    q.value = b.textContent.trim();
    ask(b.textContent.trim());
  });
})();
